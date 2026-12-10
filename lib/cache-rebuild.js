// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { isDeepStrictEqual } from "node:util";
async function confirmColdCacheWrite(cache, source, { attempts = 100, wait } = {}) {
  const expected = cache.coldSnapshot(source.meta, source.inheritedEventCount, source.events);
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (isDeepStrictEqual(cache.cachedSnapshot(source.meta), expected)) return expected;
    if (wait) await wait(attempt);
    else await new Promise((resolve) => setTimeout(resolve, Math.min(20, 1 << Math.min(attempt, 4))));
  }
  throw new Error("Official cache persistence could not be confirmed; retry is safe only after lifecycle revalidation.");
}
export {
  confirmColdCacheWrite
};
