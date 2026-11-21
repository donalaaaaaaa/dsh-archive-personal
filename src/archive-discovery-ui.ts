// Modified for DSH Personal Archive 0.4.0. See NOTICE.
import { errorMessage, errorCode } from "./contracts.js";
import type { Translate, SearchInput, SearchHit, Failure, SessionSummary, PreviewInput } from "./contracts.js";
import { DateRange, Disclosure } from "./plugin-ui.js";
import type { ArchivePreviewResult } from "./archive-discovery.js";
import type * as ReactTypes from "react";
import type { ComponentType, ReactNode } from "react";
import { searchArchiveBatches, findTextRange, findAllTextRanges, copySessionText } from "./archive-discovery.js";

interface SearchState {
  key?: string;
  status: string;
  items: SearchHit[];
  failures: Failure[];
  done?: number;
  total?: number;
  error?: string;
}
interface PreviewAnchor {
  beforeSeq?: number;
  afterSeq?: number;
}
interface PreviewTarget {
  session: SessionSummary;
  query: string;
  anchor?: PreviewAnchor;
}
interface PreviewState {
  key?: PreviewTarget | null;
  status: string;
  paging?: "earlier" | "later" | null;
  value?: ArchivePreviewResult;
  error?: string;
}
interface MarkdownProps {
  text: string;
  streaming: boolean;
  labels: { code: { copyLabel: string; copiedLabel: string }; footnotes: string };
}

type HostButton = ComponentType<Record<string, unknown>>;
type HostSegmented = (props: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange(value: string): void;
}) => ReactNode;
type ReactNamespace = typeof ReactTypes;

