/** 零依赖安全 DOM Markdown 与高亮渲染器（无 innerHTML 注入，杜绝 XSS）。 */
import { findAllTextRanges } from "../shared/discovery.js";
import type { Translate } from "../shared/contracts.js";

export type MarkdownBlock =
	| { kind: "code"; lang: string; code: string }
	| { kind: "heading"; level: number; text: string }
	| { kind: "quote"; lines: string[] }
	| { kind: "list"; ordered: boolean; items: string[] }
	| { kind: "paragraph"; text: string };

export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
	const lines = source.replace(/\r\n/g, "\n").split("\n");
	const blocks: MarkdownBlock[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		if (!line.trim()) { i++; continue; }

		const fence = /^```([\w.+-]*)\s*$/.exec(line.trim());
		if (fence) {
			const lang = fence[1] || "";
			const buf: string[] = [];
			i++;
			while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
			if (i < lines.length) i++;
			blocks.push({ kind: "code", lang, code: buf.join("\n") });
			continue;
		}

		const heading = /^(#{1,4})\s+(.+)$/.exec(line);
		if (heading) {
			blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].trim() });
			i++;
			continue;
		}

		if (/^>\s?/.test(line)) {
			const q: string[] = [];
			while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, "")); i++; }
			blocks.push({ kind: "quote", lines: q });
			continue;
		}

		if (/^\s*[-*+]\s+/.test(line)) {
			const items: string[] = [];
			while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*+]\s+/, "")); i++; }
			blocks.push({ kind: "list", ordered: false, items });
			continue;
		}

		if (/^\s*\d+\.\s+/.test(line)) {
			const items: string[] = [];
			while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, "")); i++; }
			blocks.push({ kind: "list", ordered: true, items });
			continue;
		}

		const para: string[] = [line];
		i++;
		while (
			i < lines.length &&
			lines[i].trim() &&
			!/^(?:```|#{1,4}\s+|>\s?|\s*[-*+]\s+|\s*\d+\.\s+)/.test(lines[i])
		) {
			para.push(lines[i]);
			i++;
		}
		blocks.push({ kind: "paragraph", text: para.join("\n") });
	}
	return blocks;
}

export function appendHighlightedText(parent: Node, text: string, query: string, marksOut?: HTMLElement[]) {
	const ranges = query.trim() ? findAllTextRanges(text, query, { allowTokenFallback: true, maxMatches: 200 }) : [];
	if (!ranges.length) {
		parent.appendChild(document.createTextNode(text));
		return;
	}
	let cursor = 0;
	for (const r of ranges) {
		if (r.start > cursor) parent.appendChild(document.createTextNode(text.slice(cursor, r.start)));
		const mark = document.createElement("mark");
		mark.className = "dsham_mark";
		mark.textContent = text.slice(r.start, r.end);
		parent.appendChild(mark);
		marksOut?.push(mark);
		cursor = r.end;
	}
	if (cursor < text.length) parent.appendChild(document.createTextNode(text.slice(cursor)));
}

function appendInlineMarkdown(parent: Node, text: string, query: string, marksOut?: HTMLElement[]) {
	const tokenRe = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
	let cursor = 0;
	for (const match of text.matchAll(tokenRe)) {
		const idx = match.index ?? 0;
		if (idx > cursor) appendHighlightedText(parent, text.slice(cursor, idx), query, marksOut);
		if (match[1] !== undefined) {
			const code = document.createElement("code");
			appendHighlightedText(code, match[1], query, marksOut);
			parent.appendChild(code);
		} else if (match[2] !== undefined) {
			const strong = document.createElement("strong");
			appendHighlightedText(strong, match[2], query, marksOut);
			parent.appendChild(strong);
		} else if (match[3] !== undefined && match[4] !== undefined) {
			const a = document.createElement("a");
			a.href = match[4];
			a.target = "_blank";
			a.rel = "noopener noreferrer";
			appendHighlightedText(a, match[3], query, marksOut);
			parent.appendChild(a);
		}
		cursor = idx + match[0].length;
	}
	if (cursor < text.length) appendHighlightedText(parent, text.slice(cursor), query, marksOut);
}

export function renderMessageContent(
	container: HTMLElement,
	text: string,
	options: { query: string; mode: "formatted" | "raw"; t: Translate; onCopyCode?(code: string): void; marksOut?: HTMLElement[] },
) {
	container.replaceChildren();
	if (options.mode === "raw") {
		const pre = document.createElement("pre");
		pre.className = "dsham_turn_raw";
		appendHighlightedText(pre, text, options.query, options.marksOut);
		container.appendChild(pre);
		return;
	}

	const wrap = document.createElement("div");
	wrap.className = "dsham_md";
	for (const block of parseMarkdownBlocks(text)) {
		if (block.kind === "code") {
			const box = document.createElement("div");
			box.className = "dsham_codeBlock";
			const head = document.createElement("div");
			head.className = "dsham_codeHead";
			const lang = document.createElement("span");
			lang.textContent = block.lang || "code";
			const copyBtn = document.createElement("button");
			copyBtn.type = "button";
			copyBtn.className = "dsham_btn is-sm is-ghost";
			copyBtn.textContent = options.t("discovery.copyCode");
			copyBtn.addEventListener("click", () => {
				options.onCopyCode?.(block.code);
				copyBtn.textContent = options.t("details.copied");
				setTimeout(() => { copyBtn.textContent = options.t("discovery.copyCode"); }, 1200);
			});
			head.append(lang, copyBtn);
			const pre = document.createElement("pre");
			pre.className = "dsham_codePre";
			appendHighlightedText(pre, block.code, options.query, options.marksOut);
			box.append(head, pre);
			wrap.appendChild(box);
		} else if (block.kind === "heading") {
			const h = document.createElement(`h${Math.min(4, Math.max(1, block.level))}`);
			appendInlineMarkdown(h, block.text, options.query, options.marksOut);
			wrap.appendChild(h);
		} else if (block.kind === "quote") {
			const bq = document.createElement("blockquote");
			appendInlineMarkdown(bq, block.lines.join("\n"), options.query, options.marksOut);
			wrap.appendChild(bq);
		} else if (block.kind === "list") {
			const list = document.createElement(block.ordered ? "ol" : "ul");
			for (const item of block.items) {
				const li = document.createElement("li");
				appendInlineMarkdown(li, item, options.query, options.marksOut);
				list.appendChild(li);
			}
			wrap.appendChild(list);
		} else {
			const p = document.createElement("p");
			const lines = block.text.split("\n");
			lines.forEach((ln, idx) => {
				if (idx > 0) p.appendChild(document.createElement("br"));
				appendInlineMarkdown(p, ln, options.query, options.marksOut);
			});
			wrap.appendChild(p);
		}
	}
	container.appendChild(wrap);
}
