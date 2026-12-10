// Modified for DSH Personal Archive. See NOTICE.
import { record, strictCodec, workspaceInvocation } from "./contracts.js";
import type {
	Schema, TextMessage, SearchHit, Failure, SearchInput, PreviewInput,
	ExportMarkdownInput, ExportMarkdownResult, SearchProgress,
} from "./contracts.js";

export const SEARCH_BATCH_LIMIT = 200;

const id = (v: unknown) => {
	if (typeof v !== "string" || !v.length || v.length > 1024) throw new TypeError("会话 ID 无效");
	return v;
};
const queryText = (v: unknown, required = false) => {
	if (typeof v !== "string" || v.length > 200 || (required && !v.trim())) throw new TypeError("关键词须为 1～200 个字符");
	return v.trim();
};
const sequence = (v: unknown): number => {
	if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new TypeError("消息序号无效");
	return v;
};
const boundedString = (v: unknown, max: number) => {
	if (typeof v !== "string" || v.length > max) throw new TypeError("返回文本无效");
	return v;
};

export const searchInputSchema: Schema<SearchInput> = {
	parse(input) {
		const v = record(input);
		if (!Array.isArray(v.sessionIds) || !v.sessionIds.length || v.sessionIds.length > SEARCH_BATCH_LIMIT) {
			throw new TypeError(`每次检索须包含 1～${SEARCH_BATCH_LIMIT} 个会话`);
		}
		return { sessionIds: [...new Set(v.sessionIds.map(id))], query: queryText(v.query, true) };
	},
};

export const previewInputSchema: Schema<PreviewInput> = {
	parse(input) {
		const v = record(input);
		const beforeSeq = v.beforeSeq === undefined ? undefined : sequence(v.beforeSeq);
		const afterSeq = v.afterSeq === undefined ? undefined : sequence(v.afterSeq);
		if (beforeSeq !== undefined && afterSeq !== undefined) throw new TypeError("预览分页不能同时指定 beforeSeq 与 afterSeq");
		const parsed: PreviewInput = { sessionId: id(v.sessionId), query: queryText(v.query ?? "") };
		if (beforeSeq !== undefined) parsed.beforeSeq = beforeSeq;
		if (afterSeq !== undefined) parsed.afterSeq = afterSeq;
		return parsed;
	},
};

export const searchResultSchema = {
	parse(input: unknown) {
		const v = record(input);
		if (!Array.isArray(v.items) || !Array.isArray(v.failures) || v.items.length > SEARCH_BATCH_LIMIT || v.failures.length > SEARCH_BATCH_LIMIT) {
			throw new TypeError("检索结果无效");
		}
		return {
			items: v.items.map(record).map((row) => {
				const hit: SearchHit = { sessionId: id(row.sessionId), seq: sequence(row.seq), snippet: boundedString(row.snippet, 400) };
				if (row.hitCount !== undefined) { const count = sequence(row.hitCount); if (count > 0) hit.hitCount = count; }
				return hit;
			}),
			failures: v.failures.map(record).map((row) => ({ sessionId: id(row.sessionId), message: boundedString(row.message, 500) })),
		};
	},
};

export interface ArchivePreviewMessage { seq: number; role: string; text: string; truncated: boolean; }
export interface ArchivePreviewResult {
	sessionId: string;
	hasEarlier: boolean;
	hasLater: boolean;
	totalMessages?: number;
	messages: ArchivePreviewMessage[];
}

export const previewResultSchema: Schema<ArchivePreviewResult> = {
	parse(input): ArchivePreviewResult {
		const v = record(input);
		if (!Array.isArray(v.messages) || v.messages.length > 8 || typeof v.hasEarlier !== "boolean" || typeof v.hasLater !== "boolean") {
			throw new TypeError("预览结果无效");
		}
		const result: ArchivePreviewResult = {
			sessionId: id(v.sessionId),
			hasEarlier: v.hasEarlier,
			hasLater: v.hasLater,
			messages: v.messages.map(record).map((row) => {
				if ((row.role !== "user" && row.role !== "assistant") || typeof row.truncated !== "boolean") throw new TypeError("消息角色或截断状态无效");
				return { seq: sequence(row.seq), role: row.role, text: boundedString(row.text, 2000), truncated: row.truncated };
			}),
		};
		if (v.totalMessages !== undefined) result.totalMessages = sequence(v.totalMessages);
		return result;
	},
};

