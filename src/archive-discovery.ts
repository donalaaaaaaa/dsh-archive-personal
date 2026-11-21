// Modified for DSH Personal Archive 0.4.0. See NOTICE.
import { record } from "./contracts.js";
import type {
  Schema,
  TextMessage,
  SearchHit,
  Failure,
  SearchInput,
  PreviewInput,
  ExportMarkdownInput,
  ExportMarkdownResult,
  SearchProgress,
} from "./contracts.js";

/** 归档正文检索、只读预览分页与 Markdown 导出的共享协议与纯函数。正文只包含用户和助手的文本。 */
const id = (value: unknown) => {
  if (typeof value !== "string" || !value.length || value.length > 1024) throw new TypeError("会话 ID 无效");
  return value;
};
const queryText = (value: unknown, required = false) => {
  if (typeof value !== "string" || value.length > 200 || (required && !value.trim())) throw new TypeError("关键词须为 1～200 个字符");
  return value.trim();
};
const sequence = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new TypeError("消息序号无效");
  return value;
};
const boundedString = (value: unknown, max: number) => {
  if (typeof value !== "string" || value.length > max) throw new TypeError("返回文本无效");
  return value;
};

export const searchInputSchema: Schema<SearchInput> = {
  parse(input: unknown) {
    const value = record(input);
    if (!value || !Array.isArray(value.sessionIds) || !value.sessionIds.length || value.sessionIds.length > 20) {
      throw new TypeError("每次检索须包含 1～20 个会话");
    }
    return { sessionIds: [...new Set(value.sessionIds.map(id))], query: queryText(value.query, true) };
  },
};

export const previewInputSchema: Schema<PreviewInput> = {
  parse(input: unknown) {
    const value = record(input);
    if (!value) throw new TypeError("预览参数无效");
    const beforeSeq = value.beforeSeq === undefined ? undefined : sequence(value.beforeSeq);
    const afterSeq = value.afterSeq === undefined ? undefined : sequence(value.afterSeq);
    if (beforeSeq !== undefined && afterSeq !== undefined) {
      throw new TypeError("预览分页不能同时指定 beforeSeq 与 afterSeq");
    }
    const parsed: PreviewInput = { sessionId: id(value.sessionId), query: queryText(value.query ?? "") };
    if (beforeSeq !== undefined) parsed.beforeSeq = beforeSeq;
    if (afterSeq !== undefined) parsed.afterSeq = afterSeq;
    return parsed;
  },
};

export const searchResultSchema = {
  parse(input: unknown) {
    const value = record(input);
    if (!value || !Array.isArray(value.items) || !Array.isArray(value.failures) || value.items.length > 20 || value.failures.length > 20) {
      throw new TypeError("检索结果无效");
    }
    return {
      items: value.items.map(record).map((row) => {
        const hit: SearchHit = {
          sessionId: id(row.sessionId),
          seq: sequence(row.seq),
          snippet: boundedString(row.snippet, 400),
        };
        if (row.hitCount !== undefined) {
          const count = sequence(row.hitCount);
          if (count > 0) hit.hitCount = count;
        }
        return hit;
      }),
      failures: value.failures.map(record).map((row) => ({
        sessionId: id(row.sessionId),
        message: boundedString(row.message, 500),
      })),
    };
  },
};

/** 只读预览中的单条消息；正文只保留用户和助手的文本。 */
export interface ArchivePreviewMessage {
  seq: number;
  role: string;
  text: string;
  truncated: boolean;
}

/** 只读预览的返回结构，供客户端消费方直接引用，避免从实现推导。 */
export interface ArchivePreviewResult {
  sessionId: string;
  hasEarlier: boolean;
  hasLater: boolean;
  totalMessages?: number;
  messages: ArchivePreviewMessage[];
}

