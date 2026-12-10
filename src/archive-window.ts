import * as React from "react";
import { flushSync } from "react-dom";
import type { ArchivedGroup, ArchiveViewState, ClientSession } from "./client-types.js";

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

/** 共享单一 IntersectionObserver 与 ResizeObserver，复用 root 视口边界并消除每块独立 Observer 开销。 */
export function createVisibilityTracker() {
	const visCallbacks = new Map<Element, (visible: boolean) => void>();
	let io: IntersectionObserver | undefined;
	let root: HTMLElement | null = null;
	let rootTop = 0;
	let rootBottom = 0;
	return (element: HTMLElement, callback: (visible: boolean) => void) => {
		if (!io) {
			root = scrollOwner(element);
			if (root) {
				const rect = root.getBoundingClientRect();
				rootTop = rect.top;
				rootBottom = rect.bottom;
			} else {
				rootTop = 0;
				rootBottom = typeof innerHeight === "number" ? innerHeight : 0;
			}
			io = new IntersectionObserver(
				(entries) => {
					for (const entry of entries) visCallbacks.get(entry.target)?.(entry.isIntersecting);
				},
				{ root, rootMargin: `${overscanPx}px 0px` },
			);
		}
		visCallbacks.set(element, callback);
		io.observe(element);
		if (typeof element.getBoundingClientRect === "function") {
			const rect = element.getBoundingClientRect();
			callback(rect.bottom >= rootTop - overscanPx && rect.top <= rootBottom + overscanPx);
		}
		return () => {
			io?.unobserve(element);
			visCallbacks.delete(element);
			if (visCallbacks.size === 0) { io?.disconnect(); io = undefined; root = null; }
		};
	};
}

function createSharedResizeTracker() {
	const callbacks = new Map<Element, (height: number) => void>();
	let ro: ResizeObserver | undefined;
	return (element: HTMLElement, onHeight: (height: number) => void) => {
		if (!ro) {
			ro = new ResizeObserver((entries) => {
				for (const entry of entries) {
					const h = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
					if (h > 0) callbacks.get(entry.target)?.(h);
				}
			});
		}
		callbacks.set(element, onHeight);
		ro.observe(element);
		return () => {
			ro?.unobserve(element);
			callbacks.delete(element);
			if (callbacks.size === 0) { ro?.disconnect(); ro = undefined; }
		};
	};
}

interface BlockProps {
	sessions: ClientSession[];
	start: number;
	layoutRevision: number;
	previewId?: string;
	initialVisible?: boolean;
	hasSnippet(id: string): boolean;
	renderRow(session: ClientSession): React.ReactNode;
	watch: ReturnType<typeof createVisibilityTracker>;
	watchResize: ReturnType<typeof createSharedResizeTracker>;
}

const ArchiveRowBlock = React.memo(function ArchiveRowBlock({
	sessions, start, layoutRevision, previewId, initialVisible = false, hasSnippet, renderRow, watch, watchResize,
}: BlockProps) {
	const element = React.useRef<HTMLDivElement>(null);
	const measurement = React.useRef<{ estimate: number; height: number; sessions: ClientSession[]; layoutRevision: number }>();
	const [near, setNear] = React.useState(initialVisible);
	const [focused, setFocused] = React.useState(false);
	const rows = React.useMemo(() => sessions.slice(start, start + blockSize), [sessions, start]);
	const estimate = rows.reduce((height, row) => height + (hasSnippet(row.id) ? 87 : 55), 0);
	const mounted = near || focused || (previewId !== undefined && rows.some((row) => row.id === previewId));

	React.useEffect(() => (element.current ? watch(element.current, setNear) : undefined), [watch]);
	React.useEffect(() => {
		if (!mounted || !element.current) return;
		return watchResize(element.current, (height) => {
			measurement.current = { estimate, height, sessions, layoutRevision };
		});
	}, [mounted, estimate, sessions, layoutRevision, watchResize]);

	const onFocus = (event: React.FocusEvent<HTMLDivElement>) => {
		if (mounted || event.target !== event.currentTarget) { setFocused(true); return; }
		const block = event.currentTarget;
		const backwards = event.relatedTarget instanceof Node && Boolean(block.compareDocumentPosition(event.relatedTarget) & Node.DOCUMENT_POSITION_FOLLOWING);
		flushSync(() => setFocused(true));
		const controls = Array.from(block.querySelectorAll<HTMLElement>("button, input, [tabindex]"))
			.filter((control) => control.tabIndex >= 0 && !control.matches(":disabled") && control.getClientRects().length > 0);
		(backwards ? controls.at(-1) : controls[0])?.focus();
	};

	const cached = measurement.current;
	const height = cached?.estimate === estimate && cached.sessions === sessions && cached.layoutRevision === layoutRevision ? cached.height : estimate;
	return React.createElement("div", {
		className: "dsham_rowBlock",
		ref: element,
		style: mounted ? undefined : { height },
		tabIndex: mounted ? undefined : 0,
		onFocusCapture: onFocus,
		onBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => {
			if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false);
		},
	}, mounted ? rows.map(renderRow) : null);
});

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
	const watchResize = React.useMemo(createSharedResizeTracker, []);
	const [layoutRevision, setLayoutRevision] = React.useState(0);

	React.useLayoutEffect(() => {
		const list = collection.current;
		if (!list) return;
		let width = list.clientWidth;
		const observer = new ResizeObserver(() => {
			if (list.clientWidth !== width) { width = list.clientWidth; setLayoutRevision((r) => r + 1); }
		});
		observer.observe(list);
		return () => observer.disconnect();
	}, []);

	React.useLayoutEffect(() => {
		if (!viewState || !collection.current) return;
		const owner = scrollOwner(collection.current);
		const surface = collection.current.closest(".dsham_mainPanel") ? "main" : "settings";
		const offsets = (viewState.scrollPositions ??= {});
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
		const record = () => { if (pending === undefined) offsets[surface] = { scope: scopeKey, top: top() }; };
		restore();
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

	let blockIndex = 0;
	return React.createElement("div", { ref: collection, className: "dsham_windowGroups" }, groups.map((group) => {
		const blocks = [];
		if (!collapsed.has(group.key)) {
			for (let start = 0; start < group.sessions.length; start += blockSize) {
				blocks.push(React.createElement(ArchiveRowBlock, {
					key: start, start, layoutRevision, sessions: group.sessions, hasSnippet, renderRow, previewId, watch, watchResize,
					initialVisible: blockIndex++ < 2,
				}));
			}
		}
		return renderGroup(group, blocks);
	}));
}