export const exportMarkdownInputSchema: Schema<ExportMarkdownInput> = {
	parse(input) { return { sessionId: id(record(input).sessionId) }; },
};

export const exportMarkdownResultSchema: Schema<ExportMarkdownResult> = {
	parse(input) {
		const v = record(input);
		return {
			sessionId: id(v.sessionId),
			title: boundedString(v.title, 1024),
			filename: boundedString(v.filename, 512),
			markdown: boundedString(v.markdown, 8 * 1024 * 1024),
			messageCount: sequence(v.messageCount),
		};
	},
};

export async function copySessionText(text: string, clipboard = globalThis.navigator?.clipboard) {
	if (typeof text !== "string" || !text) throw Object.assign(new Error("没有可复制的内容"), { code: "copy.empty" });
	if (!clipboard?.writeText) throw Object.assign(new Error("当前环境不支持剪贴板，请在 HTTPS 或本机地址中打开页面"), { code: "copy.unavailable" });
	try { await clipboard.writeText(text); }
	catch { throw Object.assign(new Error("复制失败，请允许浏览器访问剪贴板后重试"), { code: "copy.denied" }); }
}

export function discoveryInvocations() {
	const T = (name: string) => `@local/dsh-archive-personal/types#${name}`;
	const methods: [string, Schema<unknown>, Schema<unknown>][] = [
		["searchSessionContent", searchInputSchema, searchResultSchema],
		["searchArchivedContent", searchInputSchema, searchResultSchema],
		["previewArchivedSession", previewInputSchema, previewResultSchema],
		["previewSession", previewInputSchema, previewResultSchema],
		["exportSessionMarkdown", exportMarkdownInputSchema, exportMarkdownResultSchema],
	];
	return methods.map(([method, input, output]) =>
		workspaceInvocation(method, [{ name: "input", wire: "input", source: "json", codec: strictCodec(T(`${method}Input`), input) }], strictCodec(T(`${method}Result`), output)),
	);
}

function extractMessageFromEvent(rawEvent: unknown): TextMessage | null {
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
		const parts: string[] = [];
		for (const b of content) if (b && typeof b === "object" && b.type === "text" && typeof b.text === "string") parts.push(b.text);
		text = parts.join("\n");
	}
	return text.trim() ? { seq: sequence(event.seq), role, text } : null;
}

export function extractConversation(events: readonly unknown[]): TextMessage[] {
	if (!Array.isArray(events)) throw new TypeError("会话日志无效");
	const messages: TextMessage[] = [];
	for (const raw of events) { const m = extractMessageFromEvent(raw); if (m) messages.push(m); }
	return messages;
}

/** 直接扫描 JSONL 跳过 85%–95% 的工具/推理日志解析开销。 */
export function extractConversationFromJsonl(rawText: string): TextMessage[] | null {
	const firstNl = rawText.indexOf("\n");
	const headerLine = (firstNl >= 0 ? rawText.slice(0, firstNl) : rawText).trim();
	if (!headerLine.startsWith("{")) return null;
	try {
		const h = JSON.parse(headerLine) as Record<string, unknown>;
		if (!h || typeof h !== "object" || Array.isArray(h) || (typeof h.id !== "string" && h.type !== "session/header")) return null;
	} catch { return null; }

	const messages: TextMessage[] = [];
	for (let start = firstNl >= 0 ? firstNl + 1 : rawText.length; start < rawText.length;) {
		let end = rawText.indexOf("\n", start);
		if (end < 0) end = rawText.length;
		if (end > start) {
			const line = rawText.slice(start, end);
			if (line.includes('"user/message"') || line.includes('"assistant/message"')) {
				try { const m = extractMessageFromEvent(JSON.parse(line)); if (m) messages.push(m); }
				catch { return null; }
			}
		}
		start = end + 1;
	}
	return messages;
}

export interface IndexedConversation {
	readonly messages: readonly TextMessage[];
	readonly lowerTexts: readonly string[];
	readonly joinedLower: string;
	readonly codeUnits: number;
}

export function buildIndexedConversation(messages: readonly TextMessage[]): IndexedConversation {
	const lowerTexts = new Array<string>(messages.length);
	let codeUnits = 0;
	for (let i = 0; i < messages.length; i++) {
		lowerTexts[i] = messages[i].text.toLowerCase();
		codeUnits += messages[i].text.length;
	}
	return { messages, lowerTexts, joinedLower: lowerTexts.join("\0"), codeUnits };
}

