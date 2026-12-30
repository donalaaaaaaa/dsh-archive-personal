/**
 * GPU 合成层原生 DOM 虚拟列表引擎（O(log N) 二分可见窗口 + translate3d 定位 + 节点池复用）。
 * 零 React 重渲染、零重排抖动，千级会话列表保持 60/120fps。
 */

export interface VirtualRange {
	start: number;
	end: number;
	totalHeight: number;
}

export interface OffsetIndex {
	readonly offsets: Float64Array;
	readonly heights: Float64Array;
	readonly totalHeight: number;
}

export function buildOffsetIndex(count: number, heightAt: (index: number) => number): OffsetIndex {
	const offsets = new Float64Array(count);
	const heights = new Float64Array(count);
	let y = 0;
	for (let i = 0; i < count; i++) {
		offsets[i] = y;
		const h = heightAt(i);
		heights[i] = h;
		y += h;
	}
	return { offsets, heights, totalHeight: y };
}

export function computeVirtualRange(
	index: OffsetIndex,
	scrollTop: number,
	viewportHeight: number,
	overscanPx = 280,
): VirtualRange {
	const count = index.offsets.length;
	if (count === 0) return { start: 0, end: 0, totalHeight: 0 };
	const top = Math.max(0, scrollTop - overscanPx);
	const bottom = Math.max(top, scrollTop + Math.max(viewportHeight, 400) + overscanPx);

	let lo = 0;
	let hi = count - 1;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (index.offsets[mid] + index.heights[mid] <= top) lo = mid + 1;
		else hi = mid;
	}
	const start = lo;

	lo = start;
	hi = count;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (index.offsets[mid] < bottom) lo = mid + 1;
		else hi = mid;
	}
	return { start, end: lo, totalHeight: index.totalHeight };
}

export interface VirtualListOptions<T> {
	viewport: HTMLElement;
	getKey(item: T): string;
	getHeight(item: T): number;
	renderRow(item: T, existing?: HTMLElement): HTMLElement;
	onScrollTop?(scrollTop: number): void;
}

export interface VirtualListController<T> {
	setItems(items: readonly T[]): void;
	setScrollTop(top: number): void;
	getScrollTop(): number;
	scrollToKey(key: string): void;
	refreshVisible(): void;
	destroy(): void;
}

export function createGpuVirtualList<T>(options: VirtualListOptions<T>): VirtualListController<T> {
	const { viewport, getKey, getHeight, renderRow, onScrollTop } = options;
	const spacer = document.createElement("div");
	spacer.className = "dsham_vlist_spacer";
	const layer = document.createElement("div");
	layer.className = "dsham_vlist_layer";
	viewport.append(spacer, layer);

	let items: readonly T[] = [];
	let index = buildOffsetIndex(0, () => 0);
	const mounted = new Map<string, HTMLElement>();
	let rafId: number | null = null;
	let destroyed = false;

	const renderNow = () => {
		rafId = null;
		if (destroyed) return;
		const scrollTop = viewport.scrollTop;
		const vh = viewport.clientHeight || 560;
		const range = computeVirtualRange(index, scrollTop, vh);
		spacer.style.height = `${range.totalHeight}px`;

		const keepKeys = new Set<string>();
		for (let i = range.start; i < range.end; i++) keepKeys.add(getKey(items[i]));

		for (const [key, node] of mounted) {
			if (!keepKeys.has(key)) {
				node.remove();
				mounted.delete(key);
			}
		}

		for (let i = range.start; i < range.end; i++) {
			const item = items[i];
			const key = getKey(item);
			const existing = mounted.get(key);
			const el = renderRow(item, existing);
			el.classList.add("dsham_vrow");
			el.style.transform = `translate3d(0, ${index.offsets[i]}px, 0)`;
			el.style.height = `${index.heights[i]}px`;
			if (!existing) {
				layer.appendChild(el);
				mounted.set(key, el);
			}
		}
	};

	const scheduleRender = () => {
		if (destroyed || rafId !== null) return;
		if (typeof requestAnimationFrame === "function") rafId = requestAnimationFrame(renderNow);
		else renderNow();
	};

	const onScroll = () => {
		onScrollTop?.(viewport.scrollTop);
		scheduleRender();
	};

	viewport.addEventListener("scroll", onScroll, { passive: true });
	const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => scheduleRender()) : null;
	ro?.observe(viewport);

	return {
		setItems(next) {
			items = next;
			index = buildOffsetIndex(items.length, (i) => getHeight(items[i]));
			renderNow();
		},
		setScrollTop(top) {
			viewport.scrollTop = Math.max(0, top);
			renderNow();
		},
		getScrollTop: () => viewport.scrollTop,
		scrollToKey(key) {
			const idx = items.findIndex((item) => getKey(item) === key);
			if (idx < 0) return;
			const y = index.offsets[idx];
			const h = index.heights[idx];
			const vh = viewport.clientHeight || 560;
			if (y < viewport.scrollTop) viewport.scrollTop = Math.max(0, y - 40);
			else if (y + h > viewport.scrollTop + vh) viewport.scrollTop = Math.max(0, y + h - vh + 40);
			renderNow();
		},
		refreshVisible() { renderNow(); },
		destroy() {
			destroyed = true;
			if (rafId !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
			viewport.removeEventListener("scroll", onScroll);
			ro?.disconnect();
			mounted.clear();
			spacer.remove();
			layer.remove();
		},
	};
}
