import { isDeepStrictEqual } from "node:util";

type CacheSnapshot = { asOfSeq: number; values: object };
interface ColdCache<Meta, Events> {
	coldSnapshot(meta: Meta, inheritedEventCount: number, events: Events): CacheSnapshot;
	cachedSnapshot(meta: Meta): CacheSnapshot | undefined;
}

/** 确认冷缓存写入已落盘；默认采用指数退避轮询以消除固定 20ms 延迟。 */
export async function confirmColdCacheWrite<Meta, Events>(
	cache: ColdCache<Meta, Events>,
	source: { meta: Meta; inheritedEventCount: number; events: Events },
	{ attempts = 100, wait }: { attempts?: number; wait?: (attempt: number) => Promise<void> } = {},
): Promise<CacheSnapshot> {
	const expected = cache.coldSnapshot(source.meta, source.inheritedEventCount, source.events);
	for (let attempt = 0; attempt < attempts; attempt++) {
		if (isDeepStrictEqual(cache.cachedSnapshot(source.meta), expected)) return expected;
		if (wait) await wait(attempt);
		else await new Promise<void>((resolve) => setTimeout(resolve, Math.min(20, 1 << Math.min(attempt, 4))));
	}
	throw new Error("Official cache persistence could not be confirmed; retry is safe only after lifecycle revalidation.");
}