function tokenizeQuery(needle: string): string[] {
	if (!/\s/.test(needle)) return [];
	const parts = [...new Set(needle.split(/\s+/).filter(Boolean))];
	return parts.length >= 2 && parts.length <= 6 ? parts.sort((a, b) => b.length - a.length) : [];
}

export function matchesQueryTokens(text: string, query: string): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	const lower = text.toLowerCase();
	if (lower.includes(needle)) return true;
	const tokens = tokenizeQuery(needle);
	return tokens.length > 0 && tokens.every((t) => lower.includes(t));
}

function countOccurrencesAfter(haystack: string, needle: string, firstPos: number, limit = 999): number {
	let count = 1;
	const step = Math.max(1, needle.length);
	for (let cur = firstPos + step; count < limit && cur <= haystack.length - needle.length;) {
		const idx = haystack.indexOf(needle, cur);
		if (idx < 0) break;
		count++;
		cur = idx + step;
	}
	return count;
}

function buildSnippet(text: string, matchStart: number): string {
	const start = Math.max(0, matchStart - 70);
	return (start ? "…" : "") + sliceWholeCharacters(text, start, start + 300) + (text.length > start + 300 ? "…" : "");
}

function matchWithLowerSource(messages: readonly TextMessage[], getLower: (i: number) => string, needle: string, tokens: readonly string[]) {
	const allMask = tokens.length > 0 ? (1 << tokens.length) - 1 : 0;
	let unseen = allMask;
	let anchor: { message: TextMessage; lower: string; pos: number; len: number } | null = null;
	let firstExact: { message: TextMessage; lower: string; pos: number } | null = null;
	let totalExactHits = 0;
	const primary = tokens[0] ?? "";

	const recordExact = (message: TextMessage, lower: string, pos: number) => {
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
			if ((unseen & 1) !== 0) { unseen &= ~1; anchor ??= { message, lower, pos: pPos, len: primary.length }; }
			const pos = lower.indexOf(needle, Math.max(0, pPos - (needle.length - primary.length)));
			if (pos >= 0) { recordExact(message, lower, pos); continue; }
		} else if (firstExact || unseen === 1) continue;
		if (!firstExact && (unseen & ~1) !== 0) {
			for (let i = 1; i < tokens.length; i++) {
				const bit = 1 << i;
				if ((unseen & bit) === 0) continue;
				const tPos = lower.indexOf(tokens[i]);
				if (tPos >= 0) { unseen &= ~bit; anchor ??= { message, lower, pos: tPos, len: tokens[i].length }; }
			}
		}
	}

	const exact = firstExact as { message: TextMessage; lower: string; pos: number } | null;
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

export function findIndexedContentMatch(indexed: IndexedConversation, query: string) {
	const needle = query.trim().toLowerCase();
	if (!needle || !indexed.messages.length) return null;
	const tokens = tokenizeQuery(needle);
	if (tokens.length > 0 ? !tokens.every((t) => indexed.joinedLower.includes(t)) : !indexed.joinedLower.includes(needle)) return null;
	return matchWithLowerSource(indexed.messages, (i) => indexed.lowerTexts[i], needle, tokens);
}

export function findContentMatch(messages: readonly TextMessage[], query: string) {
	const needle = query.trim().toLowerCase();
	if (!needle) return null;
	return matchWithLowerSource(messages, (i) => messages[i].text.toLowerCase(), needle, tokenizeQuery(needle));
}