/** 搜索异步状态和预览展示独立于页面业务操作，防止旧请求覆盖新筛选。 */
export function createDiscoveryTools(React: ReactNamespace, host: { Button?: HostButton; SegmentedControl?: HostSegmented } = {}) {
  const h = React.createElement;

  function HighlightedText({
    text,
    query = "",
    allowTokenFallback = false,
  }: {
    text: string;
    query?: string;
    allowTokenFallback?: boolean;
  }) {
    const ranges = findAllTextRanges(text, query, { allowTokenFallback });
    if (ranges.length === 0) return text;
    if (ranges.length === 1) {
      const match = ranges[0];
      return h(
        React.Fragment,
        null,
        text.slice(0, match.start),
        h("mark", null, text.slice(match.start, match.end)),
        text.slice(match.end)
      );
    }
    const parts: ReactNode[] = [];
    let cursor = 0;
    for (let i = 0; i < ranges.length; i++) {
      const range = ranges[i];
      if (range.start > cursor) parts.push(text.slice(cursor, range.start));
      parts.push(h("mark", { key: i }, text.slice(range.start, range.end)));
      cursor = range.end;
    }
    if (cursor < text.length) parts.push(text.slice(cursor));
    return h(React.Fragment, null, ...parts);
  }

  function useArchiveSearch(
    ids: readonly string[],
    query: string,
    enabled: boolean,
    call?: (input: SearchInput) => Promise<unknown>,
    summaries?: Readonly<Record<string, SessionSummary | undefined>>
  ) {
    const needle = query.trim();
    const active = Boolean(enabled && needle && call);
    const candidates = React.useMemo(() => (active ? [...new Set(ids)] : []), [active, ids]);
    // 展示顺序与读取顺序可不同。摘要更新时间变化时仍须重读正文。
    const key = React.useMemo(() => {
      if (!active) return "";
      const versions = [...candidates].sort().map((id) => [id, summaries?.[id]?.updatedAt]);
      return JSON.stringify([needle, versions]);
    }, [active, candidates, needle, summaries]);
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
          onProgress: (progress) => {
            if (!controller.signal.aborted) setState({ key, status: "loading", ...progress });
          },
        })
          .then((result) => {
            if (!controller.signal.aborted) setState({ key, status: "ready", done: total, total, ...result });
          })
          .catch((error) => {
            if (!controller.signal.aborted) setState((previous) => ({ ...previous, key, status: "error", error: errorMessage(error) }));
          });
      }, 300);
      return () => {
        controller.abort();
        clearTimeout(timer);
      };
    }, [key, call, revision]);
    return {
      ...(active
        ? state.key === key
          ? state
          : { key, status: "loading", items: [], failures: [], done: 0, total: candidates.length }
        : { status: "idle", items: [], failures: [] }),
      retry: () => setRevision((value) => value + 1),
    };
  }

  function useArchivePreview(
    call: ((input: PreviewInput) => Promise<ArchivePreviewResult>) | undefined,
    eligibleIds: readonly string[]
  ) {
    const [target, setTarget] = React.useState<PreviewTarget | null>(null);
    const [state, setState] = React.useState<PreviewState>({ status: "idle", paging: null });
    const [revision, setRevision] = React.useState(0);
    // 每次打开或翻页拥有独立身份，避免同一会话再次打开时闪现旧预览；同会话翻页保留上页内容平滑过渡。
    const key = target;
    const available = target && eligibleIds.includes(target.session.id);
    React.useEffect(() => {
      if (target && !available) setTarget(null);
    }, [target, available]);
    React.useEffect(() => {
      if (!available || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
      // 预览位于设置壳之上，先截获 Escape，防止两层弹窗一起关闭。
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        setTarget(null);
      };
      window.addEventListener("keydown", onKeyDown, true);
      return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [available]);
    React.useEffect(() => {
      if (!target || !available || !call) return;
      let active = true;
      const isSameSessionPaging =
        Boolean(target.anchor) &&
        state.key?.session.id === target.session.id &&
        state.value !== undefined;
      const pagingKind: "earlier" | "later" | null = target.anchor?.beforeSeq !== undefined
        ? "earlier"
        : target.anchor?.afterSeq !== undefined
          ? "later"
          : null;
      if (isSameSessionPaging) {
        setState((prev) => ({ key, status: "ready", paging: pagingKind, value: prev.value }));
      } else {
        setState({ key, status: "loading", paging: null });
      }
      const payload: PreviewInput = { sessionId: target.session.id, query: target.query };
      if (target.anchor?.beforeSeq !== undefined) payload.beforeSeq = target.anchor.beforeSeq;
      if (target.anchor?.afterSeq !== undefined) payload.afterSeq = target.anchor.afterSeq;
      Promise.resolve()
        .then(() => call(payload))
        .then((incoming) => {
          if (!active) return;
          setState((prev) => {
            if (isSameSessionPaging && prev.value && prev.value.sessionId === incoming.sessionId) {
              const seen = new Set<number>();
              const combined =
                pagingKind === "earlier"
                  ? [...incoming.messages, ...prev.value.messages]
                  : pagingKind === "later"
                    ? [...prev.value.messages, ...incoming.messages]
                    : incoming.messages;
              const deduped = combined.filter((msg) => {
                if (seen.has(msg.seq)) return false;
                seen.add(msg.seq);
                return true;
              });
              const mergedValue: ArchivePreviewResult = {
                ...incoming,
                messages: deduped,
                hasEarlier: pagingKind === "later" ? prev.value.hasEarlier : incoming.hasEarlier,
                hasLater: pagingKind === "earlier" ? prev.value.hasLater : incoming.hasLater,
                totalMessages: incoming.totalMessages ?? prev.value.totalMessages,
              };
              return { key, status: "ready", paging: null, value: mergedValue };
            }
            return { key, status: "ready", paging: null, value: incoming };
          });
        })
        .catch((error) => {
          if (active) setState({ key, status: "error", paging: null, error: errorMessage(error) });
        });
      return () => {
        active = false;
      };
    }, [key, available, call, revision]);

    const currentMessages = state.key === key ? state.value?.messages : undefined;
    const loadEarlier = () => {
      if (!target || !currentMessages?.length) return;
      setTarget({ session: target.session, query: target.query, anchor: { beforeSeq: currentMessages[0].seq } });
    };
    const loadLater = () => {
      if (!target || !currentMessages?.length) return;
      const last = currentMessages[currentMessages.length - 1];
      setTarget({ session: target.session, query: target.query, anchor: { afterSeq: last.seq } });
    };

    const resolvedState =
      state.key === key
        ? state
        : target?.anchor && state.key?.session.id === target.session.id && state.value
          ? {
              status: "ready",
              paging: (target.anchor.beforeSeq !== undefined ? "earlier" : "later") as "earlier" | "later",
              value: state.value,
            }
          : { status: "loading", paging: null };

    return {
      target: available ? target : null,
      ...resolvedState,
      open: (session: SessionSummary, query = "") => setTarget({ session, query }),
      close: () => setTarget(null),
      retry: () => setRevision((value) => value + 1),
      loadEarlier,
      loadLater,
    };
  }

  function FailureDetails({ title, failures, separator }: { title: string; failures: Failure[]; separator: string }) {
    const [open, setOpen] = React.useState(false);
    const list = h(
      "ul",
      null,
      failures.map((row) => h("li", { key: row.sessionId }, row.sessionId, separator, row.message))
    );
    return h(Disclosure, { title, open, onToggle: () => setOpen((value) => !value) }, list);
  }

  function textButton(label: string, props: { disabled?: boolean; onClick(): void; className?: string; title?: string }) {
    const Button =
      host.Button ??
      ((buttonProps: { disabled?: boolean; onClick?: () => void; className?: string; title?: string; children?: ReactNode }) =>
        h(
          "button",
          { type: "button", className: buttonProps.className, title: buttonProps.title, disabled: buttonProps.disabled, onClick: buttonProps.onClick },
          buttonProps.children
        ));
    return h(Button, { variant: "outline", size: "sm", ...props }, label);
  }

  function DiscoveryFilters({
    t,
    from,
    to,
    onFrom,
    onTo,
    invalid,
    onClear,
  }: {
    t: Translate;
    from: string;
    to: string;
    onFrom(value: string): void;
    onTo(value: string): void;
    invalid: boolean;
    onClear(): void;
  }) {
    return h(
      "div",
      { className: "dsham_dateFilter" },
      h(DateRange, {
        React,
        from,
        to,
        invalid,
        label: t("discovery.date"),
        fromLabel: t("discovery.from"),
        toLabel: t("discovery.to"),
        onFrom,
        onTo,
        onClear,
        t,
      }),
      invalid ? h("p", { className: "dsham_dateAlert", role: "alert" }, t("discovery.invalidDate")) : null
    );
  }

  function SearchStatus({ state, t }: { state: SearchState & { retry(): void }; t: Translate }) {
    if (state.status === "idle") return null;
    const done = state.done ?? 0;
    const total = state.total ?? 0;
    return h(
      "div",
      { className: "dsham_discoveryStatus", role: "status", "aria-live": "polite" },
      h(
        "div",
        { className: "dsham_discoveryStatusRow" },
        h(
          "p",
          null,
          t(
            state.status === "loading"
              ? "discovery.searching"
              : state.status === "error"
                ? "discovery.searchError"
                : "discovery.searched",
            { done, total }
          )
        ),
        (state.status === "error" || (state.status === "ready" && state.failures.length > 0)) &&
          textButton(t("discovery.retry"), { onClick: state.retry })
      ),
      state.status === "loading" &&
        total > 0 &&
        h("progress", { className: "dsham_progressBar", value: done, max: Math.max(1, total), "aria-hidden": true }),
      state.status === "error" && h("p", { className: "dsham_discoveryErrorText" }, state.error),
      state.failures.length > 0 &&
        h(FailureDetails, {
          title: t("discovery.failed", { n: state.failures.length }),
          failures: state.failures,
          separator: t("common.separator"),
        })
    );
  }

  function PreviewContent({
    preview,
    t,
    MarkdownText,
    onCopyMarkdown,
    onExportMarkdown,
    exportBusy = false,
  }: {
    preview: PreviewState & {
      target?: PreviewTarget | null;
      retry(): void;
      loadEarlier?(): void;
      loadLater?(): void;
    };
    t: Translate;
    MarkdownText?: ComponentType<MarkdownProps>;
    onCopyMarkdown?: () => void;
    onExportMarkdown?: () => void;
    exportBusy?: boolean;
  }) {
    const [mode, setMode] = React.useState<"raw" | "formatted" | null>(null);
    const [matchIndex, setMatchIndex] = React.useState(0);
    const [copiedSeq, setCopiedSeq] = React.useState<number | null>(null);
    const scroller = React.useRef<HTMLDivElement>(null);
    const query = preview.target?.query?.trim() ?? "";

    const totalMatches = React.useMemo(() => {
      if (!query || !preview.value?.messages.length) return 0;
      return preview.value.messages.reduce(
        (sum, message) => sum + findAllTextRanges(message.text, query, { allowTokenFallback: true }).length,
        0
      );
    }, [preview.value, query]);

    const hasMatch = React.useMemo(
      () => Boolean(query && (preview.value?.messages.some((message) => findTextRange(message.text, query)) || totalMatches > 0)),
      [preview.value, query, totalMatches]
    );
    const raw = mode === "raw" || (mode === null && hasMatch);

    React.useEffect(() => {
      setMatchIndex(0);
    }, [query, preview.value]);

    React.useEffect(() => {
      const container = scroller.current;
      if (!container || !raw || totalMatches <= 0) return;
      const marks = typeof container.querySelectorAll === "function" ? Array.from(container.querySelectorAll("mark")) : [];
      if (marks.length === 0) {
        const single = container.querySelector?.("mark");
        if (!single) return;
        const top = container.getBoundingClientRect().top;
        const offset = single.getBoundingClientRect().top - top;
        if (offset < 0 || offset > container.clientHeight * 0.7) {
          container.scrollTop += offset - container.clientHeight * 0.35;
        }
        return;
      }
      const clampedIdx = ((matchIndex % marks.length) + marks.length) % marks.length;
      for (let i = 0; i < marks.length; i++) {
        const markEl = marks[i] as HTMLElement;
        if (i === clampedIdx) markEl.setAttribute("data-active-match", "true");
        else markEl.removeAttribute("data-active-match");
      }
      const activeHit = marks[clampedIdx];
      if (activeHit && typeof activeHit.getBoundingClientRect === "function") {
        const top = container.getBoundingClientRect().top;
        const offset = activeHit.getBoundingClientRect().top - top;
        if (offset < 24 || offset > container.clientHeight * 0.75) {
          container.scrollTop += offset - container.clientHeight * 0.35;
        }
      }
    }, [raw, query, preview.value, matchIndex, totalMatches]);

    if (preview.status === "loading") return h("p", { className: "dsham_previewStateText", role: "status" }, t("discovery.loading"));
    if (preview.status === "error") {
      return h(
        "div",
        { className: "dsham_previewErrorBox" },
        h("p", { role: "alert" }, preview.error),
        textButton(t("discovery.retry"), { onClick: preview.retry })
      );
    }
    const value = preview.value;
    if (!value) return null;

    const countText =
      typeof value.totalMessages === "number" && value.totalMessages > value.messages.length
        ? t("discovery.messageWindow", { shown: value.messages.length, total: value.totalMessages })
        : t("discovery.messageCount", { n: value.messages.length });

    const stepMatch = (delta: number) => {
      if (totalMatches <= 0) return;
      setMatchIndex((current) => (((current + delta) % totalMatches) + totalMatches) % totalMatches);
    };

    const copySingleMessage = async (seq: number, text: string) => {
      try {
        await copySessionText(text);
        setCopiedSeq(seq);
        setTimeout(() => {
          setCopiedSeq((current) => (current === seq ? null : current));
        }, 1600);
      } catch (err) {
        void errorCode(err);
      }
    };

    return h(
      "div",
      { className: "dsham_previewMessages", ref: scroller },
      h(
        "div",
        { className: "dsham_previewToolbar" },
        h(
          "div",
          { className: "dsham_previewToolbarMeta" },
          h("span", { className: "dsham_previewBadge", title: t("discovery.previewHint") }, t("discovery.readOnly")),
          h("span", { className: "dsham_previewCountText" }, countText),
          raw &&
            totalMatches > 0 &&
            h(
              "span",
              { className: "dsham_matchStepper", role: "group", "aria-label": t("discovery.matchNav", { current: (matchIndex % totalMatches) + 1, total: totalMatches }) },
              h(
                "span",
                { className: "dsham_matchCount" },
                t("discovery.matchNav", { current: (matchIndex % totalMatches) + 1, total: totalMatches })
              ),
              totalMatches > 1 &&
                h(
                  "button",
                  {
                    type: "button",
                    className: "dsham_matchStepBtn",
                    title: t("discovery.prevMatch"),
                    "aria-label": t("discovery.prevMatch"),
                    onClick: () => stepMatch(-1),
                  },
                  "↑"
                ),
              totalMatches > 1 &&
                h(
                  "button",
                  {
                    type: "button",
                    className: "dsham_matchStepBtn",
                    title: t("discovery.nextMatch"),
                    "aria-label": t("discovery.nextMatch"),
                    onClick: () => stepMatch(1),
                  },
                  "↓"
                )
            )
        ),
        h(
          "div",
          { className: "dsham_previewToolbarActions" },
          onCopyMarkdown &&
            textButton(t("discovery.copyMarkdown"), {
              disabled: exportBusy || !value.messages.length,
              onClick: onCopyMarkdown,
            }),
          onExportMarkdown &&
            textButton(t("discovery.exportMarkdown"), {
              disabled: exportBusy || !value.messages.length,
              onClick: onExportMarkdown,
            }),
          MarkdownText &&
            h(host.SegmentedControl ?? "div", {
              id: "dsham-preview-mode",
              label: t("discovery.displayMode"),
              value: raw ? "raw" : "formatted",
              options: [
                { value: "formatted", label: t("discovery.formatted") },
                { value: "raw", label: t("discovery.raw") },
              ],
              onChange: (nextMode: string) => setMode(nextMode === "raw" ? "raw" : "formatted"),
            })
        )
      ),
      value.hasEarlier &&
        (typeof preview.loadEarlier === "function"
          ? h(
              "div",
              { className: "dsham_previewPager" },
              textButton(t(preview.paging === "earlier" ? "discovery.loading" : "discovery.loadEarlier"), {
                disabled: Boolean(preview.paging),
                onClick: preview.loadEarlier,
              }),
              h("span", { className: "dsham_previewHint" }, t("discovery.earlier"))
            )
          : h("p", { className: "dsham_previewHint" }, t("discovery.earlier"))),
      !value.messages.length && h("p", { className: "dsham_previewStateText" }, t("discovery.empty")),
      value.messages.map((row) =>
        h(
          "article",
          { key: row.seq, className: "dsham_previewMessage", "data-role": row.role },
          h(
            "div",
            { className: "dsham_previewRole", "data-role": row.role },
            h("span", { className: "dsham_previewAvatar", "aria-hidden": true }, t(row.role === "user" ? "discovery.you" : "discovery.ai")),
            h("strong", null, t("discovery." + row.role)),
            h("span", { className: "dsham_previewSeq" }, `#${row.seq}`),
            h(
              "button",
              {
                type: "button",
                className: "dsham_msgCopyBtn",
                title: t(copiedSeq === row.seq ? "details.copied" : "discovery.copyMessage"),
                "aria-label": t(copiedSeq === row.seq ? "details.copied" : "discovery.copyMessage"),
                onClick: () => {
                  void copySingleMessage(row.seq, row.text);
                },
              },
              copiedSeq === row.seq ? `✓ ${t("details.copied")}` : t("discovery.copyMessage")
            )
          ),
          raw || !MarkdownText
            ? h(
                "pre",
                { className: "dsham_previewRaw" },
                h(HighlightedText, { text: row.text, query: preview.target?.query, allowTokenFallback: true })
              )
            : h(MarkdownText, {
                text: row.text,
                streaming: false,
                labels: { code: { copyLabel: t("discovery.copyCode"), copiedLabel: t("details.copied") }, footnotes: t("discovery.footnotes") },
              }),
          row.truncated && h("small", null, t("discovery.truncated"))
        )
      ),
      value.hasLater &&
        (typeof preview.loadLater === "function"
          ? h(
              "div",
              { className: "dsham_previewPager" },
              textButton(t(preview.paging === "later" ? "discovery.loading" : "discovery.loadLater"), {
                disabled: Boolean(preview.paging),
                onClick: preview.loadLater,
              }),
              h("span", { className: "dsham_previewHint" }, t("discovery.later"))
            )
          : h("p", { className: "dsham_previewHint" }, t("discovery.later")))
    );
  }

  return { HighlightedText, useArchiveSearch, useArchivePreview, DiscoveryFilters, SearchStatus, PreviewContent };
}

