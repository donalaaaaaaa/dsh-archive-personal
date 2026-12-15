// Modified for DSH Personal Archive. See NOTICE.
import { errorMessage, errorCode } from "./contracts.js";
import type { Translate, SearchInput, SearchHit, Failure, SessionSummary, PreviewInput } from "./contracts.js";
import { DateRange, Disclosure } from "./plugin-ui.js";
import type { ArchivePreviewResult } from "./archive-discovery.js";
import type * as ReactTypes from "react";
import type { ComponentType, ReactNode } from "react";
import { searchArchiveBatches, findAllTextRanges, copySessionText } from "./archive-discovery.js";
export { discoveryZh, discoveryEn } from "./i18n.js";

export const discoveryCss = "";

interface SearchState { key?: string; status: string; items: SearchHit[]; failures: Failure[]; done?: number; total?: number; error?: string; }
interface PreviewTarget { session: SessionSummary; query: string; anchor?: { beforeSeq?: number; afterSeq?: number }; }
interface PreviewState { key?: PreviewTarget | null; status: string; paging?: "earlier" | "later" | null; value?: ArchivePreviewResult; error?: string; }
interface MarkdownProps { text: string; streaming: boolean; labels: { code: { copyLabel: string; copiedLabel: string }; footnotes: string }; }
type HostButton = ComponentType<Record<string, unknown>>;
type HostSegmented = (props: { id: string; label: string; value: string; options: readonly { value: string; label: string }[]; onChange(v: string): void }) => ReactNode;

