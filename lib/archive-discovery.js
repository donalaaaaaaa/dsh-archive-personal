// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { record, strictCodec, workspaceInvocation } from "./contracts.js";
const SEARCH_BATCH_LIMIT = 200;
const id = (v) => {
  if (typeof v !== "string" || !v.length || v.length > 1024) throw new TypeError("\u4F1A\u8BDD ID \u65E0\u6548");
  return v;
};
const queryText = (v, required = false) => {
  if (typeof v !== "string" || v.length > 200 || required && !v.trim()) throw new TypeError("\u5173\u952E\u8BCD\u987B\u4E3A 1\uFF5E200 \u4E2A\u5B57\u7B26");
  return v.trim();
};
const sequence = (v) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new TypeError("\u6D88\u606F\u5E8F\u53F7\u65E0\u6548");
  return v;
};
const boundedString = (v, max) => {
  if (typeof v !== "string" || v.length > max) throw new TypeError("\u8FD4\u56DE\u6587\u672C\u65E0\u6548");
  return v;
};
const searchInputSchema = {
  parse(input) {
    const v = record(input);
    if (!Array.isArray(v.sessionIds) || !v.sessionIds.length || v.sessionIds.length > SEARCH_BATCH_LIMIT) {
      throw new TypeError(`\u6BCF\u6B21\u68C0\u7D22\u987B\u5305\u542B 1\uFF5E${SEARCH_BATCH_LIMIT} \u4E2A\u4F1A\u8BDD`);
    }
    return { sessionIds: [...new Set(v.sessionIds.map(id))], query: queryText(v.query, true) };
  }
};
const previewInputSchema = {
  parse(input) {
    const v = record(input);
    const beforeSeq = v.beforeSeq === void 0 ? void 0 : sequence(v.beforeSeq);
    const afterSeq = v.afterSeq === void 0 ? void 0 : sequence(v.afterSeq);
    if (beforeSeq !== void 0 && afterSeq !== void 0) throw new TypeError("\u9884\u89C8\u5206\u9875\u4E0D\u80FD\u540C\u65F6\u6307\u5B9A beforeSeq \u4E0E afterSeq");
    const parsed = { sessionId: id(v.sessionId), query: queryText(v.query ?? "") };
    if (beforeSeq !== void 0) parsed.beforeSeq = beforeSeq;
    if (afterSeq !== void 0) parsed.afterSeq = afterSeq;
    return parsed;
  }
};
const searchResultSchema = {
  parse(input) {
    const v = record(input);
    if (!Array.isArray(v.items) || !Array.isArray(v.failures) || v.items.length > SEARCH_BATCH_LIMIT || v.failures.length > SEARCH_BATCH_LIMIT) {
      throw new TypeError("\u68C0\u7D22\u7ED3\u679C\u65E0\u6548");
    }
    return {
      items: v.items.map(record).map((row) => {
        const hit = { sessionId: id(row.sessionId), seq: sequence(row.seq), snippet: boundedString(row.snippet, 400) };
        if (row.hitCount !== void 0) {
          const count = sequence(row.hitCount);
          if (count > 0) hit.hitCount = count;
        }
        return hit;
      }),
      failures: v.failures.map(record).map((row) => ({ sessionId: id(row.sessionId), message: boundedString(row.message, 500) }))
    };
  }
};
const previewResultSchema = {
  parse(input) {
    const v = record(input);
    if (!Array.isArray(v.messages) || v.messages.length > 8 || typeof v.hasEarlier !== "boolean" || typeof v.hasLater !== "boolean") {
      throw new TypeError("\u9884\u89C8\u7ED3\u679C\u65E0\u6548");
    }
    const result = {
      sessionId: id(v.sessionId),
      hasEarlier: v.hasEarlier,
      hasLater: v.hasLater,
      messages: v.messages.map(record).map((row) => {
        if (row.role !== "user" && row.role !== "assistant" || typeof row.truncated !== "boolean") throw new TypeError("\u6D88\u606F\u89D2\u8272\u6216\u622A\u65AD\u72B6\u6001\u65E0\u6548");
        return { seq: sequence(row.seq), role: row.role, text: boundedString(row.text, 2e3), truncated: row.truncated };
      })
    };
    if (v.totalMessages !== void 0) result.totalMessages = sequence(v.totalMessages);
    return result;
  }
};
const exportMarkdownInputSchema = {
  parse(input) {
    return { sessionId: id(record(input).sessionId) };
  }
};
const exportMarkdownResultSchema = {
  parse(input) {
    const v = record(input);
    return {
      sessionId: id(v.sessionId),
      title: boundedString(v.title, 1024),
      filename: boundedString(v.filename, 512),
      markdown: boundedString(v.markdown, 8 * 1024 * 1024),
      messageCount: sequence(v.messageCount)
    };
  }
};
async function copySessionText(text, clipboard = globalThis.navigator?.clipboard) {
  if (typeof text !== "string" || !text) throw Object.assign(new Error("\u6CA1\u6709\u53EF\u590D\u5236\u7684\u5185\u5BB9"), { code: "copy.empty" });
  if (!clipboard?.writeText) throw Object.assign(new Error("\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u526A\u8D34\u677F\uFF0C\u8BF7\u5728 HTTPS \u6216\u672C\u673A\u5730\u5740\u4E2D\u6253\u5F00\u9875\u9762"), { code: "copy.unavailable" });
  try {
    await clipboard.writeText(text);
  } catch {
    throw Object.assign(new Error("\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u5141\u8BB8\u6D4F\u89C8\u5668\u8BBF\u95EE\u526A\u8D34\u677F\u540E\u91CD\u8BD5"), { code: "copy.denied" });
  }
}
function discoveryInvocations() {
  const T = (name) => `@local/dsh-archive-personal/types#${name}`;
  const methods = [
    ["searchSessionContent", searchInputSchema, searchResultSchema],
    ["searchArchivedContent", searchInputSchema, searchResultSchema],
    ["previewArchivedSession", previewInputSchema, previewResultSchema],
    ["previewSession", previewInputSchema, previewResultSchema],
    ["exportSessionMarkdown", exportMarkdownInputSchema, exportMarkdownResultSchema]
  ];
  return methods.map(
    ([method, input, output]) => workspaceInvocation(method, [{ name: "input", wire: "input", source: "json", codec: strictCodec(T(`${method}Input`), input) }], strictCodec(T(`${method}Result`), output))
  );
}
function extractMessageFromEvent(rawEvent) {
  const event = record(rawEvent);
  if (event.type !== "user/message" && event.type !== "assistant/message") return null;
  const data = event.data && typeof event.data === "object" ? record(event.data) : {};
  const msg = data.message && typeof data.message === "object" ? record(data.message) : data;
  const role = event.type === "user/message" ? "user" : "assistant";
  const src = msg.source && typeof msg.source === "object" ? record(msg.source) : {};
  if (role === "user" && src.kind && src.kind !== "user") return null;
  const content = msg.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    const parts = [];
    for (const b of content) if (b && typeof b === "object" && b.type === "text" && typeof b.text === "string") parts.push(b.text);
    text = parts.join("\n");
  }
  return text.trim() ? { seq: sequence(event.seq), role, text } : null;
}
function extractConversation(events) {
  if (!Array.isArray(events)) throw new TypeError("\u4F1A\u8BDD\u65E5\u5FD7\u65E0\u6548");
  const messages = [];
  for (const raw of events) {
    const m = extractMessageFromEvent(raw);
    if (m) messages.push(m);
  }
  return messages;
}
function extractConversationFromJsonl(rawText) {
  const firstNl = rawText.indexOf("\n");
  const headerLine = (firstNl >= 0 ? rawText.slice(0, firstNl) : rawText).trim();
  if (!headerLine.startsWith("{")) return null;
  try {
    const h = JSON.parse(headerLine);
    if (!h || typeof h !== "object" || Array.isArray(h) || typeof h.id !== "string" && h.type !== "session/header") return null;
  } catch {
    return null;
  }
  const messages = [];
  for (let start = firstNl >= 0 ? firstNl + 1 : rawText.length; start < rawText.length; ) {
    let end = rawText.indexOf("\n", start);
    if (end < 0) end = rawText.length;
    if (end > start) {
      const line = rawText.slice(start, end);
      if (line.includes('"user/message"') || line.includes('"assistant/message"')) {
        try {
          const m = extractMessageFromEvent(JSON.parse(line));
          if (m) messages.push(m);
        } catch {
          return null;
        }
      }
    }
    start = end + 1;
  }
  return messages;
}
function buildIndexedConversation(messages) {
  const lowerTexts = new Array(messages.length);
  let codeUnits = 0;
  for (let i = 0; i < messages.length; i++) {
    lowerTexts[i] = messages[i].text.toLowerCase();
    codeUnits += messages[i].text.length;
  }
  return { messages, lowerTexts, joinedLower: lowerTexts.join("\0"), codeUnits };
}
function tokenizeQuery(needle) {
  if (!/\s/.test(needle)) return [];
  const parts = [...new Set(needle.split(/\s+/).filter(Boolean))];
  return parts.length >= 2 && parts.length <= 6 ? parts.sort((a, b) => b.length - a.length) : [];
}
function matchesQueryTokens(text, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const lower = text.toLowerCase();
  if (lower.includes(needle)) return true;
  const tokens = tokenizeQuery(needle);
  return tokens.length > 0 && tokens.every((t) => lower.includes(t));
}
function countOccurrencesAfter(haystack, needle, firstPos, limit = 999) {
  let count = 1;
  const step = Math.max(1, needle.length);
  for (let cur = firstPos + step; count < limit && cur <= haystack.length - needle.length; ) {
    const idx = haystack.indexOf(needle, cur);
    if (idx < 0) break;
    count++;
    cur = idx + step;
  }
  return count;
}
function buildSnippet(text, matchStart) {
  const start = Math.max(0, matchStart - 70);
  return (start ? "\u2026" : "") + sliceWholeCharacters(text, start, start + 300) + (text.length > start + 300 ? "\u2026" : "");
}
function matchWithLowerSource(messages, getLower, needle, tokens) {
  const allMask = tokens.length > 0 ? (1 << tokens.length) - 1 : 0;
  let unseen = allMask;
  let anchor = null;
  let firstExact = null;
  let totalExactHits = 0;
  const primary = tokens[0] ?? "";
  const recordExact = (message, lower, pos) => {
    if (!firstExact) firstExact = { message, lower, pos };
    if (totalExactHits < 999) totalExactHits = Math.min(999, totalExactHits + countOccurrencesAfter(lower, needle, pos, 999 - totalExactHits));
  };
  for (let idx = 0; idx < messages.length; idx++) {
    const message = messages[idx];
    const lower = getLower(idx);
    if (!primary) {
      const pos = lower.indexOf(needle);
      if (pos >= 0) recordExact(message, lower, pos);
      continue;
    }
    const pPos = lower.indexOf(primary);
    if (pPos >= 0) {
      if ((unseen & 1) !== 0) {
        unseen &= ~1;
        anchor ??= { message, lower, pos: pPos, len: primary.length };
      }
      const pos = lower.indexOf(needle, Math.max(0, pPos - (needle.length - primary.length)));
      if (pos >= 0) {
        recordExact(message, lower, pos);
        continue;
      }
    } else if (firstExact || unseen === 1) continue;
    if (!firstExact && (unseen & ~1) !== 0) {
      for (let i = 1; i < tokens.length; i++) {
        const bit = 1 << i;
        if ((unseen & bit) === 0) continue;
        const tPos = lower.indexOf(tokens[i]);
        if (tPos >= 0) {
          unseen &= ~bit;
          anchor ??= { message, lower, pos: tPos, len: tokens[i].length };
        }
      }
    }
  }
  const exact = firstExact;
  if (exact) {
    const range = mapFoldedPosition(exact.message.text, exact.lower, exact.pos, needle.length);
    return range ? { seq: exact.message.seq, snippet: buildSnippet(exact.message.text, range.start), hitCount: Math.max(1, totalExactHits) } : null;
  }
  if (allMask !== 0 && unseen === 0 && anchor) {
    const range = mapFoldedPosition(anchor.message.text, anchor.lower, anchor.pos, anchor.len);
    return range ? { seq: anchor.message.seq, snippet: buildSnippet(anchor.message.text, range.start), hitCount: tokens.length } : null;
  }
  return null;
}
function findIndexedContentMatch(indexed, query) {
  const needle = query.trim().toLowerCase();
  if (!needle || !indexed.messages.length) return null;
  const tokens = tokenizeQuery(needle);
  if (tokens.length > 0 ? !tokens.every((t) => indexed.joinedLower.includes(t)) : !indexed.joinedLower.includes(needle)) return null;
  return matchWithLowerSource(indexed.messages, (i) => indexed.lowerTexts[i], needle, tokens);
}
function findContentMatch(messages, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  return matchWithLowerSource(messages, (i) => messages[i].text.toLowerCase(), needle, tokenizeQuery(needle));
}
function previewConversation(messages, query, options) {
  const needle = query.trim().toLowerCase();
  const tokens = tokenizeQuery(needle);
  const lowerCache = /* @__PURE__ */ new Map();
  const lowerAt = (i) => {
    let v = lowerCache.get(i);
    if (v === void 0) {
      v = messages[i].text.toLowerCase();
      lowerCache.set(i, v);
    }
    return v;
  };
  let firstMatch = null;
  let hit = -1;
  if (needle) {
    for (let i = 0; i < messages.length; i++) {
      const lower = lowerAt(i);
      const pos = lower.indexOf(needle);
      if (pos >= 0 && (firstMatch = mapFoldedPosition(messages[i].text, lower, pos, needle.length))) {
        hit = i;
        break;
      }
    }
    if (hit < 0 && tokens.length > 0) {
      let seenMask = 0;
      let best = { idx: -1, score: 0, token: tokens[0], pos: -1 };
      for (let i = 0; i < messages.length; i++) {
        const lower = lowerAt(i);
        let score = 0;
        let token = "";
        let pos = -1;
        for (let t = 0; t < tokens.length; t++) {
          const p = lower.indexOf(tokens[t]);
          if (p >= 0) {
            seenMask |= 1 << t;
            score++;
            if (!token) {
              token = tokens[t];
              pos = p;
            }
          }
        }
        if (score > best.score) best = { idx: i, score, token, pos };
      }
      if (seenMask === (1 << tokens.length) - 1 && best.idx >= 0) {
        hit = best.idx;
        firstMatch = mapFoldedPosition(messages[best.idx].text, lowerAt(best.idx), best.pos, best.token.length);
      }
    }
  }
  let start;
  let end;
  if (options?.beforeSeq !== void 0) {
    const b = messages.findIndex((r) => r.seq >= options.beforeSeq);
    end = b >= 0 ? b : messages.length;
    start = Math.max(0, end - 8);
  } else if (options?.afterSeq !== void 0) {
    let last = -1;
    for (let i = 0; i < messages.length; i++) if (messages[i].seq <= options.afterSeq) last = i;
    start = last >= 0 ? last + 1 : 0;
    end = Math.min(messages.length, start + 8);
  } else {
    start = hit >= 0 ? Math.max(0, hit - 2) : Math.max(0, messages.length - 8);
    end = Math.min(messages.length, start + 8);
  }
  return {
    hasEarlier: start > 0,
    hasLater: end < messages.length,
    totalMessages: messages.length,
    messages: messages.slice(start, end).map((row, idx) => {
      if (row.text.length <= 2e3) return { ...row, truncated: false };
      const msgIdx = start + idx;
      let match = msgIdx === hit ? firstMatch : null;
      if (!match && needle) {
        const lower = lowerAt(msgIdx);
        const pos = lower.indexOf(needle);
        if (pos >= 0) match = mapFoldedPosition(row.text, lower, pos, needle.length);
        else for (const token of tokens) {
          const tp = lower.indexOf(token);
          if (tp >= 0) {
            match = mapFoldedPosition(row.text, lower, tp, token.length);
            break;
          }
        }
      }
      const offset = match && match.end > 2e3 ? Math.max(0, match.start - 300) : 0;
      return { ...row, text: sliceWholeCharacters(row.text, offset, offset + 2e3), truncated: true };
    })
  };
}
function findTextRange(text, query) {
  const needle = query?.trim().toLowerCase();
  if (!needle) return null;
  const lower = text.toLowerCase();
  return mapFoldedPosition(text, lower, lower.indexOf(needle), needle.length);
}
function findAllTextRanges(text, query, options) {
  const needle = query?.trim().toLowerCase();
  if (!needle || !text) return [];
  const maxMatches = options?.maxMatches ?? 200;
  const lower = text.toLowerCase();
  const exact = findAllFoldedRanges(text, lower, needle, maxMatches);
  if (exact.length > 0 || !options?.allowTokenFallback) return exact;
  const tokens = tokenizeQuery(needle);
  if (!tokens.length) return [];
  const collected = tokens.flatMap((t) => findAllFoldedRanges(text, lower, t, maxMatches)).sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const r of collected) {
    const prev = merged.at(-1);
    if (!prev || r.start >= prev.end) {
      merged.push({ ...r });
      if (merged.length >= maxMatches) break;
    } else if (r.end > prev.end) prev.end = r.end;
  }
  return merged;
}
function mapFoldedPosition(text, lower, pos, len) {
  if (pos < 0) return null;
  if (text.length === lower.length) {
    const end = pos + len;
    return { start: splitsPair(text, pos) ? pos - 1 : pos, end: splitsPair(text, end) ? end + 1 : end };
  }
  let orig = 0;
  let folded = 0;
  let start;
  for (const ch of text) {
    const next = folded + ch.toLowerCase().length;
    if (start === void 0 && next > pos) start = orig;
    orig += ch.length;
    if (next >= pos + len) return { start: start ?? orig, end: orig };
    folded = next;
  }
  return null;
}
function findAllFoldedRanges(text, lower, needle, maxMatches = 200) {
  let pos = lower.indexOf(needle);
  if (pos < 0) return [];
  const step = Math.max(1, needle.length);
  const ranges = [];
  const pushMerged = (start, end) => {
    const prev = ranges.at(-1);
    if (!prev || start >= prev.end) ranges.push({ start, end });
    else if (end > prev.end) prev.end = end;
  };
  if (text.length === lower.length) {
    for (; pos >= 0 && ranges.length < maxMatches; pos = lower.indexOf(needle, pos + step)) {
      const end = pos + needle.length;
      pushMerged(splitsPair(text, pos) ? pos - 1 : pos, splitsPair(text, end) ? end + 1 : end);
    }
    return ranges;
  }
  const spans = [];
  let orig = 0;
  let fold = 0;
  for (const ch of text) {
    const next = orig + ch.length;
    fold += ch.toLowerCase().length;
    spans.push([orig, next, fold]);
    orig = next;
  }
  let cursor = 0;
  for (; pos >= 0 && ranges.length < maxMatches; pos = lower.indexOf(needle, pos + step)) {
    const targetEnd = pos + needle.length;
    while (cursor < spans.length && spans[cursor][2] <= pos) cursor++;
    if (cursor >= spans.length) break;
    let endIdx = cursor;
    while (endIdx < spans.length && spans[endIdx][2] < targetEnd) endIdx++;
    pushMerged(spans[cursor][0], spans[Math.min(endIdx, spans.length - 1)]?.[1] ?? orig);
  }
  return ranges;
}
function splitsPair(text, i) {
  const p = text.charCodeAt(i - 1);
  const c = text.charCodeAt(i);
  return p >= 55296 && p <= 56319 && c >= 56320 && c <= 57343;
}
function sliceWholeCharacters(text, start, end) {
  return text.slice(splitsPair(text, start) ? start + 1 : start, splitsPair(text, end) ? end - 1 : end);
}
const dayBoundaryCache = /* @__PURE__ */ new Map();
function dayBoundary(value, nextDay = false) {
  const key = nextDay ? `${value}+` : value;
  const cached = dayBoundaryCache.get(key);
  if (cached !== void 0) return cached;
  let result = NaN;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const y = Number(value.slice(0, 4));
    const m = Number(value.slice(5, 7));
    const d = Number(value.slice(8, 10));
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d) {
      if (nextDay) date.setDate(date.getDate() + 1);
      result = date.getTime();
    }
  }
  if (dayBoundaryCache.size >= 64) dayBoundaryCache.clear();
  dayBoundaryCache.set(key, result);
  return result;
}
function validUpdatedRange(from, to) {
  return (!from || Number.isFinite(dayBoundary(from))) && (!to || Number.isFinite(dayBoundary(to))) && (!from || !to || from <= to);
}
function matchesUpdatedRange(value, from, to) {
  if (!from && !to) return true;
  const startMs = from ? dayBoundary(from) : -Infinity;
  const endMs = to ? dayBoundary(to, true) : Infinity;
  if (from && !Number.isFinite(startMs) || to && !Number.isFinite(endMs) || from && to && from > to) return false;
  const time = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(time) && time >= startMs && time < endMs;
}
function sanitizeExportFilename(title, sessionId) {
  const raw = (title ?? "").trim().replace(/\.(?:md|markdown)$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const stem = sliceWholeCharacters(raw, 0, 64).replace(/-$/g, "") || "session";
  return `${stem}-${sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8) || "export"}.md`;
}
const escapeYaml = (v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;
function formatConversationMarkdown(messages, meta) {
  const title = meta.title?.trim() || meta.sessionId;
  const iso = (val) => {
    if (val === void 0) return "";
    const ms = typeof val === "number" ? val : Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
  };
  const created = iso(meta.createdAt);
  const updated = iso(meta.updatedAt);
  const header = [
    "---",
    `title: ${escapeYaml(title)}`,
    `session_id: ${escapeYaml(meta.sessionId)}`,
    ...meta.cwd ? [`workspace: ${escapeYaml(meta.cwd)}`] : [],
    ...meta.archived !== void 0 ? [`archived: ${meta.archived}`] : [],
    ...created ? [`created_at: ${escapeYaml(created)}`] : [],
    ...updated ? [`updated_at: ${escapeYaml(updated)}`] : [],
    `message_count: ${messages.length}`,
    "---",
    "",
    `# ${title}`,
    ""
  ];
  const user = meta.userLabel || "User";
  const assistant = meta.assistantLabel || "Assistant";
  return header.join("\n") + messages.map((m) => `## #${m.seq} \xB7 ${m.role === "user" ? user : assistant}

${m.text.trimEnd()}
`).join("\n---\n\n");
}
async function searchArchiveBatches(ids, query, call, { signal, onProgress, batchSize = SEARCH_BATCH_LIMIT } = {}) {
  const items = [];
  const failures = [];
  const unique = [...new Set(ids)];
  const size = Math.max(1, Math.min(SEARCH_BATCH_LIMIT, batchSize));
  const check = () => {
    if (signal?.aborted) throw new Error("\u641C\u7D22\u5DF2\u53D6\u6D88");
  };
  for (let start = 0; start < unique.length; start += size) {
    check();
    const res = searchResultSchema.parse(await call({ sessionIds: unique.slice(start, start + size), query }));
    check();
    items.push(...res.items);
    failures.push(...res.failures);
    onProgress?.({ done: Math.min(start + size, unique.length), total: unique.length, items: [...items], failures: [...failures] });
  }
  check();
  return { items, failures };
}
export {
  SEARCH_BATCH_LIMIT,
  buildIndexedConversation,
  copySessionText,
  discoveryInvocations,
  exportMarkdownInputSchema,
  exportMarkdownResultSchema,
  extractConversation,
  extractConversationFromJsonl,
  findAllTextRanges,
  findContentMatch,
  findIndexedContentMatch,
  findTextRange,
  formatConversationMarkdown,
  matchesQueryTokens,
  matchesUpdatedRange,
  previewConversation,
  previewInputSchema,
  previewResultSchema,
  sanitizeExportFilename,
  searchArchiveBatches,
  searchInputSchema,
  searchResultSchema,
  validUpdatedRange
};