export const discoveryCss = [
  ".dsham_dateFilter{display:flex;align-items:center;gap:8px;min-width:0;position:relative}",
  ".dsham_dateAlert{position:absolute;top:calc(100% + 4px);right:0;margin:0;width:max-content;max-width:240px;padding:4px 8px;background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-state-error-primary);border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,0.25);z-index:1100;font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary);pointer-events:none}",
  ".dsham_dateRange{position:relative;display:inline-flex;align-items:center;flex:1 1 auto;min-width:0;box-sizing:border-box}",
  ".dsham_dateTrigger{display:inline-flex;align-items:center;gap:6px;width:100%;height:32px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;cursor:pointer;box-sizing:border-box;font-variant-numeric:tabular-nums;transition:border-color .15s ease,box-shadow .15s ease,background-color .15s ease}",
  ".dsham_dateTrigger:hover{border-color:var(--dsw-alias-border-l3)}",
  ".dsham_dateTrigger.is-open{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary)}",
  ".dsham_dateIcon{flex:none;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center}",
  ".dsham_dateText{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;color:var(--dsw-alias-label-primary)}",
  ".dsham_dateText.placeholder{color:var(--dsw-alias-label-secondary)}",
  ".dsham_dateClearBtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);border-radius:50%;cursor:pointer;font-size:13px;line-height:1;transition:background-color .15s ease,color .15s ease}",
  ".dsham_dateClearBtn:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}",
  ".dsham_dateChevron{flex:none;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center}",
  ".dsham_dateInputSrOnly{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
  ".dsham_datePopover{position:absolute;top:calc(100% + 4px);right:0;left:auto;z-index:1000;display:flex;gap:10px;padding:10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,0.16));box-sizing:border-box}",
  ".dsham_datePresets{width:88px;border-right:0.5px solid var(--dsw-alias-border-l2);padding-right:8px;display:flex;flex-direction:column;gap:3px;flex:none}",
  ".dsham_datePresetBtn{border:0;background:transparent;padding:5px 6px;text-align:left;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);border-radius:var(--dsw-radius-sm,6px);cursor:pointer;transition:background-color .15s ease,color .15s ease;white-space:nowrap}",
  ".dsham_datePresetBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
  ".dsham_dateCalendar{width:224px;display:flex;flex-direction:column;gap:6px;flex:none}",
  ".dsham_dateCalHeader{display:flex;justify-content:space-between;align-items:center;padding:0 2px}",
  ".dsham_dateMonthTitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}",
  ".dsham_dateNavBtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;line-height:1;transition:background-color .15s ease,color .15s ease}",
  ".dsham_dateNavBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
  ".dsham_dateGrid{display:grid;grid-template-columns:repeat(7,1fr);row-gap:2px}",
  ".dsham_dateWeekday{font-size:11px;color:var(--dsw-alias-label-tertiary);text-align:center;padding:3px 0;font-weight:500}",
  ".dsham_dateDay{position:relative;height:26px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer;border-radius:0;font-variant-numeric:tabular-nums}",
  ".dsham_dateDay.is-outside{color:var(--dsw-alias-label-quaternary)}",
  ".dsham_dateDay:not(.is-outside):hover{background:var(--dsw-alias-interactive-bg-hover);border-radius:4px}",
  ".dsham_dateDay.is-start{background:var(--dsw-alias-state-business-primary)!important;color:#fff!important;border-top-left-radius:6px;border-bottom-left-radius:6px}",
  ".dsham_dateDay.is-end{background:var(--dsw-alias-state-business-primary)!important;color:#fff!important;border-top-right-radius:6px;border-bottom-right-radius:6px}",
  ".dsham_dateDay.is-start.is-end{border-radius:6px!important}",
  ".dsham_dateDay.is-in-range{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-state-business-primary)}",
  ".dsham_dateDay.is-today::after{content:'';position:absolute;bottom:2px;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}",
  ".dsham_dateDay.is-start.is-today::after,.dsham_dateDay.is-end.is-today::after{background:#fff}",
  ".dsham_discoveryStatus{display:grid;gap:6px;padding:8px 12px;margin-bottom:12px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-border-l2);font-size:12px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}",
  ".dsham_discoveryStatus p{margin:0;color:var(--dsw-alias-label-secondary)}",
  ".dsham_discoveryStatusRow{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
  ".dsham_discoveryErrorText{color:var(--dsw-alias-state-error-primary)!important}",
  ".dsham_progressBar{width:100%;height:4px;appearance:none;-webkit-appearance:none;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.16))}",
  ".dsham_progressBar::-webkit-progress-bar{background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.16));border-radius:999px}",
  ".dsham_progressBar::-webkit-progress-value{background:var(--dsw-alias-state-business-primary);border-radius:999px;transition:width 180ms cubic-bezier(0.16,1,0.3,1)}",
  ".dsham_progressBar::-moz-progress-bar{background:var(--dsw-alias-state-business-primary);border-radius:999px}",
  ".dsham_settingsSnippet{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;width:100%;padding:4px 8px;margin:5px 0 2px;border:0;border-inline-start:2px solid var(--dsw-alias-border-l3);border-radius:0 4px 4px 0;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1.55;text-align:left;overflow:hidden;overflow-wrap:anywhere;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}",
  ".dsham_settingsSnippet:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-inline-start-color:var(--dsw-alias-state-business-primary)}",
  ".dsham_previewMessages{max-height:68vh;overflow:auto;overflow-wrap:anywhere;padding:0 6px 8px 2px}",
  ".dsham_previewToolbar{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px 12px;padding:6px 0 10px;margin-bottom:8px;border-bottom:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-surface-overlay,Canvas));backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:var(--dsw-alias-label-secondary);font-size:12px}",
  ".dsham_previewToolbarMeta{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0}",
  ".dsham_previewToolbarActions{display:flex;align-items:center;flex-wrap:wrap;gap:6px}",
  ".dsham_previewBadge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary);font-size:11px;font-weight:500;line-height:16px}",
  ".dsham_previewCountText{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}",
  ".dsham_matchStepper{display:inline-flex;align-items:center;gap:4px;padding:1px 4px 1px 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}",
  ".dsham_matchCount{font-size:11px;line-height:18px;padding-right:2px}",
  ".dsham_matchStepBtn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11px;line-height:1;transition:background-color .15s ease,color .15s ease}",
  ".dsham_matchStepBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}",
  ".dsham_previewPager{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 0;border-bottom:0.5px dashed var(--dsw-alias-border-l2)}",
  ".dsham_previewRole{display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:13px}",
  ".dsham_previewAvatar{display:grid;place-items:center;width:26px;height:26px;border-radius:7px;background:var(--dsw-alias-bg-layer-3);font-size:11px;font-weight:600;flex:none}",
  ".dsham_previewRole[data-role=user]>.dsham_previewAvatar{color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-interactive-bg-hover)}",
  ".dsham_previewSeq{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}",
  ".dsham_msgCopyBtn{margin-inline-start:auto;padding:2px 8px;border:0.5px solid transparent;border-radius:var(--dsw-radius-xs,6px);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;line-height:18px;cursor:pointer;opacity:.75;transition:opacity .15s ease,background-color .15s ease,color .15s ease,border-color .15s ease}",
  ".dsham_previewMessage:hover .dsham_msgCopyBtn,.dsham_msgCopyBtn:focus-visible{opacity:1;color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l2)}",
  ".dsham_msgCopyBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)!important}",
  ".dsham_previewRaw{margin:0;white-space:pre-wrap;font:inherit;font-size:13.5px;line-height:1.72;overflow-wrap:anywhere}",
  ".dsham_previewMessage pre:not(.dsham_previewRaw){white-space:pre;overflow-x:auto;max-width:100%;padding:10px 12px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2)}",
  ".dsham_previewMessage table{display:block;max-width:100%;overflow-x:auto}",
  ".dsham_previewMessage img{max-width:100%}",
  "@media(max-width:560px){.dsham_previewToolbar{align-items:flex-start}}",
  ".dsham_previewMessage{padding:14px 12px;margin:6px 0;border-radius:var(--dsw-radius-md,10px);border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}",
  ".dsham_previewMessage[data-role=user]{background:var(--dsw-alias-bg-layer-2)}",
  ".dsham_previewMessage p{font-size:13.5px;line-height:1.75;margin:0 0 8px}.dsham_previewMessage p:last-child{margin-bottom:0}",
  ".dsham_previewStateText{padding:24px 8px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px}",
  ".dsham_previewErrorBox{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border-radius:var(--dsw-radius-sm,8px);border:0.5px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:13px}",
  ".dsham_previewHint,.dsham_previewMessage small{color:var(--dsw-alias-label-secondary);font-size:12px}",
  ".dsham_settings mark,.dsham_previewMessages mark{padding:0 2px;background:var(--dsw-alias-state-warn-tertiary);color:inherit;border-radius:3px}",
  ".dsham_previewMessages mark[data-active-match=true]{outline:1.5px solid var(--dsw-alias-state-business-primary);outline-offset:1px}",
  ".dsham_settingsSnippet:focus-visible,.dsham_msgCopyBtn:focus-visible,.dsham_matchStepBtn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}",
  "@media(prefers-reduced-motion:reduce){.dsham_dateTrigger,.dsham_dateClearBtn,.dsham_datePresetBtn,.dsham_dateNavBtn,.dsham_progressBar::-webkit-progress-value,.dsham_settingsSnippet,.dsham_matchStepBtn,.dsham_msgCopyBtn{transition:none!important}}",
].join("");