export function previewConversation(messages: readonly TextMessage[], query: string, options?: { beforeSeq?: number; afterSeq?: number }) {
	const needle = query.trim().toLowerCase();
	const tokens = tokenizeQuery(needle);
	const lowerCache = new Map<number, string>();
	const lowerAt = (i: number) => {
		let v = lowerCache.get(i);
		if (v === undefined) { v = messages[i].text.toLowerCase(); lowerCache.set(i, v); }
		return v;
	};

	let firstMatch: { start: number; end: number } | null = null;
	let hit = -1;
	if (needle) {
		for (let i = 0; i < messages.length; i++) {
			const lower = lowerAt(i);
			const pos = lower.indexOf(needle);
			if (pos >= 0 && (firstMatch = mapFoldedPosition(messages[i].text, lower, pos, needle.length))) { hit = i; break; }
		}
		if (hit < 0 && tokens.length > 0) {
			let seenMask = 0;
			let best = { idx: -1, score: 0, token: tokens[0], pos: -1 };
			for (let i = 0; i < messages.length; i++) {
				const lower = lowerAt(i);
				let score = 0; let token = ""; let pos = -1;
				for (let t = 0; t < tokens.length; t++) {
					const p = lower.indexOf(tokens[t]);
					if (p >= 0) { seenMask |= 1 << t; score++; if (!token) { token = tokens[t]; pos = p; } }
				}
				if (score > best.score) best = { idx: i, score, token, pos };
			}
			if (seenMask === (1 << tokens.length) - 1 && best.idx >= 0) {
				hit = best.idx;
				firstMatch = mapFoldedPosition(messages[best.idx].text, lowerAt(best.idx), best.pos, best.token.length);
			}
		}
	}

	let start: number; let end: number;
	if (options?.beforeSeq !== undefined) {
		const b = messages.findIndex((r) => r.seq >= options.beforeSeq!);
		end = b >= 0 ? b : messages.length;
		start = Math.max(0, end - 8);
	} else if (options?.afterSeq !== undefined) {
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
			if (row.text.length <= 2000) return { ...row, truncated: false };
			const msgIdx = start + idx;
			let match = msgIdx === hit ? firstMatch : null;
			if (!match && needle) {
				const lower = lowerAt(msgIdx);
				const pos = lower.indexOf(needle);
				if (pos >= 0) match = mapFoldedPosition(row.text, lower, pos, needle.length);
				else for (const token of tokens) {
					const tp = lower.indexOf(token);
					if (tp >= 0) { match = mapFoldedPosition(row.text, lower, tp, token.length); break; }
				}
			}
			const offset = match && match.end > 2000 ? Math.max(0, match.start - 300) : 0;
			return { ...row, text: sliceWholeCharacters(row.text, offset, offset + 2000), truncated: true };
		}),
	};
}

export function findTextRange(text: string, query: string) {
	const needle = query?.trim().toLowerCase();
	if (!needle) return null;
	const lower = text.toLowerCase();
	return mapFoldedPosition(text, lower, lower.indexOf(needle), needle.length);
}

export function findAllTextRanges(text: string, query: string, options?: { allowTokenFallback?: boolean; maxMatches?: number }): { start: number; end: number }[] {
	const needle = query?.trim().toLowerCase();
	if (!needle || !text) return [];
	const maxMatches = options?.maxMatches ?? 200;
	const lower = text.toLowerCase();
	const exact = findAllFoldedRanges(text, lower, needle, maxMatches);
	if (exact.length > 0 || !options?.allowTokenFallback) return exact;
	const tokens = tokenizeQuery(needle);
	if (!tokens.length) return [];
	const collected = tokens.flatMap((t) => findAllFoldedRanges(text, lower, t, maxMatches)).sort((a, b) => a.start - b.start || b.end - a.end);
	const merged: { start: number; end: number }[] = [];
	for (const r of collected) {
		const prev = merged.at(-1);
		if (!prev || r.start >= prev.end) { merged.push({ ...r }); if (merged.length >= maxMatches) break; }
		else if (r.end > prev.end) prev.end = r.end;
	}
	return merged;
}

function mapFoldedPosition(text: string, lower: string, pos: number, len: number) {
	if (pos < 0) return null;
	if (text.length === lower.length) {
		const end = pos + len;
		return { start: splitsPair(text, pos) ? pos - 1 : pos, end: splitsPair(text, end) ? end + 1 : end };
	}
	let orig = 0; let folded = 0; let start: number | undefined;
	for (const ch of text) {
		const next = folded + ch.toLowerCase().length;
		if (start === undefined && next > pos) start = orig;
		orig += ch.length;
		if (next >= pos + len) return { start: start ?? orig, end: orig };
		folded = next;
	}
	return null;
}