export const previewResultSchema: Schema<ArchivePreviewResult> = {
  parse(input: unknown): ArchivePreviewResult {
    const value = record(input);
    if (
      !value ||
      !Array.isArray(value.messages) ||
      value.messages.length > 8 ||
      typeof value.hasEarlier !== "boolean" ||
      typeof value.hasLater !== "boolean"
    ) {
      throw new TypeError("预览结果无效");
    }
    const result: ArchivePreviewResult = {
      sessionId: id(value.sessionId),
      hasEarlier: value.hasEarlier,
      hasLater: value.hasLater,
      messages: value.messages.map(record).map((row) => {
        if (typeof row.role !== "string" || !["user", "assistant"].includes(row.role) || typeof row.truncated !== "boolean") {
          throw new TypeError("消息角色或截断状态无效");
        }
        return { seq: sequence(row.seq), role: row.role, text: boundedString(row.text, 2000), truncated: row.truncated };
      }),
    };
    if (value.totalMessages !== undefined) {
      result.totalMessages = sequence(value.totalMessages);
    }
    return result;
  },
};

export const exportMarkdownInputSchema: Schema<ExportMarkdownInput> = {
  parse(input: unknown): ExportMarkdownInput {
    const value = record(input);
    return { sessionId: id(value.sessionId) };
  },
};

export const exportMarkdownResultSchema: Schema<ExportMarkdownResult> = {
  parse(input: unknown): ExportMarkdownResult {
    const value = record(input);
    return {
      sessionId: id(value.sessionId),
      title: boundedString(value.title, 1024),
      filename: boundedString(value.filename, 512),
      markdown: boundedString(value.markdown, 8 * 1024 * 1024),
      messageCount: sequence(value.messageCount),
    };
  },
};

export async function copySessionText(text: string, clipboard = globalThis.navigator?.clipboard) {
  if (typeof text !== "string" || !text) throw Object.assign(new Error("没有可复制的内容"), { code: "copy.empty" });
  if (!clipboard?.writeText) throw Object.assign(new Error("当前环境不支持剪贴板，请在 HTTPS 或本机地址中打开页面"), { code: "copy.unavailable" });
  try {
    await clipboard.writeText(text);
  } catch {
    throw Object.assign(new Error("复制失败，请允许浏览器访问剪贴板后重试"), { code: "copy.denied" });
  }
}

export function discoveryInvocations() {
  const codec = (name: string, schema: Schema<unknown>) => ({
    mode: "strict",
    typeSymbol: `@local/dsh-archive-personal/types#${name}`,
    create: () => schema,
    schema,
  });
  const methods: [string, Schema<unknown>, Schema<unknown>][] = [
    ["searchSessionContent", searchInputSchema, searchResultSchema],
    ["searchArchivedContent", searchInputSchema, searchResultSchema],
    ["previewArchivedSession", previewInputSchema, previewResultSchema],
    ["previewSession", previewInputSchema, previewResultSchema],
    ["exportSessionMarkdown", exportMarkdownInputSchema, exportMarkdownResultSchema],
  ];
  return methods.map(([method, input, output]) => ({
    id: `@local/dsh-archive-personal#workspaceRegistry/${method}`,
    service: "workspaceRegistry",
    namespace: "workspaceRegistry",
    method,
    invocation: { kind: "direct" },
    parameters: [{ name: "input", wire: "input", source: "json", codec: codec(method + "Input", input) }],
    result: codec(method + "Result", output),
    sourceLocation: { file: "@local/dsh-archive-personal/lib/workspace.js", line: 1, column: 1 },
  }));
}

/** 读取持久化事件的原始对话文本，不把工具输出、推理或插件注入当作正文。 */
export function extractConversation(events: readonly unknown[]) {
  if (!Array.isArray(events)) throw new TypeError("会话日志无效");
  const messages: TextMessage[] = [];
  for (const rawEvent of events) {
    const event = record(rawEvent);
    if (event.type !== "user/message" && event.type !== "assistant/message") continue;
    const data = event.data && typeof event.data === "object" ? record(event.data) : {};
    const message = data.message && typeof data.message === "object" ? record(data.message) : data;
    const role = event.type === "user/message" ? "user" : "assistant";
    const source = message.source && typeof message.source === "object" ? record(message.source) : {};
    if (role === "user" && source.kind && source.kind !== "user") continue;
    const content = message?.content;
    const text =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content
              .filter((block) => block?.type === "text" && typeof block.text === "string")
              .map((block) => block.text)
              .join("\n")
          : "";
    if (text.trim()) messages.push({ seq: sequence(event.seq), role, text });
  }
  return messages;
}

