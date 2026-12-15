// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { isDeepStrictEqual } from "node:util";
function readCachedStates(ctx, header) {
  const get = ctx?.get;
  if (typeof get !== "function") return void 0;
  try {
    const sessionData = get.call(ctx, "sessionData");
    if (typeof sessionData?.getStatesFromCache === "function") {
      const snapshot = sessionData.getStatesFromCache(header, ["title", "updatedAt"], { acceptLowerFormatVersion: true });
      if (snapshot?.states) return { asOfSeq: snapshot.asOfSeq, values: snapshot.states };
    }
  } catch {
  }
  try {
    return get.call(ctx, "sessionProjectionCache")?.cachedSnapshot?.(header);
  } catch {
    return void 0;
  }
}
function supportsColdCacheRebuild(ctx) {
  const get = ctx?.get;
  if (typeof get !== "function") return false;
  try {
    const cache = get.call(ctx, "sessionProjectionCache");
    return typeof cache?.coldSnapshot === "function";
  } catch {
    return false;
  }
}
async function confirmColdCacheWrite(cache, source, { attempts = 100, wait } = {}) {
  if (typeof cache.coldSnapshot !== "function") throw new Error("This host no longer exposes the cold projection-cache fold API; cold rebuild is unavailable.");
  const expected = cache.coldSnapshot(source.meta, source.inheritedEventCount, source.events);
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (isDeepStrictEqual(cache.cachedSnapshot?.(source.meta), expected)) return expected;
    if (wait) await wait(attempt);
    else await new Promise((resolve) => setTimeout(resolve, Math.min(20, 1 << Math.min(attempt, 4))));
  }
  throw new Error("Official cache persistence could not be confirmed; retry is safe only after lifecycle revalidation.");
}
export {
  confirmColdCacheWrite,
  readCachedStates,
  supportsColdCacheRebuild
};
