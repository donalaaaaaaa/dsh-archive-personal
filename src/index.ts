// Modified for DSH Personal Archive. See NOTICE.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Context } from "@deepseek-ai/cordis";
import { symbols } from "@deepseek-ai/cordis";
import {
	getAutoCheckUpdates, getEntryLocation, getSidebarFavoriteStarMode, getUpdateChannel,
	setAutoCheckUpdates, setEntryLocation, setSidebarFavoriteStarMode, setUpdateChannel,
} from "./plugin-settings.js";
import type { FavoriteStarMode } from "./plugin-settings.js";
import { checkPluginUpdate, installPluginUpdate, readInstalledPluginVersion } from "./plugin-updater.js";
import { apply as installHost, inject as hostInject } from "./host-install.js";
import { authorizeExplorerPath } from "./explorer-path-policy.js";
import { revealPathInSystem } from "./native-explorer.js";

export interface PluginConfig {}

const inject = ["webServer", ...hostInject];
const SIDEBAR_ENTRY_ENDPOINT = "/api/local/dsh-archive-personal/sidebar-entry";
const SIDEBAR_FAVORITE_STAR_ENDPOINT = "/api/local/dsh-archive-personal/sidebar-favorite-star";
const OPEN_IN_EXPLORER_ENDPOINT = "/api/local/dsh-archive-personal/open-in-explorer";
const PLUGIN_UPDATE_ENDPOINT = "/api/local/dsh-archive-personal/plugin-update";
const managedRoutes = Symbol.for("dsh-archive-manager.managed-routes");

const header = (req: IncomingMessage, name: string) => { const v = req.headers?.[name]; return Array.isArray(v) ? v[0] : v; };
const isLoopback = (v: string | undefined) => { const a = v?.toLowerCase().replace(/^\[|\]$/g, ""); return a === "localhost" || a === "localhost." || a === "::1" || a?.startsWith("127.") === true || a?.startsWith("::ffff:127.") === true; };

export function isTrustedLocalRequest(request: IncomingMessage): boolean {
	if (header(request, "x-local-archive-settings") !== "1" || !isLoopback(request.socket?.remoteAddress)) return false;
	const site = header(request, "sec-fetch-site");
	if (site !== undefined && site !== "same-origin") return false;
	const host = header(request, "host");
	if (!host) return false;
	const origin = header(request, "origin");
	try {
		if (!origin) return isLoopback(new URL(`http://${host}`).hostname);
		const url = new URL(origin);
		return (url.protocol === "http:" || url.protocol === "https:") && isLoopback(url.hostname) && url.host === host;
	} catch { return false; }
}

function releaseManagedRoute(server: object, path: string) {
	const orig = Reflect.get(server, symbols.original);
	const raw = orig !== null && typeof orig === "object" ? orig : server;
	const bag = (raw as Record<symbol, Map<string, () => void>>)[managedRoutes] ?? ((raw as Record<symbol, Map<string, () => void>>)[managedRoutes] = new Map());
	const owned = bag.get(path);
	if (owned) { bag.delete(path); owned(); }
	for (const key of ["exact", "prefixes"]) { const t = Reflect.get(raw, key); if (t instanceof Map) t.delete(path); }
}

function sendJson(res: ServerResponse, status: number, value: unknown) {
	res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	res.end(JSON.stringify(value));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
	return new Promise((resolve) => {
		const chunks: Buffer[] = [];
		let bytes = 0; let oversize = false;
		req.on("data", (chunk: Buffer | string) => {
			if (oversize) return;
			const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			if ((bytes += buf.length) > 64 * 1024) { oversize = true; chunks.length = 0; return; }
			chunks.push(buf);
		});
		req.on("end", () => {
			if (oversize) { resolve(null); return; }
			try { const p = JSON.parse(Buffer.concat(chunks).toString("utf8")); resolve(p && typeof p === "object" && !Array.isArray(p) ? p : null); }
			catch { resolve(null); }
		});
		req.on("error", () => resolve(null));
	});
}

type HostContext = Context & { webServer: { register(r: { kind: "exact" | "prefix"; path: string; handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void }): () => void } };

function registerJsonRoute(ctx: HostContext, path: string, handlers: { get?: (res: ServerResponse) => Promise<void>; post: (body: Record<string, unknown>, res: ServerResponse) => Promise<void> }): () => void {
	releaseManagedRoute(ctx.webServer as object, path);
	const allow = handlers.get ? "GET, HEAD, POST" : "POST";
	return ctx.webServer.register({
		kind: "exact", path,
		handler: async (req, res) => {
			if (handlers.get && (req.method === "GET" || req.method === "HEAD")) return handlers.get(res);
			if (req.method !== "POST") { res.writeHead(405, { allow }); res.end(); return; }
			if (!isTrustedLocalRequest(req)) { sendJson(res, 403, { ok: false, error: "已拒绝非本机同源请求。" }); return; }
			const body = await readJsonBody(req);
			if (!body) { sendJson(res, 400, { ok: false, error: "请求体无效或超过大小限制" }); return; }
			await handlers.post(body, res);
		},
	});
}

