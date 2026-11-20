import * as React from "react";
import { flushSync } from "react-dom";
import type { ArchivedGroup, ArchiveViewState, ClientSession } from "./client-types.js";

// Keep the usual DOM for small result sets. Blocks keep native text flow and group menus.
export const archiveWindowThreshold = 100;
const blockSize = 12;
const overscanPx = 440;

function scrollOwner(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent === element.ownerDocument.scrollingElement) return null;
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

export function createVisibilityTracker() {
  const callbacks = new Map<Element, (visible: boolean) => void>();
  let observer: IntersectionObserver | undefined;
  let root: HTMLElement | null = null;
  return (element: HTMLElement, callback: (visible: boolean) => void) => {
    if (!observer) {
      root = scrollOwner(element);
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
      }, { root, rootMargin: overscanPx + "px 0px" });
    }
    callbacks.set(element, callback);
    observer.observe(element);
    // Paint the initial viewport without waiting for the asynchronous intersection callback.
    const rect = element.getBoundingClientRect();
    const port = root?.getBoundingClientRect();
    callback(rect.bottom > (port?.top ?? 0) - overscanPx &&
      rect.top < (port?.bottom ?? window.innerHeight) + overscanPx);
    return () => {
      observer?.unobserve(element);
      callbacks.delete(element);
      if (callbacks.size === 0) {
        observer?.disconnect();
        observer = undefined;
      }
    };
  };
}

interface BlockProps {
  sessions: ClientSession[];
  start: number;
  layoutRevision: number;
  previewId?: string;
  hasSnippet(id: string): boolean;
  renderRow(session: ClientSession): React.ReactNode;
  watch: ReturnType<typeof createVisibilityTracker>;
}

function ArchiveRowBlock({ sessions, start, layoutRevision, previewId, hasSnippet, renderRow, watch }: BlockProps) {
  const element = React.useRef<HTMLDivElement>(null);
  const measurement = React.useRef<{ estimate: number; height: number; sessions: ClientSession[]; layoutRevision: number }>();
  const [near, setNear] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const rows = sessions.slice(start, start + blockSize);
  const estimate = rows.reduce((height, row) => height + (hasSnippet(row.id) ? 87 : 55), 0);
  const mounted = near || focused || (previewId !== undefined && rows.some(row => row.id === previewId));
  React.useLayoutEffect(() => watch(element.current!, setNear), [watch]);
  React.useLayoutEffect(() => {
    if (!mounted || !element.current) return;
    const block = element.current;
    const measure = () => {
      const height = block.getBoundingClientRect().height;
      if (height > 0) measurement.current = { estimate, height, sessions, layoutRevision };
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(block);
    return () => observer.disconnect();
  }, [mounted, estimate, sessions, layoutRevision]);

  const onFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    if (mounted || event.target !== event.currentTarget) {
      setFocused(true);
      return;
    }
    // A keyboard user entering an unmounted block must reach its first (or last) real control.
    const block = event.currentTarget;
    const backwards = event.relatedTarget instanceof Node &&
      Boolean(block.compareDocumentPosition(event.relatedTarget) & Node.DOCUMENT_POSITION_FOLLOWING);
    flushSync(() => setFocused(true));
    const controls = Array.from(block.querySelectorAll<HTMLElement>("button, input, [tabindex]"))
      .filter(control => control.tabIndex >= 0 && !control.matches(":disabled") && control.getClientRects().length > 0);
    (backwards ? controls.at(-1) : controls[0])?.focus();
  };
  const cached = measurement.current;
  const height = cached?.estimate === estimate && cached.sessions === sessions && cached.layoutRevision === layoutRevision ? cached.height : estimate;
  return React.createElement("div", {
    className: "dsham_rowBlock", ref: element,
    style: mounted ? undefined : { height },
    tabIndex: mounted ? undefined : 0,
    onFocusCapture: onFocus,
    onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    },
  }, mounted ? rows.map(renderRow) : null);
}

interface WindowProps extends Pick<BlockProps, "renderRow" | "hasSnippet" | "previewId"> {
  groups: ArchivedGroup[];
  collapsed: ReadonlySet<string>;
  renderGroup(group: ArchivedGroup, children: React.ReactNode): React.ReactNode;
  viewState?: ArchiveViewState;
  scopeKey: string;
}

export function WindowedArchiveGroups({ groups, collapsed, renderGroup, renderRow, hasSnippet, previewId, viewState, scopeKey }: WindowProps) {
  const collection = React.useRef<HTMLDivElement>(null);
  const watch = React.useMemo(createVisibilityTracker, []);
  const [layoutRevision, setLayoutRevision] = React.useState(0);
  React.useLayoutEffect(() => {
    const list = collection.current!;
    let width = list.clientWidth;
    const observer = new ResizeObserver(() => {
      if (list.clientWidth !== width) {
        width = list.clientWidth;
        setLayoutRevision(revision => revision + 1);
      }
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  React.useLayoutEffect(() => {
    if (!viewState || !collection.current) return;
    const owner = scrollOwner(collection.current);
    const surface = collection.current.closest(".dsham_mainPanel") ? "main" : "settings";
    const offsets = viewState.scrollPositions ??= {};
    const target = owner ?? window;
    const top = () => owner?.scrollTop ?? window.scrollY;
    const saved = offsets[surface];
    let pending = saved?.scope === scopeKey ? saved.top : undefined;
    let resize: ResizeObserver | undefined;
    const cancelRestore = () => { pending = undefined; resize?.disconnect(); };
    const restore = () => {
      if (pending === undefined) return;
      if (owner) owner.scrollTop = pending;
      else window.scrollTo({ top: pending, behavior: "instant" });
      if (Math.abs(top() - pending) < 1) cancelRestore();
    };
    const record = () => {
      if (pending === undefined) offsets[surface] = { scope: scopeKey, top: top() };
    };
    restore();
    // Body-search batches can initially produce a shorter list than the view being restored.
    // Retry only as its extent grows, and give control back immediately on user input.
    const interactions = ["wheel", "pointerdown", "touchstart", "keydown"];
    if (pending !== undefined) {
      resize = new ResizeObserver(restore);
      resize.observe(collection.current);
      for (const event of interactions) target.addEventListener(event, cancelRestore, { capture: true, passive: true });
    }
    target.addEventListener("scroll", record, { passive: true });
    return () => {
      resize?.disconnect();
      target.removeEventListener("scroll", record);
      for (const event of interactions) target.removeEventListener(event, cancelRestore, true);
    };
  }, [viewState, scopeKey]);

  return React.createElement("div", { ref: collection, className: "dsham_windowGroups" }, groups.map(group => {
    const blocks = [];
    if (!collapsed.has(group.key)) {
      for (let start = 0; start < group.sessions.length; start += blockSize) {
        blocks.push(React.createElement(ArchiveRowBlock, {
          key: start, start, layoutRevision, sessions: group.sessions, hasSnippet, renderRow, previewId, watch,
        }));
      }
    }
    return renderGroup(group, blocks);
  }));
}