function findAllFoldedRanges(text: string, lower: string, needle: string, maxMatches = 200): { start: number; end: number }[] {
	let pos = lower.indexOf(needle);
	if (pos < 0) return [];
	const step = Math.max(1, needle.length);
	const ranges: { start: number; end: number }[] = [];
	const pushMerged = (start: number, end: number) => {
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
	const spans: [number, number, number][] = [];
	let orig = 0; let fold = 0;
	for (const ch of text) { const next = orig + ch.length; fold += ch.toLowerCase().length; spans.push([orig, next, fold]); orig = next; }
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

function splitsPair(text: string, i: number) {
	const p = text.charCodeAt(i - 1); const c = text.charCodeAt(i);
	return p >= 0xd800 && p <= 0xdbff && c >= 0xdc00 && c <= 0xdfff;
}

function sliceWholeCharacters(text: string, start: number, end: number) {
	return text.slice(splitsPair(text, start) ? start + 1 : start, splitsPair(text, end) ? end - 1 : end);
}

const dayBoundaryCache = new Map<string, number>();
function dayBoundary(value: string, nextDay = false): number {
	const key = nextDay ? `${value}+` : value;
	const cached = dayBoundaryCache.get(key);
	if (cached !== undefined) return cached;
	let result = NaN;
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		const y = Number(value.slice(0, 4)); const m = Number(value.slice(5, 7)); const d = Number(value.slice(8, 10));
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

export function validUpdatedRange(from: string, to: string) {
	return (!from || Number.isFinite(dayBoundary(from))) && (!to || Number.isFinite(dayBoundary(to))) && (!from || !to || from <= to);
}

export function matchesUpdatedRange(value: string | number | undefined, from: string, to: string) {
	if (!from && !to) return true;
	const startMs = from ? dayBoundary(from) : -Infinity;
	const endMs = to ? dayBoundary(to, true) : Infinity;
	if ((from && !Number.isFinite(startMs)) || (to && !Number.isFinite(endMs)) || (from && to && from > to)) return false;
	const time = typeof value === "number" ? value : Date.parse(value ?? "");
	return Number.isFinite(time) && time >= startMs && time < endMs;
}

export function sanitizeExportFilename(title: string | undefined, sessionId: string): string {
	const raw = (title ?? "").trim().replace(/\.(?:md|markdown)$/i, "").replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
	const stem = sliceWholeCharacters(raw, 0, 64).replace(/-$/g, "") || "session";
	return `${stem}-${sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8) || "export"}.md`;
}

const escapeYaml = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;

export function formatConversationMarkdown(
	messages: readonly TextMessage[],
	meta: { sessionId: string; title?: string; cwd?: string; archived?: boolean; createdAt?: number | string; updatedAt?: number | string; userLabel?: string; assistantLabel?: string },
): string {
	const title = meta.title?.trim() || meta.sessionId;
	const iso = (val: number | string | undefined) => {
		if (val === undefined) return "";
		const ms = typeof val === "number" ? val : Date.parse(val);
		return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
	};
	const created = iso(meta.createdAt); const updated = iso(meta.updatedAt);
	const header = [
		"---", `title: ${escapeYaml(title)}`, `session_id: ${escapeYaml(meta.sessionId)}`,
		...(meta.cwd ? [`workspace: ${escapeYaml(meta.cwd)}`] : []),
		...(meta.archived !== undefined ? [`archived: ${meta.archived}`] : []),
		...(created ? [`created_at: ${escapeYaml(created)}`] : []),
		...(updated ? [`updated_at: ${escapeYaml(updated)}`] : []),
		`message_count: ${messages.length}`, "---", "", `# ${title}`, "",
	];
	const user = meta.userLabel || "User"; const assistant = meta.assistantLabel || "Assistant";
	return header.join("\n") + messages.map((m) => `## #${m.seq} · ${m.role === "user" ? user : assistant}\n\n${m.text.trimEnd()}\n`).join("\n---\n\n");
}

export async function searchArchiveBatches(
	ids: readonly string[],
	query: string,
	call: (input: SearchInput) => Promise<unknown>,
	{ signal, onProgress, batchSize = SEARCH_BATCH_LIMIT }: { signal?: AbortSignal; onProgress?: (progress: SearchProgress) => void; batchSize?: number } = {},
) {
	const items: SearchHit[] = []; const failures: Failure[] = [];
	const unique = [...new Set(ids)];
	const size = Math.max(1, Math.min(SEARCH_BATCH_LIMIT, batchSize));
	const check = () => { if (signal?.aborted) throw new Error("搜索已取消"); };
	for (let start = 0; start < unique.length; start += size) {
		check();
		const res = searchResultSchema.parse(await call({ sessionIds: unique.slice(start, start + size), query }));
		check();
		items.push(...res.items); failures.push(...res.failures);
		onProgress?.({ done: Math.min(start + size, unique.length), total: unique.length, items: [...items], failures: [...failures] });
	}
	check();
	return { items, failures };
}