function tokenizeQuery(needle: string): string[] {
  if (!needle.includes(" ") && !/\s/.test(needle)) return [];
  const parts = [...new Set(needle.split(/\s+/).filter(Boolean))];
  if (parts.length < 2 || parts.length > 6) return [];
  // 优先检测更长、区分度更高的词元
  return parts.sort((a, b) => b.length - a.length);
}

/** 判断文本是否命中完整关键词或全部空格分词（供客户端标题等多关键词检索复用）。 */
export function matchesQueryTokens(text: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const lower = text.toLowerCase();
  if (lower.includes(needle)) return true;
  const tokens = tokenizeQuery(needle);
  return tokens.length > 0 && tokens.every((token) => lower.includes(token));
}

function countOccurrencesAfter(haystack: string, needle: string, firstPos: number, limit = 999): number {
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

function buildSnippet(text: string, matchStart: number): string {
  const start = Math.max(0, matchStart - 70);
  return (
    (start ? "…" : "") +
    sliceWholeCharacters(text, start, start + 300) +
    (text.length > start + 300 ? "…" : "")
  );
}

/**
 * 单遍扫描消息列表：优先精确短语匹配并统计命中次数；
 * 若精确短语未命中且关键词含 2～6 个空格分词，仅探测尚未命中的词元位掩码，零二次分配。
 */
export function findContentMatch(messages: readonly TextMessage[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const tokens = tokenizeQuery(needle);
  const allTokenMask = tokens.length > 0 ? (1 << tokens.length) - 1 : 0;
  let unseenMask = allTokenMask;
  let tokenAnchorMessage: TextMessage | null = null;
  let tokenAnchorLower = "";
  let tokenAnchorPos = -1;
  let tokenAnchorLen = 0;

  let firstExactMessage: TextMessage | null = null;
  let firstExactLower = "";
  let firstExactPos = -1;
  let totalExactHits = 0;

  const primaryToken = tokens.length > 0 ? tokens[0] : "";

  for (const message of messages) {
    const lower = message.text.toLowerCase();
    // 若存在分词，最长词元必然是完整短语的子串；最长词元未命中时完整短语必不命中，省去二次扫描。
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
        const pos = lower.indexOf(needle, Math.max(0, pPos - (needle.length - primaryToken.length)));
        if (pos >= 0) {
          if (firstExactMessage === null) {
            firstExactMessage = message;
            firstExactLower = lower;
            firstExactPos = pos;
          }
          if (totalExactHits < 999) {
            totalExactHits = Math.min(999, totalExactHits + countOccurrencesAfter(lower, needle, pos, 999 - totalExactHits));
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
      hitCount: Math.max(1, totalExactHits),
    };
  }

  if (allTokenMask !== 0 && unseenMask === 0 && tokenAnchorMessage !== null) {
    const range = mapFoldedPosition(tokenAnchorMessage.text, tokenAnchorLower, tokenAnchorPos, tokenAnchorLen);
    if (!range) return null;
    return {
      seq: tokenAnchorMessage.seq,
      snippet: buildSnippet(tokenAnchorMessage.text, range.start),
      hitCount: tokens.length,
    };
  }

  return null;
}

/** 最近八条或指定锚点前后的八条；有命中时默认展示其附近上下文，正文超长时从命中附近截取。 */
export function previewConversation(
  messages: readonly TextMessage[],
  query: string,
  options?: { beforeSeq?: number; afterSeq?: number }
) {
  const needle = query.trim().toLowerCase();
  const tokens = tokenizeQuery(needle);
  let firstMatch: { start: number; end: number } | null = null;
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

  let start: number;
  let end: number;
  if (options?.beforeSeq !== undefined) {
    const boundary = messages.findIndex((row) => row.seq >= options.beforeSeq!);
    end = boundary >= 0 ? boundary : messages.length;
    start = Math.max(0, end - 8);
  } else if (options?.afterSeq !== undefined) {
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
      if (row.text.length <= 2000) return { ...row, truncated: false };
      const messageIndex = start + index;
      const match =
        messageIndex === hit
          ? firstMatch
          : needle
            ? findBestRangeForSnippet(row.text, needle, tokens)
            : null;
      const offset = match && match.end > 2000 ? Math.max(0, match.start - 300) : 0;
      return { ...row, text: sliceWholeCharacters(row.text, offset, offset + 2000), truncated: true };
    }),
  };
}

function findBestRangeForSnippet(text: string, needle: string, tokens: readonly string[]) {
  const exact = findFoldedRange(text, needle);
  if (exact) return exact;
  for (const token of tokens) {
    const tokenMatch = findFoldedRange(text, token);
    if (tokenMatch) return tokenMatch;
  }
  return null;
}

/** 不受系统语言影响；大小写展开的码元区间映射回原文，供片段和高亮共用。 */
export function findTextRange(text: string, query: string) {
  const needle = query?.trim().toLowerCase();
  if (!needle) return null;
  return findFoldedRange(text, needle);
}

/** 返回文本中全部不重叠的原文命中区间；支持精确短语优先及可选的多词高亮回退。 */
export function findAllTextRanges(
  text: string,
  query: string,
  options?: { allowTokenFallback?: boolean; maxMatches?: number }
): { start: number; end: number }[] {
  const needle = query?.trim().toLowerCase();
  if (!needle || !text) return [];
  const maxMatches = options?.maxMatches ?? 200;
  const exact = findAllFoldedRanges(text, needle, maxMatches);
  if (exact.length > 0 || !options?.allowTokenFallback) return exact;

  const tokens = tokenizeQuery(needle);
  if (tokens.length === 0) return [];
  const collected: { start: number; end: number }[] = [];
  for (const token of tokens) {
    for (const range of findAllFoldedRanges(text, token, maxMatches)) {
      collected.push(range);
    }
  }
  if (collected.length === 0) return [];
  collected.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: { start: number; end: number }[] = [];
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

function mapFoldedPosition(text: string, lower: string, position: number, needleLength: number) {
  if (position < 0) return null;
  // 默认 Unicode 小写映射只可能增加码元；等长时原文与小写文本共享索引。
  if (text.length === lower.length) {
    const end = position + needleLength;
    return {
      start: splitsPair(text, position) ? position - 1 : position,
      end: splitsPair(text, end) ? end + 1 : end,
    };
  }
  let original = 0;
  let folded = 0;
  let start: number | undefined;
  for (const character of text) {
    const next = folded + character.toLowerCase().length;
    if (start === undefined && next > position) start = original;
    original += character.length;
    if (next >= position + needleLength) return { start: start ?? original, end: original };
    folded = next;
  }
  return null;
}

function findFoldedRange(text: string, needle: string) {
  const lower = text.toLowerCase();
  return mapFoldedPosition(text, lower, lower.indexOf(needle), needle.length);
}

function findAllFoldedRanges(text: string, needle: string, maxMatches = 200): { start: number; end: number }[] {
  const lower = text.toLowerCase();
  let position = lower.indexOf(needle);
  if (position < 0) return [];
  const step = Math.max(1, needle.length);
  const ranges: { start: number; end: number }[] = [];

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

  // 构造折叠码元区间表，一次性映射全部命中位置。
  const charSpans: { origStart: number; origEnd: number; foldStart: number; foldEnd: number }[] = [];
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

function splitsPair(text: string, index: number) {
  const previous = text.charCodeAt(index - 1);
  const current = text.charCodeAt(index);
  return previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff;
}

/** 收缩截取边界以保留完整 Unicode 字符，并保持协议的码元长度上限。 */
function sliceWholeCharacters(text: string, start: number, end: number) {
  if (splitsPair(text, start)) start++;
  if (splitsPair(text, end)) end--;
  return text.slice(start, end);
}

/** 用户本地日期边界；结束日期包含当天，避免 UTC 转换导致跨日遗漏。 */
function dayBoundary(value: string, nextDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return NaN;
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.getTime();
}

export function validUpdatedRange(from: string, to: string) {
  return (!from || Number.isFinite(dayBoundary(from))) && (!to || Number.isFinite(dayBoundary(to))) && (!from || !to || from <= to);
}

export function matchesUpdatedRange(value: string | number | undefined, from: string, to: string) {
  if (!validUpdatedRange(from, to)) return false;
  if (!from && !to) return true;
  const time = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(time) && (!from || time >= dayBoundary(from)) && (!to || time < dayBoundary(to, true));
}

/** 生成安全且可读的 Markdown 导出文件名。 */
export function sanitizeExportFilename(title: string | undefined, sessionId: string): string {
  const withoutExt = (title ?? "").trim().replace(/\.(?:md|markdown)$/i, "");
  const raw = withoutExt.replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const stem = sliceWholeCharacters(raw, 0, 64).replace(/-$/g, "") || "session";
  const shortId = sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8) || "export";
  return `${stem}-${shortId}.md`;
}

function escapeYamlString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;
}

/** 将提取后的用户/助手纯文本对话格式化为带 YAML Frontmatter 的 PKM 友好 Markdown。 */
export function formatConversationMarkdown(
  messages: readonly TextMessage[],
  meta: {
    sessionId: string;
    title?: string;
    cwd?: string;
    archived?: boolean;
    createdAt?: number | string;
    updatedAt?: number | string;
    userLabel?: string;
    assistantLabel?: string;
  }
): string {
  const title = meta.title?.trim() || meta.sessionId;
  const isoOrEmpty = (val: number | string | undefined) => {
    if (val === undefined) return "";
    const ms = typeof val === "number" ? val : Date.parse(val);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
  };
  const createdIso = isoOrEmpty(meta.createdAt);
  const updatedIso = isoOrEmpty(meta.updatedAt);
  const frontmatter = [
    "---",
    `title: ${escapeYamlString(title)}`,
    `session_id: ${escapeYamlString(meta.sessionId)}`,
    ...(meta.cwd ? [`workspace: ${escapeYamlString(meta.cwd)}`] : []),
    ...(meta.archived !== undefined ? [`archived: ${meta.archived}`] : []),
    ...(createdIso ? [`created_at: ${escapeYamlString(createdIso)}`] : []),
    ...(updatedIso ? [`updated_at: ${escapeYamlString(updatedIso)}`] : []),
    `message_count: ${messages.length}`,
    "---",
    "",
    `# ${title}`,
    "",
  ];
  const userLabel = meta.userLabel || "User";
  const assistantLabel = meta.assistantLabel || "Assistant";
  const sections = messages.map((msg) => {
    const speaker = msg.role === "user" ? userLabel : assistantLabel;
    return `## #${msg.seq} · ${speaker}\n\n${msg.text.trimEnd()}\n`;
  });
  return frontmatter.join("\n") + sections.join("\n---\n\n");
}

/** 顺序分批限制宿主瞬时负载；取消会阻止后续批次和迟到结果发布。 */
export async function searchArchiveBatches(
  ids: readonly string[],
  query: string,
  call: (input: SearchInput) => Promise<unknown>,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (progress: SearchProgress) => void } = {}
) {
  const items: SearchHit[] = [];
  const failures: Failure[] = [];
  const unique = [...new Set(ids)];
  const check = () => {
    if (signal?.aborted) throw new Error("搜索已取消");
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