export function createDiscoveryTools(React: typeof ReactTypes, host: { Button?: HostButton; SegmentedControl?: HostSegmented } = {}) {
	const h = React.createElement;

	function HighlightedText({ text, query = "", allowTokenFallback = false, precomputedRanges }: {
		text: string; query?: string; allowTokenFallback?: boolean; precomputedRanges?: readonly { start: number; end: number }[];
	}) {
		const ranges = precomputedRanges ?? findAllTextRanges(text, query, { allowTokenFallback });
		if (!ranges.length) return text;
		const parts: ReactNode[] = [];
		let cur = 0;
		for (let i = 0; i < ranges.length; i++) {
			const r = ranges[i];
			if (r.start > cur) parts.push(text.slice(cur, r.start));
			parts.push(h("mark", { key: i }, text.slice(r.start, r.end)));
			cur = r.end;
		}
		if (cur < text.length) parts.push(text.slice(cur));
		return h(React.Fragment, null, ...parts);
	}

	function useArchiveSearch(ids: readonly string[], query: string, enabled: boolean, call?: (input: SearchInput) => Promise<unknown>, summaries?: Readonly<Record<string, SessionSummary | undefined>>) {
		const needle = query.trim();
		const active = Boolean(enabled && needle && call);
		const candidates = React.useMemo(() => (active ? [...new Set(ids)] : []), [active, ids]);
		const key = React.useMemo(() => active ? JSON.stringify([needle, [...candidates].sort().map((id) => [id, summaries?.[id]?.updatedAt])]) : "", [active, candidates, needle, summaries]);
		const [revision, setRevision] = React.useState(0);
		const [state, setState] = React.useState<SearchState>({ key: "", status: "idle", items: [], failures: [] });

		React.useEffect(() => {
			if (!key || !call) return;
			const controller = new AbortController();
			const total = candidates.length;
			setState({ key, status: "loading", items: [], failures: [], done: 0, total });
			const timer = setTimeout(() => {
				searchArchiveBatches(candidates, needle, call, {
					signal: controller.signal,
					onProgress: (p) => { if (!controller.signal.aborted) setState({ key, status: "loading", ...p }); },
				}).then((res) => { if (!controller.signal.aborted) setState({ key, status: "ready", done: total, total, ...res }); })
					.catch((err) => { if (!controller.signal.aborted) setState((prev) => ({ ...prev, key, status: "error", error: errorMessage(err) })); });
			}, 120);
			return () => { controller.abort(); clearTimeout(timer); };
		}, [key, call, revision]);

		return {
			...(active ? (state.key === key ? state : { key, status: "loading", items: [], failures: [], done: 0, total: candidates.length }) : { status: "idle", items: [], failures: [] }),
			retry: () => setRevision((v) => v + 1),
		};
	}

	function useArchivePreview(call: ((input: PreviewInput) => Promise<ArchivePreviewResult>) | undefined, eligibleIds: readonly string[]) {
		const [target, setTarget] = React.useState<PreviewTarget | null>(null);
		const [state, setState] = React.useState<PreviewState>({ status: "idle", paging: null });
		const [revision, setRevision] = React.useState(0);
		const available = Boolean(target && eligibleIds.includes(target.session.id));

		React.useEffect(() => { if (target && !available) setTarget(null); }, [target, available]);
		React.useEffect(() => {
			if (!available || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
			const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); setTarget(null); } };
			window.addEventListener("keydown", onKey, true);
			return () => window.removeEventListener("keydown", onKey, true);
		}, [available]);

		React.useEffect(() => {
			if (!target || !available || !call) return;
			let active = true;
			const pagingKind: "earlier" | "later" | null = target.anchor?.beforeSeq !== undefined ? "earlier" : target.anchor?.afterSeq !== undefined ? "later" : null;
			const isSame = Boolean(target.anchor) && state.key?.session.id === target.session.id && state.value !== undefined;
			setState((prev) => isSame ? { key: target, status: "ready", paging: pagingKind, value: prev.value } : { key: target, status: "loading", paging: null });

			const payload: PreviewInput = { sessionId: target.session.id, query: target.query, ...(target.anchor?.beforeSeq !== undefined ? { beforeSeq: target.anchor.beforeSeq } : {}), ...(target.anchor?.afterSeq !== undefined ? { afterSeq: target.anchor.afterSeq } : {}) };
			Promise.resolve().then(() => call(payload)).then((incoming) => {
				if (!active) return;
				setState((prev) => {
					if (!isSame || !prev.value || prev.value.sessionId !== incoming.sessionId) return { key: target, status: "ready", paging: null, value: incoming };
					const seen = new Set<number>();
					const combined = pagingKind === "earlier" ? [...incoming.messages, ...prev.value.messages] : pagingKind === "later" ? [...prev.value.messages, ...incoming.messages] : incoming.messages;
					return {
						key: target, status: "ready", paging: null,
						value: {
							...incoming,
							messages: combined.filter((m) => (seen.has(m.seq) ? false : (seen.add(m.seq), true))),
							hasEarlier: pagingKind === "later" ? prev.value.hasEarlier : incoming.hasEarlier,
							hasLater: pagingKind === "earlier" ? prev.value.hasLater : incoming.hasLater,
							totalMessages: incoming.totalMessages ?? prev.value.totalMessages,
						},
					};
				});
			}).catch((err) => {
				if (!active) return;
				setState((prev) => ({ key: target, status: isSame ? "ready" : "error", paging: null,
					value: isSame ? prev.value : undefined, error: errorMessage(err) }));
			});
			return () => { active = false; };
		}, [target, available, call, revision]);

		const curMsgs = state.key === target ? state.value?.messages : undefined;
		const resolved = state.key === target ? state
			: target?.anchor && state.key?.session.id === target.session.id && state.value
				? { status: "ready", paging: (target.anchor.beforeSeq !== undefined ? "earlier" : "later") as "earlier" | "later", value: state.value }
				: { status: "loading", paging: null };
		return {
			target: available ? target : null, ...resolved,
			open: (session: SessionSummary, query = "") => setTarget({ session, query }),
			close: () => setTarget(null),
			retry: () => setRevision((v) => v + 1),
			loadEarlier: () => { if (target && curMsgs?.length) setTarget({ session: target.session, query: target.query, anchor: { beforeSeq: curMsgs[0].seq } }); },
			loadLater: () => { if (target && curMsgs?.length) setTarget({ session: target.session, query: target.query, anchor: { afterSeq: curMsgs[curMsgs.length - 1].seq } }); },
		};
	}

	function FailureDetails({ title, failures, separator }: { title: string; failures: Failure[]; separator: string }) {
		const [open, setOpen] = React.useState(false);
		return h(Disclosure, { title, open, onToggle: () => setOpen((v) => !v) }, h("ul", null, failures.map((r) => h("li", { key: r.sessionId }, r.sessionId, separator, r.message))));
	}

	const textButton = (label: string, props: { disabled?: boolean; onClick(): void; className?: string; title?: string }) =>
		h(host.Button ?? ((p: { disabled?: boolean; onClick?: () => void; className?: string; title?: string; children?: ReactNode }) => h("button", { type: "button", ...p })), { variant: "outline", size: "sm", ...props }, label);

	function DiscoveryFilters({ t, from, to, onFrom, onTo, invalid, onClear }: { t: Translate; from: string; to: string; onFrom(v: string): void; onTo(v: string): void; invalid: boolean; onClear(): void }) {
		return h("div", { className: "dsham_dateFilter" },
			h(DateRange, { React, from, to, invalid, label: t("discovery.date"), fromLabel: t("discovery.from"), toLabel: t("discovery.to"), onFrom, onTo, onClear, t }),
			invalid ? h("p", { className: "dsham_dateAlert", role: "alert" }, t("discovery.invalidDate")) : null,
		);
	}

	function SearchStatus({ state, t }: { state: SearchState & { retry(): void }; t: Translate }) {
		if (state.status === "idle") return null;
		const done = state.done ?? 0; const total = state.total ?? 0;
		const key = state.status === "loading" ? "discovery.searching" : state.status === "error" ? "discovery.searchError" : "discovery.searched";
		return h("div", { className: "dsham_discoveryStatus", role: "status", "aria-live": "polite" },
			h("div", { className: "dsham_discoveryStatusRow" },
				h("p", null, t(key, { done, total })),
				(state.status === "error" || (state.status === "ready" && state.failures.length > 0)) ? textButton(t("discovery.retry"), { onClick: state.retry }) : null,
			),
			state.status === "loading" && total > 0 ? h("progress", { className: "dsham_progressBar", value: done, max: Math.max(1, total), "aria-hidden": true }) : null,
			state.status === "error" ? h("p", { className: "dsham_discoveryErrorText" }, state.error) : null,
			state.failures.length > 0 ? h(FailureDetails, { title: t("discovery.failed", { n: state.failures.length }), failures: state.failures, separator: t("common.separator") }) : null,
		);
	}

	function PreviewContent({ preview, t, MarkdownText, onCopyMarkdown, onExportMarkdown, exportBusy = false }: {
		preview: PreviewState & { target?: PreviewTarget | null; retry(): void; loadEarlier?(): void; loadLater?(): void };
		t: Translate; MarkdownText?: ComponentType<MarkdownProps>; onCopyMarkdown?: () => void; onExportMarkdown?: () => void; exportBusy?: boolean;
	}) {
		const [mode, setMode] = React.useState<"raw" | "formatted" | null>(null);
		const [matchIndex, setMatchIndex] = React.useState(0);
		const [copyError, setCopyError] = React.useState("");
		const [copiedSeq, setCopiedSeq] = React.useState<number | null>(null);
		const scroller = React.useRef<HTMLDivElement>(null);
		const copyTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
		const query = preview.target?.query?.trim() ?? "";

		React.useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
		const { rangesBySeq, totalMatches } = React.useMemo(() => {
			const map = new Map<number, { start: number; end: number }[]>();
			if (!query || !preview.value?.messages.length) return { rangesBySeq: map, totalMatches: 0 };
			let total = 0;
			for (const m of preview.value.messages) { const r = findAllTextRanges(m.text, query, { allowTokenFallback: true }); map.set(m.seq, r); total += r.length; }
			return { rangesBySeq: map, totalMatches: total };
		}, [preview.value, query]);

		const raw = mode === "raw" || (mode === null && totalMatches > 0);
		const pinned = React.useRef<{ element: HTMLElement; top: number; active: HTMLElement | null } | null>(null);
		const activeHit = React.useRef<HTMLElement | null>(null);
		// Capture a real message rather than scrollHeight: the earlier-page button can disappear.
		const loadPage = (kind: "earlier" | "later", load: () => void) => {
			const box = scroller.current;
			const element = box?.querySelector<HTMLElement>("article");
			if (box && element && kind === "earlier") {
				pinned.current = { element, top: element.getBoundingClientRect().top, active: activeHit.current };
			}
			load();
		};
		const useBeforePaint = typeof document === "undefined" ? React.useEffect : React.useLayoutEffect ?? React.useEffect;
		useBeforePaint(() => {
			const box = scroller.current;
			if (!box || preview.paging) return;
			const pin = pinned.current;
			pinned.current = null;
			if (pin && box.contains(pin.element)) box.scrollTop += pin.element.getBoundingClientRect().top - pin.top;
			if (!raw || !totalMatches) return;
			const marks = box.querySelectorAll<HTMLElement>("mark");
			const retained = pin?.active ? Array.from(marks).indexOf(pin.active) : -1;
			const index = retained >= 0 ? retained : matchIndex % totalMatches;
			if (index !== matchIndex) setMatchIndex(index);
			const hit = marks[index];
			if (!hit || hit === activeHit.current) return;
			activeHit.current?.removeAttribute("data-active-match");
			activeHit.current = hit;
			hit.setAttribute("data-active-match", "true");
			if (pin) return;
			const toolbar = box.querySelector<HTMLElement>(".dsham_previewToolbar");
			const inset = toolbar?.offsetHeight ?? 0;
			const offset = hit.getBoundingClientRect().top - box.getBoundingClientRect().top;
			if (offset < inset + 12 || offset > box.clientHeight - 32) {
				box.scrollTop += offset - inset - (box.clientHeight - inset) * .35;
			}
		}, [raw, preview.paging, preview.value, matchIndex, totalMatches]);

		if (preview.status === "loading") return h("p", { className: "dsham_previewStateText", role: "status" }, t("discovery.loading"));
		if (preview.status === "error") return h("div", { className: "dsham_previewErrorBox" }, h("p", { role: "alert" }, preview.error), textButton(t("discovery.retry"), { onClick: preview.retry }));
		const value = preview.value;
		if (!value) return null;

		const countText = typeof value.totalMessages === "number" && value.totalMessages > value.messages.length
			? t("discovery.messageWindow", { shown: value.messages.length, total: value.totalMessages })
			: t("discovery.messageCount", { n: value.messages.length });
		const stepMatch = (d: number) => { if (totalMatches > 0) setMatchIndex((c) => (((c + d) % totalMatches) + totalMatches) % totalMatches); };
		const copyTurn = async (seq: number, text: string) => {
			try {
				setCopyError("");
				await copySessionText(text); setCopiedSeq(seq);
				if (copyTimer.current) clearTimeout(copyTimer.current);
				copyTimer.current = setTimeout(() => setCopiedSeq((c) => (c === seq ? null : c)), 1600);
			} catch (err) {
				const code = errorCode(err);
				setCopyError(typeof code === "string" && code.startsWith("copy.") ? t(code) : errorMessage(err));
			}
		};
		const pager = (kind: "earlier" | "later", onLoad?: () => void) => typeof onLoad === "function"
			? h("div", { className: "dsham_previewPager" }, textButton(t(preview.paging === kind ? "discovery.loading" : (kind === "earlier" ? "discovery.loadEarlier" : "discovery.loadLater")), { disabled: Boolean(preview.paging), onClick: () => loadPage(kind, onLoad) }), h("span", { className: "dsham_previewHint" }, t(`discovery.${kind}`)))
			: h("p", { className: "dsham_previewHint" }, t(`discovery.${kind}`));

		return h("div", { className: "dsham_previewMessages", ref: scroller },
			h("div", { className: "dsham_previewToolbar" },
				h("div", { className: "dsham_previewToolbarMeta" },
					h("span", { className: "dsham_previewBadge", title: t("discovery.previewHint") }, t("discovery.readOnly")),
					h("span", { className: "dsham_previewCountText" }, countText),
					raw && totalMatches > 0 ? h("span", { className: "dsham_matchStepper", role: "group", "aria-label": t("discovery.matchNav", { current: (matchIndex % totalMatches) + 1, total: totalMatches }) },
						h("span", { className: "dsham_matchCount" }, t("discovery.matchNav", { current: (matchIndex % totalMatches) + 1, total: totalMatches })),
						totalMatches > 1 ? h("button", { type: "button", className: "dsham_matchStepBtn", title: t("discovery.prevMatch"), "aria-label": t("discovery.prevMatch"), onClick: () => stepMatch(-1) }, "↑") : null,
						totalMatches > 1 ? h("button", { type: "button", className: "dsham_matchStepBtn", title: t("discovery.nextMatch"), "aria-label": t("discovery.nextMatch"), onClick: () => stepMatch(1) }, "↓") : null,
					) : null,
				),
				h("div", { className: "dsham_previewToolbarActions" },
					onCopyMarkdown ? textButton(t("discovery.copyMarkdown"), { disabled: exportBusy || !value.messages.length, onClick: onCopyMarkdown }) : null,
					onExportMarkdown ? textButton(t("discovery.exportMarkdown"), { disabled: exportBusy || !value.messages.length, onClick: onExportMarkdown }) : null,
					MarkdownText ? h(host.SegmentedControl ?? "div", { id: "dsham-preview-mode", label: t("discovery.displayMode"), value: raw ? "raw" : "formatted", options: [{ value: "formatted", label: t("discovery.formatted") }, { value: "raw", label: t("discovery.raw") }], onChange: (m: string) => setMode(m === "raw" ? "raw" : "formatted") }) : null,
				),
			),
			preview.error ? h("div", { className: "dsham_previewErrorBox", role: "alert" }, preview.error, textButton(t("discovery.retry"), { onClick: preview.retry })) : null,
			copyError ? h("div", { className: "dsham_settingsError", role: "alert" }, copyError) : null,
			value.hasEarlier ? pager("earlier", preview.loadEarlier) : null,
			!value.messages.length ? h("p", { className: "dsham_previewStateText" }, t("discovery.empty")) : null,
			value.messages.map((row) => h("article", { key: row.seq, className: "dsham_previewMessage", "data-role": row.role },
				h("div", { className: "dsham_previewRole", "data-role": row.role },
					h("span", { className: "dsham_previewAvatar", "aria-hidden": true }, t(row.role === "user" ? "discovery.you" : "discovery.ai")),
					h("strong", null, t(`discovery.${row.role}`)),
					h("span", { className: "dsham_previewSeq" }, `#${row.seq}`),
					h("button", { type: "button", className: "dsham_msgCopyBtn", "data-copied": copiedSeq === row.seq, title: t(copiedSeq === row.seq ? "details.copied" : "discovery.copyMessage"), "aria-label": t(copiedSeq === row.seq ? "details.copied" : "discovery.copyMessage"), onClick: () => { void copyTurn(row.seq, row.text); } }, copiedSeq === row.seq ? `✓ ${t("details.copied")}` : t("discovery.copyMessage")),
				),
				raw || !MarkdownText
					? h("pre", { className: "dsham_previewRaw" }, h(HighlightedText, { text: row.text, precomputedRanges: rangesBySeq.get(row.seq) ?? [] }))
					: h(MarkdownText, { text: row.text, streaming: false, labels: { code: { copyLabel: t("discovery.copyCode"), copiedLabel: t("details.copied") }, footnotes: t("discovery.footnotes") } }),
				row.truncated ? h("small", null, t("discovery.truncated")) : null,
			)),
			value.hasLater ? pager("later", preview.loadLater) : null,
		);
	}

	return { HighlightedText, useArchiveSearch, useArchivePreview, DiscoveryFilters, SearchStatus, PreviewContent };
}
