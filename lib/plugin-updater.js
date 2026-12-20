// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { execFile } from "node:child_process";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
const DEFAULT_UPDATE_REPO = "donalaaaaaaa/dsh-archive-personal";
const ALLOWED_DOWNLOAD_HOSTS = /* @__PURE__ */ new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "codeload.github.com"
]);
const CACHE_TTL_MS = 5 * 60 * 1e3;
const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
let cachedCheck;
async function readInstalledPluginVersion() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkgRaw = await readFile(resolve(here, "..", "package.json"), "utf8");
    const parsed = JSON.parse(pkgRaw);
    if (typeof parsed.version === "string" && parsed.version.trim()) return parsed.version.trim();
  } catch {
  }
  return "0.7.0";
}
function parseVersionParts(version) {
  const cleaned = version.trim().replace(/^v/i, "");
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(cleaned);
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split(".") : []
  };
}
function compareSemver(a, b) {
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
    if (sa === void 0) return -1;
    if (sb === void 0) return 1;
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
function isTrustedReleaseDownloadUrl(urlText) {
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
async function checkPluginUpdate(options) {
  const repo = options?.repo ?? DEFAULT_UPDATE_REPO;
  const currentVersion = options?.currentVersion ?? await readInstalledPluginVersion();
  const includePrerelease = options?.includePrerelease === true;
  const key = `${repo}|${currentVersion}|${includePrerelease ? "pre" : "stable"}`;
  const now = Date.now();
  if (!options?.force && cachedCheck && cachedCheck.key === key && now - cachedCheck.value.checkedAt < CACHE_TTL_MS) {
    return { ...cachedCheck.value };
  }
  const fetcher = options?.fetcher ?? fetch;
  const endpoint = includePrerelease ? `https://api.github.com/repos/${repo}/releases?per_page=10` : `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const response = await fetcher(endpoint, {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": `dsh-archive-personal/${currentVersion}`
      },
      signal: AbortSignal.timeout(12e3)
    });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const payload = await response.json();
    const release = Array.isArray(payload) ? payload.find((r) => !r.draft && (includePrerelease || !r.prerelease)) : payload;
    if (!release || typeof release.tag_name !== "string") {
      throw new Error("\u672A\u627E\u5230\u53EF\u7528\u7684\u53D1\u5E03\u7248\u672C");
    }
    const latestVersion = release.tag_name.trim().replace(/^v/i, "");
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const tgz = assets.find((a) => typeof a.name === "string" && /^local-dsh-archive-personal-.*\.tgz$/i.test(a.name));
    const info = {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      repo,
      releaseTag: release.tag_name,
      releaseName: typeof release.name === "string" ? release.name : release.tag_name,
      releaseUrl: typeof release.html_url === "string" ? release.html_url : `https://github.com/${repo}/releases`,
      releaseNotes: typeof release.body === "string" ? release.body.slice(0, 4e3) : null,
      publishedAt: typeof release.published_at === "string" ? release.published_at : null,
      assetName: typeof tgz?.name === "string" ? tgz.name : null,
      assetUrl: typeof tgz?.browser_download_url === "string" ? tgz.browser_download_url : null,
      assetSize: typeof tgz?.size === "number" ? tgz.size : null,
      checkedAt: now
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
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
function updatesDirPath() {
  const custom = process.env.DSH_HOME;
  const home = typeof custom === "string" && custom.trim() !== "" ? custom.trim() : join(homedir(), ".dsh");
  return join(home, "archive-manager", "updates");
}
async function resolveDshCliBinary() {
  const candidates = [];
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
    } catch {
    }
  }
  return null;
}
async function installPluginUpdate(options) {
  const profile = options?.profile === "web" ? "web" : "desktop";
  const info = await checkPluginUpdate({ force: true, includePrerelease: options?.includePrerelease, fetcher: options?.fetcher });
  if (info.error) throw new Error(`\u68C0\u67E5\u66F4\u65B0\u5931\u8D25\uFF1A${info.error}`);
  if (!info.assetUrl || !info.assetName) {
    throw new Error("\u6700\u65B0 Release \u672A\u9644\u5E26\u53EF\u5B89\u88C5\u7684 .tgz \u63D2\u4EF6\u5305\uFF0C\u8BF7\u524D\u5F80 GitHub Release \u9875\u9762\u67E5\u770B\u3002");
  }
  if (!isTrustedReleaseDownloadUrl(info.assetUrl)) {
    throw new Error("\u5DF2\u62E6\u622A\u4E0D\u53D7\u4FE1\u4EFB\u7684\u66F4\u65B0\u5305\u4E0B\u8F7D\u5730\u5740\u3002");
  }
  const safeName = basename(info.assetName).replace(/[^A-Za-z0-9._-]/g, "_");
  const dir = updatesDirPath();
  await mkdir(dir, { recursive: true });
  const destPath = join(dir, safeName);
  const fetcher = options?.fetcher ?? fetch;
  const res = await fetcher(info.assetUrl, {
    redirect: "follow",
    headers: { "user-agent": `dsh-archive-personal/${info.currentVersion}` },
    signal: AbortSignal.timeout(45e3)
  });
  if (!res.ok) throw new Error(`\u4E0B\u8F7D\u66F4\u65B0\u5305\u5931\u8D25\uFF1AHTTP ${res.status}`);
  if (res.url && !isTrustedReleaseDownloadUrl(res.url)) {
    throw new Error("\u66F4\u65B0\u5305\u91CD\u5B9A\u5411\u5230\u4E86\u4E0D\u53D7\u4FE1\u4EFB\u7684\u4E3B\u673A\uFF0C\u5DF2\u4E2D\u6B62\u5B89\u88C5\u3002");
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 32 || buf.length > MAX_PACKAGE_BYTES || buf[0] !== 31 || buf[1] !== 139) {
    throw new Error("\u4E0B\u8F7D\u7684\u66F4\u65B0\u5305\u4E0D\u662F\u6709\u6548\u7684 gzip (.tgz) \u5F52\u6863\u6587\u4EF6\u3002");
  }
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, buf);
  try {
    await unlink(destPath).catch(() => {
    });
    const { rename } = await import("node:fs/promises");
    await rename(tmpPath, destPath);
  } catch (err) {
    await unlink(tmpPath).catch(() => {
    });
    throw err;
  }
  const commandHint = process.platform === "win32" ? `& "$env:LOCALAPPDATA\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd" plugin --profile ${profile} add "${destPath}"` : `dsh plugin --profile ${profile} add "${destPath}"`;
  const cliBin = await resolveDshCliBinary();
  if (!cliBin) {
    return {
      ok: true,
      installed: false,
      restartRequired: false,
      version: info.latestVersion,
      downloadedPath: destPath,
      commandHint,
      message: `\u5DF2\u4E0B\u8F7D v${info.latestVersion} \u81F3\u672C\u5730\u76EE\u5F55\uFF0C\u8BF7\u4F7F\u7528 DSH CLI \u6267\u884C\u5B89\u88C5\u547D\u4EE4\u5E76\u91CD\u542F DSH\u3002`
    };
  }
  try {
    const isCmd = process.platform === "win32" && /\.cmd$/i.test(cliBin);
    const { stdout, stderr } = isCmd ? await execFileAsync("cmd.exe", ["/d", "/s", "/c", cliBin, "plugin", "--profile", profile, "add", destPath], { timeout: 6e4 }) : await execFileAsync(cliBin, ["plugin", "--profile", profile, "add", destPath], { timeout: 6e4 });
    return {
      ok: true,
      installed: true,
      restartRequired: true,
      version: info.latestVersion,
      downloadedPath: destPath,
      commandHint,
      cliOutput: `${stdout ?? ""}${stderr ?? ""}`.trim().slice(0, 1e3),
      message: `\u5DF2\u5B89\u88C5 v${info.latestVersion}\uFF0C\u8BF7\u91CD\u542F DeepSeek Harness \u4EE5\u52A0\u8F7D\u65B0\u7248\u672C\u3002`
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
      message: `\u66F4\u65B0\u5305\u5DF2\u4E0B\u8F7D\u81F3\u672C\u5730\uFF0C\u4F46\u81EA\u52A8\u8C03\u7528 DSH CLI \u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u6267\u884C\u5B89\u88C5\u547D\u4EE4\u3002`
    };
  }
}
export {
  DEFAULT_UPDATE_REPO,
  checkPluginUpdate,
  compareSemver,
  installPluginUpdate,
  isTrustedReleaseDownloadUrl,
  readInstalledPluginVersion,
  updatesDirPath
};
