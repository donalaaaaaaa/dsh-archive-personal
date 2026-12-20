// DSH Personal Archive plugin update checker & installer (GitHub Releases).
import { execFile } from "node:child_process";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DEFAULT_UPDATE_REPO = "donalaaaaaaa/dsh-archive-personal";
const ALLOWED_DOWNLOAD_HOSTS = new Set([
	"github.com",
	"objects.githubusercontent.com",
	"release-assets.githubusercontent.com",
	"codeload.github.com",
]);
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;

export interface PluginUpdateInfo {
	currentVersion: string;
	latestVersion: string | null;
	hasUpdate: boolean;
	repo: string;
	releaseTag: string | null;
	releaseName: string | null;
	releaseUrl: string | null;
	releaseNotes: string | null;
	publishedAt: string | null;
	assetName: string | null;
	assetUrl: string | null;
	assetSize: number | null;
	checkedAt: number;
	error?: string;
}

export interface PluginUpdateInstallResult {
	ok: boolean;
	installed: boolean;
	restartRequired: boolean;
	version: string | null;
	downloadedPath: string;
	commandHint: string;
	cliOutput?: string;
	message: string;
}

let cachedCheck: { key: string; value: PluginUpdateInfo } | undefined;

export async function readInstalledPluginVersion(): Promise<string> {
	try {
		const here = dirname(fileURLToPath(import.meta.url));
		const pkgRaw = await readFile(resolve(here, "..", "package.json"), "utf8");
		const parsed = JSON.parse(pkgRaw) as { version?: unknown };
		if (typeof parsed.version === "string" && parsed.version.trim()) return parsed.version.trim();
	} catch {}
	return "0.7.0";
}

function parseVersionParts(version: string): { core: [number, number, number]; pre: string[] } | null {
	const cleaned = version.trim().replace(/^v/i, "");
	const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(cleaned);
	if (!match) return null;
	return {
		core: [Number(match[1]), Number(match[2]), Number(match[3])],
		pre: match[4] ? match[4].split(".") : [],
	};
}

/** Returns >0 when a > b, <0 when a < b, 0 when equal. */
export function compareSemver(a: string, b: string): number {
	const pa = parseVersionParts(a);
	const pb = parseVersionParts(b);
	if (!pa || !pb) return a.localeCompare(b);
	for (let i = 0; i < 3; i++) {
		if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i];
	}
	if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
	if (pa.pre.length === 0) return 1;
	if (pb.pre.length === 0) return -1;
	const len = Math.max(pa.pre.length, pb.pre.length);
	for (let i = 0; i < len; i++) {
		const sa = pa.pre[i];
		const sb = pb.pre[i];
		if (sa === undefined) return -1;
		if (sb === undefined) return 1;
		if (sa === sb) continue;
		const na = /^\d+$/.test(sa) ? Number(sa) : NaN;
		const nb = /^\d+$/.test(sb) ? Number(sb) : NaN;
		if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
		if (Number.isFinite(na)) return -1;
		if (Number.isFinite(nb)) return 1;
		return sa < sb ? -1 : 1;
	}
	return 0;
}

export function isTrustedReleaseDownloadUrl(urlText: string): boolean {
	try {
		const url = new URL(urlText);
		if (url.protocol !== "https:") return false;
		const host = url.hostname.toLowerCase();
		if (!ALLOWED_DOWNLOAD_HOSTS.has(host)) return false;
		if (host === "github.com" && !url.pathname.startsWith(`/${DEFAULT_UPDATE_REPO}/releases/download/`)) {
			return false;
		}
		return true;
	} catch {
		return false;
	}
}

interface GithubAsset {
	name?: string;
	browser_download_url?: string;
	size?: number;
}
interface GithubRelease {
	tag_name?: string;
	name?: string;
	html_url?: string;
	body?: string;
	published_at?: string;
	prerelease?: boolean;
	draft?: boolean;
	assets?: GithubAsset[];
}