export const discoveryZh = {
  "common.separator": "：",
  "copy.empty": "没有可复制的内容",
  "copy.unavailable": "当前环境不支持剪贴板，请在 HTTPS 或本机地址中打开页面",
  "copy.denied": "复制失败，请允许浏览器访问剪贴板后重试",
  "discovery.you": "你",
  "discovery.ai": "AI",
  "discovery.readOnly": "只读预览",
  "discovery.messageCount": "本次显示 {n} 条消息",
  "discovery.messageWindow": "显示 {shown} / 共 {total} 条消息",
  "discovery.loadEarlier": "↑ 加载更早消息",
  "discovery.loadLater": "↓ 加载后续消息",
  "discovery.matchNav": "命中 {current} / {total}",
  "discovery.prevMatch": "上一处命中",
  "discovery.nextMatch": "下一处命中",
  "discovery.copyMessage": "复制本条",
  "discovery.copyMarkdown": "复制 Markdown",
  "discovery.exportMarkdown": "导出 .md",
  "discovery.exportedMarkdown": "已导出 Markdown：{name}",
  "discovery.hitCount": "{n} 处命中",
  "discovery.prevSession": "上一条会话",
  "discovery.nextSession": "下一条会话",
  "discovery.displayMode": "显示方式",
  "discovery.formatted": "排版",
  "discovery.raw": "原文与高亮",
  "discovery.copyCode": "复制代码",
  "discovery.footnotes": "注释",
  "details.copyId": "复制会话 ID",
  "details.copied": "已复制",
  "discovery.date": "日期",
  "discovery.timeRange": "时间范围",
  "discovery.allTime": "全部时间",
  "discovery.today": "今天",
  "discovery.last7Days": "近 7 天",
  "discovery.last30Days": "近 30 天",
  "discovery.last90Days": "近 90 天",
  "discovery.customRange": "自定义…",
  "discovery.dateActive": "日期·已选",
  "discovery.clearDate": "清除日期",
  "discovery.active": "已启用",
  "discovery.scope": "查找范围",
  "discovery.titleOnly": "仅标题",
  "discovery.titleAndContent": "标题与正文",
  "discovery.from": "更新时间从",
  "discovery.to": "至",
  "discovery.clear": "清除条件",
  "discovery.invalidDate": "开始日期不能晚于结束日期，请检查日期范围。",
  "discovery.searching": "正在检索正文：{done} / {total}",
  "discovery.searched": "正文检索完成：{done} / {total}",
  "discovery.searchError": "正文检索未完成，当前结果可能不完整。",
  "discovery.failed": "{n} 条会话读取失败",
  "discovery.retry": "重试",
  "discovery.preview": "快速预览",
  "discovery.loading": "正在读取会话…",
  "discovery.previewHint": "只读预览原始对话文本，不激活或恢复会话；不含工具输出、附件、推理和系统内容。",
  "discovery.earlier": "前面还有更早的消息。",
  "discovery.later": "后面还有后续消息。",
  "discovery.empty": "没有可预览的用户或助手文本。",
  "discovery.truncated": "本条仅显示部分内容。",
  "discovery.user": "用户",
  "discovery.assistant": "助手",
  "discovery.openFull": "打开完整会话",
  "discovery.searchPlaceholder": "搜索标题或正文（支持空格多词组合，按 / 聚焦）",
};

