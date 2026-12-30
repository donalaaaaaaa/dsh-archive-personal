import type { IncomingMessage, ServerResponse } from "node:http";
import type { Context, Volatile } from "@deepseek-ai/cordis";
import { symbols } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-settings";
import z from "@deepseek-ai/schemastery";
import {
	ARCHIVE_MANAGER_SETTINGS_NAMESPACE,
	DEFAULT_ARCHIVE_TOOLS_ENABLED,
	DEFAULT_AUTO_CHECK_UPDATES,
	DEFAULT_ENTRY_LOCATION,
	DEFAULT_FAVORITE_STAR_MODE,
	ENTRY_LOCATIONS,
	FAVORITE_STAR_MODES,
	normalizeArchiveToolsEnabled,
	normalizeAutoCheckUpdates,
	type EntryLocation,
	type FavoriteStarMode,
} from "../shared/settings.js";
import { resolveWorkspaceMainDirectory } from "../shared/contracts.js";
import { checkPluginUpdate, installPluginUpdate, readInstalledPluginVersion } from "./plugin-updater.js";
import { apply as installHost, inject as hostInject } from "./install.js";
import { authorizeExplorerPath } from "./explorer-path-policy.js";
import { revealPathInSystem } from "./native-explorer.js";

export interface PluginConfig {
	entryLocation: Volatile<EntryLocation>;
	sidebarFavoriteStar: Volatile<FavoriteStarMode>;
	archiveToolsEnabled: Volatile<boolean>;
	autoCheckUpdates: Volatile<boolean>;
}

const Config = z.object({
	entryLocation: z.union([...ENTRY_LOCATIONS]).default(DEFAULT_ENTRY_LOCATION).volatile(),
	sidebarFavoriteStar: z.union([...FAVORITE_STAR_MODES]).default(DEFAULT_FAVORITE_STAR_MODE).volatile(),
	archiveToolsEnabled: z.boolean().default(DEFAULT_ARCHIVE_TOOLS_ENABLED).volatile(),
	autoCheckUpdates: z.boolean().default(DEFAULT_AUTO_CHECK_UPDATES).volatile(),
});

const inject = ["webServer", ...hostInject];
const OPEN_IN_EXPLORER_ENDPOINT = "/api/local/dsh-archive-personal/open-in-explorer";
const PLUGIN_UPDATE_ENDPOINT = "/api/local/dsh-archive-personal/plugin-update";
const managedRoutes = Symbol.for("dsh-archive-manager.managed-routes");

const header = (req: IncomingMessage, name: string) => {
	const v = req.headers?.[name];
	return Array.isArray(v) ? v[0] : v;
};

const isLoopback = (v: string | undefined) => {
	const a = v?.toLowerCase().replace(/^\[|\]$/g, "");
	return a === "localhost" || a === "localhost." || a === "::1" || a?.startsWith("127.") === true || a?.startsWith("::ffff:127.") === true;
};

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

function rawService(service: object): object {
	const orig = Reflect.get(service, symbols.original);
	return orig !== null && typeof orig === "object" ? orig : service;
}