function registerSettingsRoutes(ctx: HostContext): () => void {
	const disposers = [
		registerJsonRoute(ctx, SIDEBAR_ENTRY_ENDPOINT, {
			async get(res) { const location = await getEntryLocation(); sendJson(res, 200, { ok: true, location, enabled: location !== "settings" }); },
			async post(body, res) {
				let next: "both" | "sidebar" | "settings" | undefined;
				if (body.location === "both" || body.location === "sidebar" || body.location === "settings") next = body.location;
				else if (typeof body.location === "string") { sendJson(res, 400, { ok: false, error: "location 必须是 both、sidebar 或 settings" }); return; }
				else if (typeof body.enabled === "boolean") next = body.enabled ? "both" : "settings";
				if (!next) { sendJson(res, 400, { ok: false, error: "缺少合法的 location 或 enabled 参数" }); return; }
				const location = await setEntryLocation(next);
				sendJson(res, 200, { ok: true, location, enabled: location !== "settings" });
			},
		}),
		registerJsonRoute(ctx, SIDEBAR_FAVORITE_STAR_ENDPOINT, {
			async get(res) { const mode = await getSidebarFavoriteStarMode(); sendJson(res, 200, { ok: true, mode, enabled: mode !== "none" }); },
			async post(body, res) {
				let target: FavoriteStarMode | undefined;
				if (body.mode === "all" || body.mode === "favorites" || body.mode === "none") target = body.mode;
				else if (typeof body.mode === "string") { sendJson(res, 400, { ok: false, error: "mode 必须是 all、favorites 或 none" }); return; }
				else if (typeof body.enabled === "boolean") target = body.enabled ? "all" : "none";
				if (!target) { sendJson(res, 400, { ok: false, error: "缺少合法的 mode 或 enabled 参数" }); return; }
				const mode = await setSidebarFavoriteStarMode(target);
				sendJson(res, 200, { ok: true, mode, enabled: mode !== "none" });
			},
		}),
		registerJsonRoute(ctx, OPEN_IN_EXPLORER_ENDPOINT, {
			async post(body, res) {
				const registry = ctx.get("workspaceRegistry") as { list?: () => { path: string }[] } | undefined;
				const authorized = authorizeExplorerPath(typeof body.path === "string" ? body.path : "", typeof registry?.list === "function" ? registry.list().map((w) => w.path) : []);
				if (!authorized) { sendJson(res, 403, { ok: false, error: "仅允许打开已注册的工作区目录。" }); return; }
				try { sendJson(res, 200, { ok: true, opened: true, via: (await revealPathInSystem(authorized)).via }); }
				catch (e) { ctx.logger?.warn?.(`open in explorer failed: ${String(e)}`); sendJson(res, 500, { ok: false, error: "打开系统资源管理器失败。" }); }
			},
		}),
		registerJsonRoute(ctx, PLUGIN_UPDATE_ENDPOINT, {
			async get(res) {
				const [autoCheckUpdates, updateChannel, currentVersion] = await Promise.all([
					getAutoCheckUpdates(), getUpdateChannel(), readInstalledPluginVersion(),
				]);
				const status = autoCheckUpdates ? await checkPluginUpdate({ currentVersion, includePrerelease: updateChannel === "prerelease" }) : null;
				sendJson(res, 200, { ok: true, currentVersion, autoCheckUpdates, updateChannel, status });
			},
			async post(body, res) {
				const action = typeof body.action === "string" ? body.action : "check";
				if (action === "settings") {
					let autoCheckUpdates = await getAutoCheckUpdates();
					let updateChannel = await getUpdateChannel();
					if (typeof body.autoCheckUpdates === "boolean") autoCheckUpdates = await setAutoCheckUpdates(body.autoCheckUpdates);
					if (body.updateChannel === "stable" || body.updateChannel === "prerelease") updateChannel = await setUpdateChannel(body.updateChannel);
					const currentVersion = await readInstalledPluginVersion();
					sendJson(res, 200, { ok: true, currentVersion, autoCheckUpdates, updateChannel });
					return;
				}
				if (action === "check") {
					const updateChannel = body.updateChannel === "prerelease" ? "prerelease" : await getUpdateChannel();
					const status = await checkPluginUpdate({ force: body.force !== false, includePrerelease: updateChannel === "prerelease" });
					sendJson(res, 200, { ok: true, autoCheckUpdates: await getAutoCheckUpdates(), updateChannel, status });
					return;
				}
				if (action === "install") {
					const updateChannel = await getUpdateChannel();
					const profile = body.profile === "web" ? "web" : "desktop";
					try {
						const install = await installPluginUpdate({ profile, includePrerelease: updateChannel === "prerelease" });
						sendJson(res, 200, { ok: true, install });
					} catch (e) {
						sendJson(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
					}
					return;
				}
				sendJson(res, 400, { ok: false, error: "未知 action，仅支持 settings、check 或 install" });
			},
		}),
	];
	return () => { for (const d of disposers) try { d(); } catch {} };
}

async function apply(ctx: Context, _config?: PluginConfig) {
	let disposeRoutes = () => {};
	try { disposeRoutes = registerSettingsRoutes(ctx as HostContext); }
	catch (e) { ctx.logger?.warn?.(`archive-manager: settings routes skipped: ${String(e)}`); }
	let disposeHost: () => void | Promise<void>;
	try { disposeHost = await installHost(ctx); }
	catch (e) { disposeRoutes(); throw e; }
	return async () => { try { disposeRoutes(); } finally { await disposeHost(); } };
}

export { apply, inject, registerSettingsRoutes, OPEN_IN_EXPLORER_ENDPOINT, SIDEBAR_FAVORITE_STAR_ENDPOINT, PLUGIN_UPDATE_ENDPOINT };