export const discoveryEn = {
  "common.separator": ": ",
  "copy.empty": "Nothing to copy",
  "copy.unavailable": "Clipboard unavailable. Open the page over HTTPS or localhost.",
  "copy.denied": "Copy failed. Allow clipboard access and retry.",
  "discovery.you": "You",
  "discovery.ai": "AI",
  "discovery.readOnly": "Read-only preview",
  "discovery.messageCount": "Showing {n} messages",
  "discovery.messageWindow": "Showing {shown} of {total} messages",
  "discovery.loadEarlier": "↑ Load earlier",
  "discovery.loadLater": "↓ Load later",
  "discovery.matchNav": "Match {current} / {total}",
  "discovery.prevMatch": "Previous match",
  "discovery.nextMatch": "Next match",
  "discovery.copyMessage": "Copy turn",
  "discovery.copyMarkdown": "Copy Markdown",
  "discovery.exportMarkdown": "Export .md",
  "discovery.exportedMarkdown": "Exported Markdown: {name}",
  "discovery.hitCount": "{n} hits",
  "discovery.prevSession": "Previous session",
  "discovery.nextSession": "Next session",
  "discovery.displayMode": "Display mode",
  "discovery.formatted": "Formatted",
  "discovery.raw": "Source and highlights",
  "discovery.copyCode": "Copy code",
  "discovery.footnotes": "Footnotes",
  "details.copyId": "Copy session ID",
  "details.copied": "Copied",
  "discovery.date": "Date",
  "discovery.timeRange": "Time range",
  "discovery.allTime": "All time",
  "discovery.today": "Today",
  "discovery.last7Days": "Past 7 days",
  "discovery.last30Days": "Past 30 days",
  "discovery.last90Days": "Past 90 days",
  "discovery.customRange": "Custom…",
  "discovery.dateActive": "Date · Set",
  "discovery.clearDate": "Clear dates",
  "discovery.active": "Active",
  "discovery.scope": "Search in",
  "discovery.titleOnly": "Titles",
  "discovery.titleAndContent": "Titles and content",
  "discovery.from": "Updated from",
  "discovery.to": "To",
  "discovery.clear": "Clear filters",
  "discovery.invalidDate": "Check the date range: the start must not be after the end.",
  "discovery.searching": "Searching content: {done} / {total}",
  "discovery.searched": "Content search complete: {done} / {total}",
  "discovery.searchError": "Content search is incomplete; results may be missing.",
  "discovery.failed": "Could not read {n} conversations",
  "discovery.retry": "Retry",
  "discovery.preview": "Quick preview",
  "discovery.loading": "Reading conversation…",
  "discovery.previewHint": "Read-only original conversation text; keeps session state unchanged. Excludes tools, attachments, reasoning and system content.",
  "discovery.earlier": "Earlier messages exist before this window.",
  "discovery.later": "Later messages exist after this window.",
  "discovery.empty": "No user or assistant text to preview.",
  "discovery.truncated": "Only part of this message is shown.",
  "discovery.user": "User",
  "discovery.assistant": "Assistant",
  "discovery.openFull": "Open full conversation",
  "discovery.searchPlaceholder": "Search titles or content (multi-word supported, / to focus)",
};

