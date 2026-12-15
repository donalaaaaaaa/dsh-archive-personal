import { isDeepStrictEqual } from "node:util";
import type { Header, SessionDataCompat } from "./host-compat.js";

type CacheSnapshot = { asOfSeq: number; values: object };
interface ColdCache<Meta, Events> {
	coldSnapshot?(meta: Meta, inheritedEventCount: number, events: Events): CacheSnapshot;
	cachedSnapshot?(meta: Meta): CacheSnapshot | undefined;
}

type ServiceGetter = { get?: (name: string) => unknown };

/**
 * 读取宿主记录的投影缓存快照。
 * 0.3 代起投影缓存的解码入口移到 `sessionData.getStatesFromCache`（零 I/O，仅凭 header 的
 * 生命周期身份校验），`acceptLowerFormatVersion` 让低版本格式写入的旧记录仍然可读；
 * 0.2 代没有这个入口，退回投影缓存自身的 `cachedSnapshot`。
 */
export function readCachedStates(ctx: unknown, header: unknown): CacheSnapshot | undefined {
	const get = (ctx as ServiceGetter | undefined)?.get;
	if (typeof get !== "function") return undefined;
	try {
		const sessionData = get.call(ctx, "sessionData") as SessionDataCompat | undefined;
		if (typeof sessionData?.getStatesFromCache === "function") {
			const snapshot = sessionData.getStatesFromCache(header as Header, ["title", "updatedAt"], { acceptLowerFormatVersion: true });
			if (snapshot?.states) return { asOfSeq: snapshot.asOfSeq, values: snapshot.states };
		}
	} catch {}
	try {
		return (get.call(ctx, "sessionProjectionCache") as { cachedSnapshot?: (h: unknown) => CacheSnapshot | undefined } | undefined)?.cachedSnapshot?.(header);
	} catch { return undefined; }
}

/** 宿主是否仍提供冷重建所需的折快照入口（0.2 代有，0.3 代起官方已移除）。 */
export function supportsColdCacheRebuild(ctx: unknown): boolean {
	const get = (ctx as ServiceGetter | undefined)?.get;
	if (typeof get !== "function") return false;
	try {
		const cache = get.call(ctx, "sessionProjectionCache") as { coldSnapshot?: unknown } | undefined;
		return typeof cache?.coldSnapshot === "function";
	} catch { return false; }
}

/** 确认冷缓存写入已落盘；默认采用指数退避轮询以消除固定 20ms 延迟。 */
export async function confirmColdCacheWrite<Meta, Events>(
	cache: ColdCache<Meta, Events>,
	source: { meta: Meta; inheritedEventCount: number; events: Events },
	{ attempts = 100, wait }: { attempts?: number; wait?: (attempt: number) => Promise<void> } = {},
): Promise<CacheSnapshot> {
	if (typeof cache.coldSnapshot !== "function") throw new Error("This host no longer exposes the cold projection-cache fold API; cold rebuild is unavailable.");
	const expected = cache.coldSnapshot(source.meta, source.inheritedEventCount, source.events);
	for (let attempt = 0; attempt < attempts; attempt++) {
		if (isDeepStrictEqual(cache.cachedSnapshot?.(source.meta), expected)) return expected;
		if (wait) await wait(attempt);
		else await new Promise<void>((resolve) => setTimeout(resolve, Math.min(20, 1 << Math.min(attempt, 4))));
	}
	throw new Error("Official cache persistence could not be confirmed; retry is safe only after lifecycle revalidation.");
}