function releaseManagedRoute(server: object, path: string) {
	const raw = rawService(server);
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

type HostContext = Context & {
	webServer: { register(r: { kind: "exact" | "prefix"; path: string; handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void }): () => void };
};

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

function readVolatileBool(candidate: unknown, fallback: boolean, normalizer: (v: unknown) => boolean): boolean {
	if (typeof candidate === "boolean") return candidate;
	if (candidate !== null && typeof candidate === "object" && "get" in candidate) {
		const getter = (candidate as { get?: unknown }).get;
		if (typeof getter === "function") {
			try { return normalizer(getter.call(candidate)); }
			catch { return fallback; }
		}
	}
	return normalizer(candidate);
}

function readEffectiveBool(ctx: Context, config: PluginConfig | undefined, key: "archiveToolsEnabled" | "autoCheckUpdates"): boolean {
	const fallback = key === "archiveToolsEnabled" ? DEFAULT_ARCHIVE_TOOLS_ENABLED : DEFAULT_AUTO_CHECK_UPDATES;
	const norm = key === "archiveToolsEnabled" ? normalizeArchiveToolsEnabled : normalizeAutoCheckUpdates;
	const effective = ctx.fiber?.effectiveConfig;
	if (effective !== null && typeof effective === "object" && key in effective) {
		return readVolatileBool((effective as Record<string, unknown>)[key], fallback, norm);
	}
	return readVolatileBool(config?.[key], fallback, norm);
}

function registerSettingsRoutes(ctx: HostContext, getAutoCheckUpdates: () => boolean = () => true): () => void {
	const disposers = [
		registerJsonRoute(ctx, PLUGIN_UPDATE_ENDPOINT, {
			async get(res) {
				const currentVersion = await readInstalledPluginVersion();
				const autoCheckUpdates = getAutoCheckUpdates();
				const status = autoCheckUpdates ? await checkPluginUpdate({ currentVersion }) : null;
				sendJson(res, 200, { ok: true, currentVersion, autoCheckUpdates, status });
			},
			async post(body, res) {
				const action = typeof body.action === "string" ? body.action : "check";
				if (action === "check") {
					const status = await checkPluginUpdate({ force: body.force !== false, includePrerelease: body.includePrerelease === true });
					sendJson(res, 200, { ok: true, autoCheckUpdates: getAutoCheckUpdates(), status });
					return;
				}
				if (action === "install") {
					const profile = body.profile === "web" ? "web" : "desktop";
					try {
						const install = await installPluginUpdate({ profile, includePrerelease: body.includePrerelease === true });
						sendJson(res, 200, { ok: true, install });
					} catch (e) {
						sendJson(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
					}
					return;
				}
				sendJson(res, 400, { ok: false, error: "未知 action，仅支持 check 或 install" });
			},
		}),
		registerJsonRoute(ctx, OPEN_IN_EXPLORER_ENDPOINT, {
			async post(body, res) {
				const registry = ctx.get("workspaceRegistry") as {
					list?: () => { path?: string; defaultEnvironmentId?: string }[];
					environments?: { mainDirectory?(environmentId: string): string };
				} | undefined;
				const registeredPaths = typeof registry?.list === "function"
					? registry.list()
						.map((w) => resolveWorkspaceMainDirectory(registry, w, (err, envId) => {
							ctx.logger?.warn?.(`archive-manager: failed to resolve workspace environment "${envId}": ${String(err)}`);
						}))
						.filter((p): p is string => p !== undefined)
					: [];
				const authorized = authorizeExplorerPath(typeof body.path === "string" ? body.path : "", registeredPaths);
				if (!authorized) { sendJson(res, 403, { ok: false, error: "仅允许打开已注册的工作区目录。" }); return; }
				try { sendJson(res, 200, { ok: true, opened: true, via: (await revealPathInSystem(authorized)).via }); }
				catch (e) { ctx.logger?.warn?.(`open in explorer failed: ${String(e)}`); sendJson(res, 500, { ok: false, error: "打开系统资源管理器失败。" }); }
			},
		}),
	];
	return () => { for (const d of disposers) try { d(); } catch {} };
}

async function apply(ctx: Context, config?: PluginConfig) {
	const archiveToolsListeners = new Set<() => void>();
	const notifyArchiveToolsChange = () => {
		for (const listener of [...archiveToolsListeners]) {
			try { listener(); }
			catch (error) { ctx.logger?.warn?.(`archive-manager: archive tools sync failed: ${String(error)}`); }
		}
	};

	let disposeSettingsPolicy: (() => void) | undefined;
	if (typeof ctx.inject === "function") {
		const policyFiber = ctx.inject(["settings"], (child) => {
			child.effect(() => ctx.fiber ? child.settings.configure({ auto: false }, ctx.fiber) : () => {});
			const entryId = (ctx.fiber as { entry?: { options?: { id?: unknown } } } | undefined)?.entry?.options?.id;
			const targetNamespace = typeof entryId === "string" && entryId.length > 0 ? entryId : ARCHIVE_MANAGER_SETTINGS_NAMESPACE;
			if (typeof child.on === "function") {
				const stopDocUpdated = child.on("settings/document-updated", (ns: unknown) => {
					if (ns === targetNamespace) notifyArchiveToolsChange();
				});
				child.effect(() => () => { try { stopDocUpdated?.(); } catch {} });
			}
		});
		disposeSettingsPolicy = () => { try { (policyFiber as unknown as { dispose?: () => void })?.dispose?.(); } catch {} };
	}

	let disposeConfigReload: (() => void) | undefined;
	const eventHost = ctx as unknown as { on?(event: string, listener: (...args: never[]) => unknown): () => void };
	if (typeof eventHost.on === "function") {
		const stopReload = eventHost.on("app-boot/config-reload", notifyArchiveToolsChange);
		disposeConfigReload = () => { try { stopReload?.(); } catch {} };
	}

	let disposeRoutes = () => {};
	try { disposeRoutes = registerSettingsRoutes(ctx as HostContext, () => readEffectiveBool(ctx, config, "autoCheckUpdates")); }
	catch (e) { ctx.logger?.warn?.(`archive-manager: settings routes skipped: ${String(e)}`); }

	let disposeHost: () => void | Promise<void>;
	try {
		disposeHost = await installHost(ctx, {
			isArchiveToolsEnabled: () => readEffectiveBool(ctx, config, "archiveToolsEnabled"),
			subscribeArchiveToolsEnabled: (listener) => {
				archiveToolsListeners.add(listener);
				return () => { archiveToolsListeners.delete(listener); };
			},
		});
	} catch (e) {
		disposeRoutes();
		disposeConfigReload?.();
		disposeSettingsPolicy?.();
		archiveToolsListeners.clear();
		throw e;
	}

	return async () => {
		try { disposeRoutes(); } finally {
			try { disposeConfigReload?.(); } finally {
				try { disposeSettingsPolicy?.(); } finally {
					archiveToolsListeners.clear();
					await disposeHost();
				}
			}
		}
	};
}

export { apply, Config, inject, registerSettingsRoutes, OPEN_IN_EXPLORER_ENDPOINT, PLUGIN_UPDATE_ENDPOINT };