export const discoveryRu = {
  "common.separator": ": ",
  "copy.empty": "Нечего копировать",
  "copy.unavailable": "Буфер обмена недоступен. Откройте страницу по HTTPS или localhost.",
  "copy.denied": "Не удалось скопировать. Разрешите доступ к буферу обмена и повторите.",
  "discovery.you": "Вы",
  "discovery.ai": "ИИ",
  "discovery.readOnly": "Предпросмотр только для чтения",
  "discovery.messageCount": "Показано сообщений: {n}",
  "discovery.messageWindow": "Показано {shown} из {total} сообщений",
  "discovery.loadEarlier": "↑ Ранние сообщения",
  "discovery.loadLater": "↓ Следующие сообщения",
  "discovery.matchNav": "Совпадение {current} / {total}",
  "discovery.prevMatch": "Предыдущее совпадение",
  "discovery.nextMatch": "Следующее совпадение",
  "discovery.copyMessage": "Копировать",
  "discovery.copyMarkdown": "Копировать Markdown",
  "discovery.exportMarkdown": "Экспорт .md",
  "discovery.exportedMarkdown": "Экспортирован Markdown: {name}",
  "discovery.hitCount": "{n} совп.",
  "discovery.prevSession": "Предыдущая сессия",
  "discovery.nextSession": "Следующая сессия",
  "discovery.displayMode": "Режим отображения",
  "discovery.formatted": "Форматировано",
  "discovery.raw": "Исходник и подсветка",
  "discovery.copyCode": "Копировать код",
  "discovery.footnotes": "Сноски",
  "details.copyId": "Копировать ID сессии",
  "details.copied": "Скопировано",
  "discovery.date": "Дата",
  "discovery.timeRange": "Период",
  "discovery.allTime": "Все время",
  "discovery.today": "Сегодня",
  "discovery.last7Days": "Последние 7 дней",
  "discovery.last30Days": "Последние 30 дней",
  "discovery.last90Days": "Последние 90 дней",
  "discovery.customRange": "Свой период…",
  "discovery.dateActive": "Дата · Выбрана",
  "discovery.clearDate": "Сбросить даты",
  "discovery.active": "Включено",
  "discovery.scope": "Искать в",
  "discovery.titleOnly": "Названия",
  "discovery.titleAndContent": "Названия и содержимое",
  "discovery.from": "Обновлено с",
  "discovery.to": "По",
  "discovery.clear": "Сбросить фильтры",
  "discovery.invalidDate": "Проверьте диапазон дат: начало не должно быть позже конца.",
  "discovery.searching": "Поиск по содержимому: {done} / {total}",
  "discovery.searched": "Поиск по содержимому завершён: {done} / {total}",
  "discovery.searchError": "Поиск по содержимому неполный; результаты могут быть неполными.",
  "discovery.failed": "Не удалось прочитать {n} разговоров",
  "discovery.retry": "Повторить",
  "discovery.preview": "Быстрый предпросмотр",
  "discovery.loading": "Чтение разговора…",
  "discovery.previewHint": "Только чтение исходного текста разговора без изменения статуса сессии. Без вывода инструментов, вложений, рассуждений и системного содержимого.",
  "discovery.earlier": "Перед этим окном есть более ранние сообщения.",
  "discovery.later": "После этого окна есть следующие сообщения.",
  "discovery.empty": "Нет текста пользователя или ассистента для предпросмотра.",
  "discovery.truncated": "Показана только часть этого сообщения.",
  "discovery.user": "Пользователь",
  "discovery.assistant": "Ассистент",
  "discovery.openFull": "Открыть полный разговор",
  "discovery.searchPlaceholder": "Поиск по названиям или содержимому (/ для фокуса)",
};

export const discoveryJa = {
  "common.separator": "：",
  "copy.empty": "コピーできる内容がありません",
  "copy.unavailable": "現在の環境ではクリップボードを利用できません。HTTPS またはローカル環境で開いてください",
  "copy.denied": "コピーに失敗しました。ブラウザのクリップボードへのアクセスを許可して再試行してください",
  "discovery.you": "あなた",
  "discovery.ai": "AI",
  "discovery.readOnly": "読み取り専用プレビュー",
  "discovery.messageCount": "今回は {n} 件のメッセージを表示",
  "discovery.messageWindow": "{total} 件中 {shown} 件を表示",
  "discovery.loadEarlier": "↑ 前のメッセージ",
  "discovery.loadLater": "↓ 次のメッセージ",
  "discovery.matchNav": "一致 {current} / {total}",
  "discovery.prevMatch": "前の一致",
  "discovery.nextMatch": "次の一致",
  "discovery.copyMessage": "メッセージをコピー",
  "discovery.copyMarkdown": "Markdown をコピー",
  "discovery.exportMarkdown": ".md を出力",
  "discovery.exportedMarkdown": "Markdown を出力しました：{name}",
  "discovery.hitCount": "{n} 件一致",
  "discovery.prevSession": "前のセッション",
  "discovery.nextSession": "次のセッション",
  "discovery.displayMode": "表示形式",
  "discovery.formatted": "整形表示",
  "discovery.raw": "原文と強調表示",
  "discovery.copyCode": "コードをコピー",
  "discovery.footnotes": "脚注",
  "details.copyId": "セッション ID をコピー",
  "details.copied": "コピーしました",
  "discovery.date": "日付",
  "discovery.timeRange": "期間",
  "discovery.allTime": "すべての期間",
  "discovery.today": "今日",
  "discovery.last7Days": "過去 7 日間",
  "discovery.last30Days": "過去 30 日間",
  "discovery.last90Days": "過去 90 日間",
  "discovery.customRange": "カスタム期間…",
  "discovery.dateActive": "日付・指定あり",
  "discovery.clearDate": "日付をクリア",
  "discovery.active": "有効",
  "discovery.scope": "検索対象",
  "discovery.titleOnly": "タイトルのみ",
  "discovery.titleAndContent": "タイトルと本文",
  "discovery.from": "更新日（開始）",
  "discovery.to": "更新日（終了）",
  "discovery.clear": "条件をクリア",
  "discovery.invalidDate": "開始日は終了日より前の日付を指定してください。",
  "discovery.searching": "本文を検索中：{done} / {total}",
  "discovery.searched": "本文の検索完了：{done} / {total}",
  "discovery.searchError": "本文の検索が未完了です。結果の一部が表示されていない可能性があります。",
  "discovery.failed": "{n} 件のセッションの読み込みに失敗しました",
  "discovery.retry": "再試行",
  "discovery.preview": "クイックプレビュー",
  "discovery.loading": "セッションを読み込み中…",
  "discovery.previewHint": "元の会話テキストを読み取り専用でプレビューします（状態は変更されません）。ツール出力、添付ファイル、推論、システム内容は含まれません。",
  "discovery.earlier": "この範囲より前のメッセージがあります。",
  "discovery.later": "この範囲より後のメッセージがあります。",
  "discovery.empty": "プレビューできるユーザーまたはアシスタントのメッセージがありません。",
  "discovery.truncated": "一部のみ表示されています。",
  "discovery.user": "ユーザー",
  "discovery.assistant": "アシスタント",
  "discovery.openFull": "セッション全体を開く",
  "discovery.searchPlaceholder": "タイトルまたは本文を検索（複数語対応・/ でフォーカス）",
};