export async function checkPluginUpdate(options?: {
	currentVersion?: string;
	repo?: string;
	includePrerelease?: boolean;
	force?: boolean;
	fetcher?: typeof fetch;
}): Promise<PluginUpdateInfo> {
	const repo = options?.repo ?? DEFAULT_UPDATE_REPO;
	const currentVersion = options?.currentVersion ?? (await readInstalledPluginVersion());
	const includePrerelease = options?.includePrerelease === true;
	const key = `${repo}|${currentVersion}|${includePrerelease ? "pre" : "stable"}`;
	const now = Date.now();
	if (!options?.force && cachedCheck && cachedCheck.key === key && now - cachedCheck.value.checkedAt < CACHE_TTL_MS) {
		return { ...cachedCheck.value };
	}

	const fetcher = options?.fetcher ?? fetch;
	const endpoint = includePrerelease
		? `https://api.github.com/repos/${repo}/releases?per_page=10`
		: `https://api.github.com/repos/${repo}/releases/latest`;
	try {
		const response = await fetcher(endpoint, {
			headers: {
				accept: "application/vnd.github+json",
				"user-agent": `dsh-archive-personal/${currentVersion}`,
			},
			signal: AbortSignal.timeout(12000),
		});
		if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
		const payload = (await response.json()) as GithubRelease | GithubRelease[];
		const release: GithubRelease | undefined = Array.isArray(payload)
			? payload.find((r) => !r.draft && (includePrerelease || !r.prerelease))
			: payload;
		if (!release || typeof release.tag_name !== "string") {
			throw new Error("未找到可用的发布版本");
		}
		const latestVersion = release.tag_name.trim().replace(/^v/i, "");
		const assets = Array.isArray(release.assets) ? release.assets : [];
		const tgz = assets.find((a) => typeof a.name === "string" && /^local-dsh-archive-personal-.*\.tgz$/i.test(a.name));
		const info: PluginUpdateInfo = {
			currentVersion,
			latestVersion,
			hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
			repo,
			releaseTag: release.tag_name,
			releaseName: typeof release.name === "string" ? release.name : release.tag_name,
			releaseUrl: typeof release.html_url === "string" ? release.html_url : `https://github.com/${repo}/releases`,
			releaseNotes: typeof release.body === "string" ? release.body.slice(0, 4000) : null,
			publishedAt: typeof release.published_at === "string" ? release.published_at : null,
			assetName: typeof tgz?.name === "string" ? tgz.name : null,
			assetUrl: typeof tgz?.browser_download_url === "string" ? tgz.browser_download_url : null,
			assetSize: typeof tgz?.size === "number" ? tgz.size : null,
			checkedAt: now,
		};
		cachedCheck = { key, value: info };
		return { ...info };
	} catch (error) {
		return {
			currentVersion,
			latestVersion: null,
			hasUpdate: false,
			repo,
			releaseTag: null,
			releaseName: null,
			releaseUrl: `https://github.com/${repo}/releases`,
			releaseNotes: null,
			publishedAt: null,
			assetName: null,
			assetUrl: null,
			assetSize: null,
			checkedAt: now,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function updatesDirPath(): string {
	const custom = process.env.DSH_HOME;
	const home = typeof custom === "string" && custom.trim() !== "" ? custom.trim() : join(homedir(), ".dsh");
	return join(home, "archive-manager", "updates");
}

async function resolveDshCliBinary(): Promise<string | null> {
	const candidates: string[] = [];
	if (typeof process.env.DSH_CLI === "string" && process.env.DSH_CLI.trim()) {
		candidates.push(process.env.DSH_CLI.trim());
	}
	if (process.platform === "win32" && process.env.LOCALAPPDATA) {
		candidates.push(join(process.env.LOCALAPPDATA, "Programs", "DeepSeek Harness", "resources", "runtime", "cli", "bin", "dsh.cmd"));
	}
	for (const candidate of candidates) {
		try {
			const st = await stat(candidate);
			if (st.isFile()) return candidate;
		} catch {}
	}
	return null;
}

export async function installPluginUpdate(options?: {
	profile?: "desktop" | "web";
	includePrerelease?: boolean;
	fetcher?: typeof fetch;
}): Promise<PluginUpdateInstallResult> {
	const profile = options?.profile === "web" ? "web" : "desktop";
	const info = await checkPluginUpdate({ force: true, includePrerelease: options?.includePrerelease, fetcher: options?.fetcher });
	if (info.error) throw new Error(`检查更新失败：${info.error}`);
	if (!info.assetUrl || !info.assetName) {
		throw new Error("最新 Release 未附带可安装的 .tgz 插件包，请前往 GitHub Release 页面查看。");
	}
	if (!isTrustedReleaseDownloadUrl(info.assetUrl)) {
		throw new Error("已拦截不受信任的更新包下载地址。");
	}
	const safeName = basename(info.assetName).replace(/[^A-Za-z0-9._-]/g, "_");
	const dir = updatesDirPath();
	await mkdir(dir, { recursive: true });
	const destPath = join(dir, safeName);

	const fetcher = options?.fetcher ?? fetch;
	const res = await fetcher(info.assetUrl, {
		redirect: "follow",
		headers: { "user-agent": `dsh-archive-personal/${info.currentVersion}` },
		signal: AbortSignal.timeout(45000),
	});
	if (!res.ok) throw new Error(`下载更新包失败：HTTP ${res.status}`);
	if (res.url && !isTrustedReleaseDownloadUrl(res.url)) {
		throw new Error("更新包重定向到了不受信任的主机，已中止安装。");
	}
	const buf = Buffer.from(await res.arrayBuffer());
	if (buf.length < 32 || buf.length > MAX_PACKAGE_BYTES || buf[0] !== 0x1f || buf[1] !== 0x8b) {
		throw new Error("下载的更新包不是有效的 gzip (.tgz) 归档文件。");
	}
	const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
	await writeFile(tmpPath, buf);
	try {
		await unlink(destPath).catch(() => {});
		const { rename } = await import("node:fs/promises");
		await rename(tmpPath, destPath);
	} catch (err) {
		await unlink(tmpPath).catch(() => {});
		throw err;
	}

	const commandHint = process.platform === "win32"
		? `& "$env:LOCALAPPDATA\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd" plugin --profile ${profile} add "${destPath}"`
		: `dsh plugin --profile ${profile} add "${destPath}"`;

	const cliBin = await resolveDshCliBinary();
	if (!cliBin) {
		return {
			ok: true,
			installed: false,
			restartRequired: false,
			version: info.latestVersion,
			downloadedPath: destPath,
			commandHint,
			message: `已下载 v${info.latestVersion} 至本地目录，请使用 DSH CLI 执行安装命令并重启 DSH。`,
		};
	}

	try {
		const isCmd = process.platform === "win32" && /\.cmd$/i.test(cliBin);
		const { stdout, stderr } = isCmd
			? await execFileAsync("cmd.exe", ["/d", "/s", "/c", cliBin, "plugin", "--profile", profile, "add", destPath], { timeout: 60000 })
			: await execFileAsync(cliBin, ["plugin", "--profile", profile, "add", destPath], { timeout: 60000 });
		return {
			ok: true,
			installed: true,
			restartRequired: true,
			version: info.latestVersion,
			downloadedPath: destPath,
			commandHint,
			cliOutput: `${stdout ?? ""}${stderr ?? ""}`.trim().slice(0, 1000),
			message: `已安装 v${info.latestVersion}，请重启 DeepSeek Harness 以加载新版本。`,
		};
	} catch (err) {
		return {
			ok: true,
			installed: false,
			restartRequired: false,
			version: info.latestVersion,
			downloadedPath: destPath,
			commandHint,
			cliOutput: err instanceof Error ? err.message : String(err),
			message: `更新包已下载至本地，但自动调用 DSH CLI 失败，请手动执行安装命令。`,
		};
	}
}
