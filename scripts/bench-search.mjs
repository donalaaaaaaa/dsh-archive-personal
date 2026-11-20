// Build the plugin first, then run: node scripts/bench-search.mjs
// To compare another checkout: node scripts/bench-search.mjs <checkout>/lib/archive-discovery.js
// Times cover in-memory text matching for one 20-session batch; exclude file I/O and UI rendering.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

const moduleUrl = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL("../lib/archive-discovery.js", import.meta.url);
const { findContentMatch } = await import(moduleUrl.href);
const needle = "archive target";
const batchSize = 20;
const longText = "Archive 日志 0123456789 ".repeat(3000);
const lateMatches = Array.from({ length: batchSize }, (_, session) => [
  { seq: session, role: "assistant", text: session + longText + "ARCHIVE TARGET" }
]);
const misses = Array.from({ length: batchSize }, (_, session) => Array.from({ length: 1000 }, (_, seq) => ({
  seq, role: "user", text: `历史记录 ${session}/${seq} - search for archived conversations`
})));

function scan(sessions) {
  let hits = 0;
  for (const messages of sessions) {
    if (findContentMatch(messages, needle)) hits++;
  }
  return hits;
}

function measure(sessions, expectedHits) {
  for (let i = 0; i < 4; i++) assert.equal(scan(sessions), expectedHits);
  const timings = [];
  for (let i = 0; i < 11; i++) {
    const start = performance.now();
    const hits = scan(sessions);
    timings.push(performance.now() - start);
    assert.equal(hits, expectedHits);
  }
  timings.sort((left, right) => left - right);
  return Number(timings[5].toFixed(2));
}

console.log(JSON.stringify({
  node: process.version,
  medianOf: 11,
  sessionsPerBatch: batchSize,
  lateHitPrefixCodeUnits: longText.length,
  lateHitBatchMs: measure(lateMatches, batchSize),
  noHitMessagesPerSession: misses[0].length,
  noHitBatchMs: measure(misses, 0)
}, null, 2));