export const discoveryEs = {
  "common.separator": ": ",
  "copy.empty": "No hay nada para copiar",
  "copy.unavailable": "Portapapeles no disponible. Abra la página a través de HTTPS o localhost.",
  "copy.denied": "Error al copiar. Permita el acceso al portapapeles y reintente.",
  "discovery.you": "Tú",
  "discovery.ai": "IA",
  "discovery.readOnly": "Vista previa de solo lectura",
  "discovery.messageCount": "Mostrando {n} mensajes",
  "discovery.messageWindow": "Mostrando {shown} de {total} mensajes",
  "discovery.loadEarlier": "↑ Mensajes anteriores",
  "discovery.loadLater": "↓ Mensajes posteriores",
  "discovery.matchNav": "Coincidencia {current} / {total}",
  "discovery.prevMatch": "Coincidencia anterior",
  "discovery.nextMatch": "Coincidencia siguiente",
  "discovery.copyMessage": "Copiar mensaje",
  "discovery.copyMarkdown": "Copiar Markdown",
  "discovery.exportMarkdown": "Exportar .md",
  "discovery.exportedMarkdown": "Markdown exportado: {name}",
  "discovery.hitCount": "{n} coinc.",
  "discovery.prevSession": "Sesión anterior",
  "discovery.nextSession": "Sesión siguiente",
  "discovery.displayMode": "Modo de visualización",
  "discovery.formatted": "Con formato",
  "discovery.raw": "Texto original y resaltados",
  "discovery.copyCode": "Copiar código",
  "discovery.footnotes": "Notas al pie",
  "details.copyId": "Copiar ID de sesión",
  "details.copied": "Copiado",
  "discovery.date": "Fecha",
  "discovery.timeRange": "Rango de fechas",
  "discovery.allTime": "Todo el tiempo",
  "discovery.today": "Hoy",
  "discovery.last7Days": "Últimos 7 días",
  "discovery.last30Days": "Últimos 30 días",
  "discovery.last90Days": "Últimos 90 días",
  "discovery.customRange": "Personalizado…",
  "discovery.dateActive": "Fecha · Establecida",
  "discovery.clearDate": "Borrar fechas",
  "discovery.active": "Activo",
  "discovery.scope": "Buscar en",
  "discovery.titleOnly": "Solo títulos",
  "discovery.titleAndContent": "Títulos y contenido",
  "discovery.from": "Actualizado desde",
  "discovery.to": "Hasta",
  "discovery.clear": "Borrar filtros",
  "discovery.invalidDate": "Verifique el rango de fechas: el inicio no puede ser posterior al final.",
  "discovery.searching": "Buscando contenido: {done} / {total}",
  "discovery.searched": "Búsqueda de contenido completada: {done} / {total}",
  "discovery.searchError": "La búsqueda de contenido está incompleta; pueden faltar resultados.",
  "discovery.failed": "No se pudieron leer {n} conversaciones",
  "discovery.retry": "Reintentar",
  "discovery.preview": "Vista previa rápida",
  "discovery.loading": "Leyendo conversación…",
  "discovery.previewHint": "Texto original en modo solo lectura sin cambiar el estado de la sesión. Excluye herramientas, adjuntos, razonamiento y mensajes de sistema.",
  "discovery.earlier": "Hay mensajes anteriores a esta ventana.",
  "discovery.later": "Hay mensajes posteriores a esta ventana.",
  "discovery.empty": "No hay texto de usuario o asistente para previsualizar.",
  "discovery.truncated": "Solo se muestra parte de este mensaje.",
  "discovery.user": "Usuario",
  "discovery.assistant": "Asistente",
  "discovery.openFull": "Abrir conversación completa",
  "discovery.searchPlaceholder": "Buscar títulos o contenido (/ para enfocar)",
};

export const discoveryFr = {
  "common.separator": " : ",
  "copy.empty": "Rien à copier",
  "copy.unavailable": "Presse-papiers non disponible. Ouvrez la page via HTTPS ou localhost.",
  "copy.denied": "Échec de la copie. Autorisez l'accès au presse-papiers et réessayez.",
  "discovery.you": "Vous",
  "discovery.ai": "IA",
  "discovery.readOnly": "Aperçu en lecture seule",
  "discovery.messageCount": "Affichage de {n} messages",
  "discovery.messageWindow": "Affichage de {shown} sur {total} messages",
  "discovery.loadEarlier": "↑ Messages précédents",
  "discovery.loadLater": "↓ Messages suivants",
  "discovery.matchNav": "Occurrence {current} / {total}",
  "discovery.prevMatch": "Occurrence précédente",
  "discovery.nextMatch": "Occurrence suivante",
  "discovery.copyMessage": "Copier le message",
  "discovery.copyMarkdown": "Copier Markdown",
  "discovery.exportMarkdown": "Exporter .md",
  "discovery.exportedMarkdown": "Markdown exporté : {name}",
  "discovery.hitCount": "{n} occ.",
  "discovery.prevSession": "Session précédente",
  "discovery.nextSession": "Session suivante",
  "discovery.displayMode": "Mode d'affichage",
  "discovery.formatted": "Mis en forme",
  "discovery.raw": "Source et surlignages",
  "discovery.copyCode": "Copier le code",
  "discovery.footnotes": "Notes de bas de page",
  "details.copyId": "Copier l'ID de session",
  "details.copied": "Copié",
  "discovery.date": "Date",
  "discovery.timeRange": "Plage de dates",
  "discovery.allTime": "Tout l'historique",
  "discovery.today": "Aujourd'hui",
  "discovery.last7Days": "7 derniers jours",
  "discovery.last30Days": "30 derniers jours",
  "discovery.last90Days": "90 derniers jours",
  "discovery.customRange": "Personnalisé…",
  "discovery.dateActive": "Date · Définie",
  "discovery.clearDate": "Effacer les dates",
  "discovery.active": "Actif",
  "discovery.scope": "Rechercher dans",
  "discovery.titleOnly": "Titres uniquement",
  "discovery.titleAndContent": "Titres et contenu",
  "discovery.from": "Mis à jour du",
  "discovery.to": "Au",
  "discovery.clear": "Effacer les filtres",
  "discovery.invalidDate": "Vérifiez la plage de dates : le début ne peut pas être postérieur à la fin.",
  "discovery.searching": "Recherche dans le contenu : {done} / {total}",
  "discovery.searched": "Recherche terminée : {done} / {total}",
  "discovery.searchError": "La recherche est incomplète ; des résultats peuvent manquer.",
  "discovery.failed": "Impossible de lire {n} conversations",
  "discovery.retry": "Réessayer",
  "discovery.preview": "Aperçu rapide",
  "discovery.loading": "Lecture de la conversation…",
  "discovery.previewHint": "Aperçu en lecture seule du texte original sans modifier l'état de la session. Exclut outils, pièces jointes, raisonnement et système.",
  "discovery.earlier": "D'autres messages précèdent cette fenêtre.",
  "discovery.later": "D'autres messages suivent cette fenêtre.",
  "discovery.empty": "Aucun message d'utilisateur ou d'assistant à prévisualiser.",
  "discovery.truncated": "Seule une partie de ce message est affichée.",
  "discovery.user": "Utilisateur",
  "discovery.assistant": "Assistant",
  "discovery.openFull": "Ouvrir la conversation complète",
  "discovery.searchPlaceholder": "Rechercher des titres ou du contenu (/ pour cibler)",
};

