// 0.3 将 SessionStore 拆出，并将 prepare 的输入改为 SessionData。
import { assertIsolatedHost } from "./isolated-host.mjs";

assertIsolatedHost();
const api = await import("@deepseek-ai/dsh-session");
const split = typeof api.SessionStore !== "function";
const { SessionStore } = split ? await import("@deepseek-ai/dsh-session-store") : api;
const { ArraySessionData } = split ? await import("@deepseek-ai/dsh-session-data") : {};
const { PersistedSessionDataService } = split ? await import("@deepseek-ai/dsh-session-data-persisted") : {};

export function createStore(ctx) {
	if (split) new PersistedSessionDataService(ctx);
	return new SessionStore(ctx);
}

// 测试单独控制 JSONL 写句柄，内存种子不能再打开同一文件的第二个写入器。
export function prepareSession(ctx, id, { meta, seed, inheritedEventCount } = {}) {
	if (!split) return ctx.sessions.prepare(id, { meta, seed, inheritedEventCount });
	const header = api.buildSessionHeader(id, meta);
	const log = api.checkSessionLog(id, header, seed, inheritedEventCount, "snapshot");
	return ctx.sessions.prepare(new ArraySessionData(log, ctx.sessionData), { mode: "create" });
}
