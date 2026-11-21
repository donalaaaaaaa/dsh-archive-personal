// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { record } from "./contracts.js";
const id = (value) => {
  if (typeof value !== "string" || !value.length || value.length > 1024) throw new TypeError("\u4F1A\u8BDD ID \u65E0\u6548");
  return value;
};
const queryText = (value, required = false) => {
  if (typeof value !== "string" || value.length > 200 || required && !value.trim()) throw new TypeError("\u5173\u952E\u8BCD\u987B\u4E3A 1\uFF5E200 \u4E2A\u5B57\u7B26");
  return value.trim();
};
const sequence = (value) => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new TypeError("\u6D88\u606F\u5E8F\u53F7\u65E0\u6548");
  return value;
};
const boundedString = (value, max) => {
  if (typeof value !== "string" || value.length > max) throw new TypeError("\u8FD4\u56DE\u6587\u672C\u65E0\u6548");
  return value;
};
const searchInputSchema = {
  parse(input) {
    const value = record(input);
    if (!value || !Array.isArray(value.sessionIds) || !value.sessionIds.length || value.sessionIds.length > 20) {
      throw new TypeError("\u6BCF\u6B21\u68C0\u7D22\u987B\u5305\u542B 1\uFF5E20 \u4E2A\u4F1A\u8BDD");
    }
    return { sessionIds: [...new Set(value.sessionIds.map(id))], query: queryText(value.query, true) };
  }
};
const previewInputSchema = {
  parse(input) {
    const value = record(input);
    if (!value) throw new TypeError("\u9884\u89C8\u53C2\u6570\u65E0\u6548");
    const beforeSeq = value.beforeSeq === void 0 ? void 0 : sequence(value.beforeSeq);
    const afterSeq = value.afterSeq === void 0 ? void 0 : sequence(value.afterSeq);
    if (beforeSeq !== void 0 && afterSeq !== void 0) {
      throw new TypeError("\u9884\u89C8\u5206\u9875\u4E0D\u80FD\u540C\u65F6\u6307\u5B9A beforeSeq \u4E0E afterSeq");
    }
    const parsed = { sessionId: id(value.sessionId), query: queryText(value.query ?? "") };
    if (beforeSeq !== void 0) parsed.beforeSeq = beforeSeq;
    if (afterSeq !== void 0) parsed.afterSeq = afterSeq;
    return parsed;
  }
};
const searchResultSchema = {
  parse(input) {
    const value = record(input);
    if (!value || !Array.isArray(value.items) || !Array.isArray(value.failures) || value.items.length > 20 || value.failures.length > 20) {
      throw new TypeError("\u68C0\u7D22\u7ED3\u679C\u65E0\u6548");
    }
    return {
      items: value.items.map(record).map((row) => {
        const hit = {
          sessionId: id(row.sessionId),
          seq: sequence(row.seq),
          snippet: boundedString(row.snippet, 400)
        };
        if (row.hitCount !== void 0) {
          const count = sequence(row.hitCount);
          if (count > 0) hit.hitCount = count;
        }
        return hit;
      }),
      failures: value.failures.map(record).map((row) => ({
        sessionId: id(row.sessionId),
        message: boundedString(row.message, 500)
      }))
    };
  }
};
const previewResultSchema = {
  parse(input) {
    const value = record(input);
    if (!value || !Array.isArray(value.messages) || value.messages.length > 8 || typeof value.hasEarlier !== "boolean" || typeof value.hasLater !== "boolean") {
      throw new TypeError("\u9884\u89C8\u7ED3\u679C\u65E0\u6548");
    }
    const result = {
      sessionId: id(value.sessionId),
      hasEarlier: value.hasEarlier,
      hasLater: value.hasLater,
      messages: value.messages.map(record).map((row) => {
        if (typeof row.role !== "string" || !["user", "assistant"].includes(row.role) || typeof row.truncated !== "boolean") {
          throw new TypeError("\u6D88\u606F\u89D2\u8272\u6216\u622A\u65AD\u72B6\u6001\u65E0\u6548");
        }
        return { seq: sequence(row.seq), role: row.role, text: boundedString(row.text, 2e3), truncated: row.truncated };
      })
    };
    if (value.totalMessages !== void 0) {
      result.totalMessages = sequence(value.totalMessages);
    }
    return result;
  }
};
const exportMarkdownInputSchema = {
  parse(input) {
    const value = record(input);
    return { sessionId: id(value.sessionId) };
  }
};
const exportMarkdownResultSchema = {
  parse(input) {
    const value = record(input);
    return {
      sessionId: id(value.sessionId),
      title: boundedString(value.title, 1024),
      filename: boundedString(value.filename, 512),
      markdown: boundedString(value.markdown, 8 * 1024 * 1024),
      messageCount: sequence(value.messageCount)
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
  const codec = (name, schema) => ({
    mode: "strict",
    typeSymbol: `@local/dsh-archive-personal/types#${name}`,
    create: () => schema,
    schema
  });
  const methods = [
    ["searchSessionContent", searchInputSchema, searchResultSchema],
    ["searchArchivedContent", searchInputSchema, searchResultSchema],
    ["previewArchivedSession", previewInputSchema, previewResultSchema],
    ["previewSession", previewInputSchema, previewResultSchema],
    ["exportSessionMarkdown", exportMarkdownInputSchema, exportMarkdownResultSchema]
  ];
  return methods.map(([method, input, output]) => ({
    id: `@local/dsh-archive-personal#workspaceRegistry/${method}`,
    service: "workspaceRegistry",
    namespace: "workspaceRegistry",
    method,
    invocation: { kind: "direct" },
    parameters: [{ name: "input", wire: "input", source: "json", codec: codec(method + "Input", input) }],
    result: codec(method + "Result", output),
    sourceLocation: { file: "@local/dsh-archive-personal/lib/workspace.js", line: 1, column: 1 }
  }));
}
function extractConversation(events) {
  if (!Array.isArray(events)) throw new TypeError("\u4F1A\u8BDD\u65E5\u5FD7\u65E0\u6548");
  const messages = [];
  for (const rawEvent of events) {
    const event = record(rawEvent);
    if (event.type !== "user/message" && event.type !== "assistant/message") continue;
    const data = event.data && typeof event.data === "object" ? record(event.data) : {};
    const message = data.message && typeof data.message === "object" ? record(data.message) : data;
    const role = event.type === "user/message" ? "user" : "assistant";
    const source = message.source && typeof message.source === "object" ? record(message.source) : {};
    if (role === "user" && source.kind && source.kind !== "user") continue;
    const content = message?.content;
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.filter((block) => block?.type === "text" && typeof block.text === "string").map((block) => block.text).join("\n") : "";
    if (text.trim()) messages.push({ seq: sequence(event.seq), role, text });
  }
  return messages;
}
function tokenizeQuery(needle) {
  if (!needle.includes(" ") && !/\s/.test(needle)) return [];
  const parts = [...new Set(needle.split(/\s+/).filter(Boolean))];
  if (parts.length < 2 || parts.length > 6) return [];
  return parts.sort((a, b) => b.length - a.length);
}
function matchesQueryTokens(text, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const lower = text.toLowerCase();
  if (lower.includes(needle)) return true;
  const tokens = tokenizeQuery(needle);
  return tokens.length > 0 && tokens.every((token) => lower.includes(token));
}
function countOccurrencesAfter(haystack, needle, firstPos, limit = 999) {
  let count = 1;
  let cursor = firstPos + Math.max(1, needle.length);
  const step = Math.max(1, needle.length);
  while (count < limit && cursor <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, cursor);
    if (idx < 0) break;
    count++;
    cursor = idx + step;
  }
  return count;
}
function buildSnippet(text, matchStart) {
  const start = Math.max(0, matchStart - 70);
  return (start ? "\u2026" : "") + sliceWholeCharacters(text, start, start + 300) + (text.length > start + 300 ? "\u2026" : "");
}
function findContentMatch(messages, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const tokens = tokenizeQuery(needle);
  const allTokenMask = tokens.length > 0 ? (1 << tokens.length) - 1 : 0;
  let unseenMask = allTokenMask;
  let tokenAnchorMessage = null;
  let tokenAnchorLower = "";
  let tokenAnchorPos = -1;
  let tokenAnchorLen = 0;
  let firstExactMessage = null;
  let firstExactLower = "";
  let firstExactPos = -1;
  let totalExactHits = 0;
  const primaryToken = tokens.length > 0 ? tokens[0] : "";
  for (const message of messages) {
    const lower = message.text.toLowerCase();
    if (primaryToken) {
      const pPos = lower.indexOf(primaryToken);
      if (pPos >= 0) {
        if ((unseenMask & 1) !== 0) {
          unseenMask &= ~1;
          if (tokenAnchorMessage === null) {
            tokenAnchorMessage = message;
            tokenAnchorLower = lower;
            tokenAnchorPos = pPos;
            tokenAnchorLen = primaryToken.length;
          }
        }
        const pos2 = lower.indexOf(needle, Math.max(0, pPos - (needle.length - primaryToken.length)));
        if (pos2 >= 0) {
          if (firstExactMessage === null) {
            firstExactMessage = message;
            firstExactLower = lower;
            firstExactPos = pos2;
          }
          if (totalExactHits < 999) {
            totalExactHits = Math.min(999, totalExactHits + countOccurrencesAfter(lower, needle, pos2, 999 - totalExactHits));
          }
          continue;
        }
      } else if (firstExactMessage !== null || unseenMask === 1) {
        continue;
      }
      if (firstExactMessage === null && (unseenMask & ~1) !== 0) {
        for (let i = 1; i < tokens.length; i++) {
          const bit = 1 << i;
          if ((unseenMask & bit) === 0) continue;
          const tPos = lower.indexOf(tokens[i]);
          if (tPos >= 0) {
            unseenMask &= ~bit;
            if (tokenAnchorMessage === null) {
              tokenAnchorMessage = message;
              tokenAnchorLower = lower;
              tokenAnchorPos = tPos;
              tokenAnchorLen = tokens[i].length;
            }
          }
        }
      }
      continue;
    }
    const pos = lower.indexOf(needle);
    if (pos >= 0) {
      if (firstExactMessage === null) {
        firstExactMessage = message;
        firstExactLower = lower;
        firstExactPos = pos;
      }
      if (totalExactHits < 999) {
        totalExactHits = Math.min(999, totalExactHits + countOccurrencesAfter(lower, needle, pos, 999 - totalExactHits));
      }
    }
  }
  if (firstExactMessage !== null) {
    const range = mapFoldedPosition(firstExactMessage.text, firstExactLower, firstExactPos, needle.length);
    if (!range) return null;
    return {
      seq: firstExactMessage.seq,
      snippet: buildSnippet(firstExactMessage.text, range.start),
      hitCount: Math.max(1, totalExactHits)
    };
  }
  if (allTokenMask !== 0 && unseenMask === 0 && tokenAnchorMessage !== null) {
    const range = mapFoldedPosition(tokenAnchorMessage.text, tokenAnchorLower, tokenAnchorPos, tokenAnchorLen);
    if (!range) return null;
    return {
      seq: tokenAnchorMessage.seq,
      snippet: buildSnippet(tokenAnchorMessage.text, range.start),
      hitCount: tokens.length
    };
  }
  return null;
}
function previewConversation(messages, query, options) {
  const needle = query.trim().toLowerCase();
  const tokens = tokenizeQuery(needle);
  let firstMatch = null;
  let hit = -1;
  if (needle) {
    hit = messages.findIndex((row) => {
      firstMatch = findFoldedRange(row.text, needle);
      return firstMatch !== null;
    });
    if (hit < 0 && tokens.length > 0) {
      const lowers = messages.map((row) => row.text.toLowerCase());
      if (tokens.every((token) => lowers.some((lower) => lower.includes(token)))) {
        let bestIdx = -1;
        let bestScore = 0;
        let bestToken = tokens[0];
        for (let i = 0; i < lowers.length; i++) {
          let score = 0;
          let matchedToken = "";
          for (const token of tokens) {
            if (lowers[i].includes(token)) {
              score++;
              if (!matchedToken) matchedToken = token;
            }
          }
          if (score > bestScore) {
            bestScore = score;
            bestIdx = i;
            bestToken = matchedToken;
          }
        }
        if (bestIdx >= 0) {
          hit = bestIdx;
          firstMatch = findFoldedRange(messages[bestIdx].text, bestToken);
        }
      }
    }
  }
  let start;
  let end;
  if (options?.beforeSeq !== void 0) {
    const boundary = messages.findIndex((row) => row.seq >= options.beforeSeq);
    end = boundary >= 0 ? boundary : messages.length;
    start = Math.max(0, end - 8);
  } else if (options?.afterSeq !== void 0) {
    let lastAtOrBefore = -1;
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].seq <= options.afterSeq) lastAtOrBefore = i;
    }
    start = lastAtOrBefore >= 0 ? lastAtOrBefore + 1 : 0;
    end = Math.min(messages.length, start + 8);
  } else {
    start = hit >= 0 ? Math.max(0, hit - 2) : Math.max(0, messages.length - 8);
    end = Math.min(messages.length, start + 8);
  }
  return {
    hasEarlier: start > 0,
    hasLater: end < messages.length,
    totalMessages: messages.length,
    messages: messages.slice(start, end).map((row, index) => {
      if (row.text.length <= 2e3) return { ...row, truncated: false };
      const messageIndex = start + index;
      const match = messageIndex === hit ? firstMatch : needle ? findBestRangeForSnippet(row.text, needle, tokens) : null;
      const offset = match && match.end > 2e3 ? Math.max(0, match.start - 300) : 0;
      return { ...row, text: sliceWholeCharacters(row.text, offset, offset + 2e3), truncated: true };
    })
  };
}
function findBestRangeForSnippet(text, needle, tokens) {
  const exact = findFoldedRange(text, needle);
  if (exact) return exact;
  for (const token of tokens) {
    const tokenMatch = findFoldedRange(text, token);
    if (tokenMatch) return tokenMatch;
  }
  return null;
}
function findTextRange(text, query) {
  const needle = query?.trim().toLowerCase();
  if (!needle) return null;
  return findFoldedRange(text, needle);
}
function findAllTextRanges(text, query, options) {
  const needle = query?.trim().toLowerCase();
  if (!needle || !text) return [];
  const maxMatches = options?.maxMatches ?? 200;
  const exact = findAllFoldedRanges(text, needle, maxMatches);
  if (exact.length > 0 || !options?.allowTokenFallback) return exact;
  const tokens = tokenizeQuery(needle);
  if (tokens.length === 0) return [];
  const collected = [];
  for (const token of tokens) {
    for (const range of findAllFoldedRanges(text, token, maxMatches)) {
      collected.push(range);
    }
  }
  if (collected.length === 0) return [];
  collected.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const range of collected) {
    const prev = merged.at(-1);
    if (!prev || range.start >= prev.end) {
      merged.push({ ...range });
      if (merged.length >= maxMatches) break;
    } else if (range.end > prev.end) {
      prev.end = range.end;
    }
  }
  return merged;
}
function mapFoldedPosition(text, lower, position, needleLength) {
  if (position < 0) return null;
  if (text.length === lower.length) {
    const end = position + needleLength;
    return {
      start: splitsPair(text, position) ? position - 1 : position,
      end: splitsPair(text, end) ? end + 1 : end
    };
  }
  let original = 0;
  let folded = 0;
  let start;
  for (const character of text) {
    const next = folded + character.toLowerCase().length;
    if (start === void 0 && next > position) start = original;
    original += character.length;
    if (next >= position + needleLength) return { start: start ?? original, end: original };
    folded = next;
  }
  return null;
}
function findFoldedRange(text, needle) {
  const lower = text.toLowerCase();
  return mapFoldedPosition(text, lower, lower.indexOf(needle), needle.length);
}
function findAllFoldedRanges(text, needle, maxMatches = 200) {
  const lower = text.toLowerCase();
  let position = lower.indexOf(needle);
  if (position < 0) return [];
  const step = Math.max(1, needle.length);
  const ranges = [];
  if (text.length === lower.length) {
    while (position >= 0 && ranges.length < maxMatches) {
      const rawEnd = position + needle.length;
      const start = splitsPair(text, position) ? position - 1 : position;
      const end = splitsPair(text, rawEnd) ? rawEnd + 1 : rawEnd;
      const prev = ranges.at(-1);
      if (!prev || start >= prev.end) ranges.push({ start, end });
      else if (end > prev.end) prev.end = end;
      position = lower.indexOf(needle, position + step);
    }
    return ranges;
  }
  const charSpans = [];
  let origOffset = 0;
  let foldOffset = 0;
  for (const ch of text) {
    const origNext = origOffset + ch.length;
    const foldNext = foldOffset + ch.toLowerCase().length;
    charSpans.push({ origStart: origOffset, origEnd: origNext, foldStart: foldOffset, foldEnd: foldNext });
    origOffset = origNext;
    foldOffset = foldNext;
  }
  let spanCursor = 0;
  while (position >= 0 && ranges.length < maxMatches) {
    const targetEnd = position + needle.length;
    while (spanCursor < charSpans.length && charSpans[spanCursor].foldEnd <= position) spanCursor++;
    const startSpan = charSpans[spanCursor];
    if (!startSpan) break;
    let endIdx = spanCursor;
    while (endIdx < charSpans.length && charSpans[endIdx].foldEnd < targetEnd) endIdx++;
    const endSpan = charSpans[Math.min(endIdx, charSpans.length - 1)];
    const start = startSpan.origStart;
    const end = endSpan ? endSpan.origEnd : origOffset;
    const prev = ranges.at(-1);
    if (!prev || start >= prev.end) ranges.push({ start, end });
    else if (end > prev.end) prev.end = end;
    position = lower.indexOf(needle, position + step);
  }
  return ranges;
}
function splitsPair(text, index) {
  const previous = text.charCodeAt(index - 1);
  const current = text.charCodeAt(index);
  return previous >= 55296 && previous <= 56319 && current >= 56320 && current <= 57343;
}
function sliceWholeCharacters(text, start, end) {
  if (splitsPair(text, start)) start++;
  if (splitsPair(text, end)) end--;
  return text.slice(start, end);
}
function dayBoundary(value, nextDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return NaN;
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.getTime();
}
function validUpdatedRange(from, to) {
  return (!from || Number.isFinite(dayBoundary(from))) && (!to || Number.isFinite(dayBoundary(to))) && (!from || !to || from <= to);
}
function matchesUpdatedRange(value, from, to) {
  if (!validUpdatedRange(from, to)) return false;
  if (!from && !to) return true;
  const time = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(time) && (!from || time >= dayBoundary(from)) && (!to || time < dayBoundary(to, true));
}
function sanitizeExportFilename(title, sessionId) {
  const withoutExt = (title ?? "").trim().replace(/\.(?:md|markdown)$/i, "");
  const raw = withoutExt.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const stem = sliceWholeCharacters(raw, 0, 64).replace(/-$/g, "") || "session";
  const shortId = sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8) || "export";
  return `${stem}-${shortId}.md`;
}
function escapeYamlString(value) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;
}
function formatConversationMarkdown(messages, meta) {
  const title = meta.title?.trim() || meta.sessionId;
  const isoOrEmpty = (val) => {
    if (val === void 0) return "";
    const ms = typeof val === "number" ? val : Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
  };
  const createdIso = isoOrEmpty(meta.createdAt);
  const updatedIso = isoOrEmpty(meta.updatedAt);
  const frontmatter = [
    "---",
    `title: ${escapeYamlString(title)}`,
    `session_id: ${escapeYamlString(meta.sessionId)}`,
    ...meta.cwd ? [`workspace: ${escapeYamlString(meta.cwd)}`] : [],
    ...meta.archived !== void 0 ? [`archived: ${meta.archived}`] : [],
    ...createdIso ? [`created_at: ${escapeYamlString(createdIso)}`] : [],
    ...updatedIso ? [`updated_at: ${escapeYamlString(updatedIso)}`] : [],
    `message_count: ${messages.length}`,
    "---",
    "",
    `# ${title}`,
    ""
  ];
  const userLabel = meta.userLabel || "User";
  const assistantLabel = meta.assistantLabel || "Assistant";
  const sections = messages.map((msg) => {
    const speaker = msg.role === "user" ? userLabel : assistantLabel;
    return `## #${msg.seq} \xB7 ${speaker}

${msg.text.trimEnd()}
`;
  });
  return frontmatter.join("\n") + sections.join("\n---\n\n");
}
async function searchArchiveBatches(ids, query, call, { signal, onProgress } = {}) {
  const items = [];
  const failures = [];
  const unique = [...new Set(ids)];
  const check = () => {
    if (signal?.aborted) throw new Error("\u641C\u7D22\u5DF2\u53D6\u6D88");
  };
  for (let start = 0; start < unique.length; start += 20) {
    check();
    const result = searchResultSchema.parse(await call({ sessionIds: unique.slice(start, start + 20), query }));
    check();
    items.push(...result.items);
    failures.push(...result.failures);
    onProgress?.({ done: Math.min(start + 20, unique.length), total: unique.length, items: [...items], failures: [...failures] });
  }
  check();
  return { items, failures };
}
export {
  copySessionText,
  discoveryInvocations,
  exportMarkdownInputSchema,
  exportMarkdownResultSchema,
  extractConversation,
  findAllTextRanges,
  findContentMatch,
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