export const discoveryDe = {
  "common.separator": ": ",
  "copy.empty": "Nichts zu kopieren",
  "copy.unavailable": "Zwischenablage nicht verfügbar. Öffnen Sie die Seite über HTTPS oder localhost.",
  "copy.denied": "Kopieren fehlgeschlagen. Zugriff auf die Zwischenablage erlauben und wiederholen.",
  "discovery.you": "Du",
  "discovery.ai": "KI",
  "discovery.readOnly": "Schreibgeschützte Vorschau",
  "discovery.messageCount": "{n} Nachrichten angezeigt",
  "discovery.messageWindow": "{shown} von {total} Nachrichten",
  "discovery.loadEarlier": "↑ Frühere Nachrichten",
  "discovery.loadLater": "↓ Spätere Nachrichten",
  "discovery.matchNav": "Treffer {current} / {total}",
  "discovery.prevMatch": "Vorheriger Treffer",
  "discovery.nextMatch": "Nächster Treffer",
  "discovery.copyMessage": "Kopieren",
  "discovery.copyMarkdown": "Markdown kopieren",
  "discovery.exportMarkdown": ".md exportieren",
  "discovery.exportedMarkdown": "Markdown exportiert: {name}",
  "discovery.hitCount": "{n} Treffer",
  "discovery.prevSession": "Vorherige Sitzung",
  "discovery.nextSession": "Nächste Sitzung",
  "discovery.displayMode": "Anzeigemodus",
  "discovery.formatted": "Formatiert",
  "discovery.raw": "Quelltext und Hervorhebungen",
  "discovery.copyCode": "Code kopieren",
  "discovery.footnotes": "Fußnoten",
  "details.copyId": "Sitzungs-ID kopieren",
  "details.copied": "Kopiert",
  "discovery.date": "Datum",
  "discovery.timeRange": "Zeitbereich",
  "discovery.allTime": "Gesamter Zeitraum",
  "discovery.today": "Heute",
  "discovery.last7Days": "Letzte 7 Tage",
  "discovery.last30Days": "Letzte 30 Tage",
  "discovery.last90Days": "Letzte 90 Tage",
  "discovery.customRange": "Benutzerdefiniert…",
  "discovery.dateActive": "Datum · Festgelegt",
  "discovery.clearDate": "Datumsangaben löschen",
  "discovery.active": "Aktiv",
  "discovery.scope": "Suchen in",
  "discovery.titleOnly": "Nur Titel",
  "discovery.titleAndContent": "Titel und Inhalt",
  "discovery.from": "Aktualisiert von",
  "discovery.to": "Bis",
  "discovery.clear": "Filter löschen",
  "discovery.invalidDate": "Datumsbereich prüfen: Das Startdatum darf nicht nach dem Enddatum liegen.",
  "discovery.searching": "Inhalt wird durchsucht: {done} / {total}",
  "discovery.searched": "Inhaltssuche abgeschlossen: {done} / {total}",
  "discovery.searchError": "Inhaltssuche unvollständig; möglicherweise fehlen Ergebnisse.",
  "discovery.failed": "{n} Unterhaltungen konnten nicht gelesen werden",
  "discovery.retry": "Wiederholen",
  "discovery.preview": "Schnellvorschau",
  "discovery.loading": "Unterhaltung wird gelesen…",
  "discovery.previewHint": "Schreibgeschützte Vorschau des Originaltextes ohne Statusänderung. Werkzeuge, Anhänge, Denkprozesse und Systeminhalte sind ausgeschlossen.",
  "discovery.earlier": "Vor diesem Abschnitt gibt es frühere Nachrichten.",
  "discovery.later": "Nach diesem Abschnitt gibt es weitere Nachrichten.",
  "discovery.empty": "Kein Text von Benutzer oder Assistent für eine Vorschau vorhanden.",
  "discovery.truncated": "Nur ein Teil dieser Nachricht wird angezeigt.",
  "discovery.user": "Benutzer",
  "discovery.assistant": "Assistent",
  "discovery.openFull": "Vollständige Unterhaltung öffnen",
  "discovery.searchPlaceholder": "Titel oder Inhalt suchen (/ zum Fokussieren)",
};

export const discoveryPt = {
  "common.separator": ": ",
  "copy.empty": "Nada para copiar",
  "copy.unavailable": "Área de transferência indisponível. Abra a página via HTTPS ou localhost.",
  "copy.denied": "Falha ao copiar. Permita o acesso à área de transferência e tente novamente.",
  "discovery.you": "Você",
  "discovery.ai": "IA",
  "discovery.readOnly": "Prévia somente leitura",
  "discovery.messageCount": "Exibindo {n} mensagens",
  "discovery.messageWindow": "Exibindo {shown} de {total} mensagens",
  "discovery.loadEarlier": "↑ Mensagens anteriores",
  "discovery.loadLater": "↓ Mensagens seguintes",
  "discovery.matchNav": "Ocorrência {current} / {total}",
  "discovery.prevMatch": "Ocorrência anterior",
  "discovery.nextMatch": "Próxima ocorrência",
  "discovery.copyMessage": "Copiar mensagem",
  "discovery.copyMarkdown": "Copiar Markdown",
  "discovery.exportMarkdown": "Exportar .md",
  "discovery.exportedMarkdown": "Markdown exportado: {name}",
  "discovery.hitCount": "{n} ocorr.",
  "discovery.prevSession": "Sessão anterior",
  "discovery.nextSession": "Próxima sessão",
  "discovery.displayMode": "Modo de exibição",
  "discovery.formatted": "Formatado",
  "discovery.raw": "Texto original e destaques",
  "discovery.copyCode": "Copiar código",
  "discovery.footnotes": "Notas de rodapé",
  "details.copyId": "Copiar ID da sessão",
  "details.copied": "Copiado",
  "discovery.date": "Data",
  "discovery.timeRange": "Intervalo de datas",
  "discovery.allTime": "Todo o período",
  "discovery.today": "Hoje",
  "discovery.last7Days": "Últimos 7 dias",
  "discovery.last30Days": "Últimos 30 dias",
  "discovery.last90Days": "Últimos 90 dias",
  "discovery.customRange": "Personalizado…",
  "discovery.dateActive": "Data · Definida",
  "discovery.clearDate": "Limpar datas",
  "discovery.active": "Ativo",
  "discovery.scope": "Pesquisar em",
  "discovery.titleOnly": "Apenas títulos",
  "discovery.titleAndContent": "Títulos e conteúdo",
  "discovery.from": "Atualizado de",
  "discovery.to": "Até",
  "discovery.clear": "Limpar filtros",
  "discovery.invalidDate": "Verifique o intervalo de datas: o início não pode ser posterior ao fim.",
  "discovery.searching": "Pesquisando conteúdo: {done} / {total}",
  "discovery.searched": "Pesquisa de conteúdo concluída: {done} / {total}",
  "discovery.searchError": "A pesquisa de conteúdo está incompleta; alguns resultados podem estar ausentes.",
  "discovery.failed": "Não foi possível ler {n} conversas",
  "discovery.retry": "Tentar novamente",
  "discovery.preview": "Prévia rápida",
  "discovery.loading": "Lendo conversa…",
  "discovery.previewHint": "Texto original em modo somente leitura sem alterar o estado da sessão. Exclui ferramentas, anexos, raciocínio e sistema.",
  "discovery.earlier": "Há mensagens anteriores a esta janela.",
  "discovery.later": "Há mensagens posteriores a esta janela.",
  "discovery.empty": "Nenhum texto de usuário ou assistente para prévia.",
  "discovery.truncated": "Apenas parte desta mensagem é exibida.",
  "discovery.user": "Usuário",
  "discovery.assistant": "Assistente",
  "discovery.openFull": "Abrir conversa completa",
  "discovery.searchPlaceholder": "Pesquisar títulos ou conteúdo (/ para focar)",
};
