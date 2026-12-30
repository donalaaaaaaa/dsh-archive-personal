import test from "node:test";
import assert from "node:assert/strict";
import { batch, createComputed, createEffect, createSignal } from "../src/ui/signals.ts";
import { buildOffsetIndex, computeVirtualRange } from "../src/ui/virtual-list.ts";
import { buildMonthGrid, getPresetRange, shiftMonthClamped } from "../src/ui/date-picker.ts";
import { parseMarkdownBlocks } from "../src/ui/markdown-view.ts";
import { buildWorkbenchRows, formatBytes } from "../src/ui/workbench.ts";
import { WORKBENCH_CSS } from "../src/ui/styles.ts";

test("ui/signals: 细粒度响应式信号、计算属性、批处理与自动清理", () => {
	const count = createSignal(1);
	const multiplier = createSignal(2);
	const product = createComputed(() => count.get() * multiplier.get());
	const observed = [];
	const dispose = createEffect(() => {
		observed.push(product.get());
	});
	assert.deepEqual(observed, [2]);

	batch(() => {
		count.set(3);
		multiplier.set(4);
	});
	assert.deepEqual(observed, [2, 12], "batch 合并多次写入为单次刷新");

	count.set(3);
	assert.deepEqual(observed, [2, 12], "相同值不触发多余重算");

	dispose();
	count.set(10);
	assert.deepEqual(observed, [2, 12], "dispose 后停止响应");
});

test("ui/virtual-list: O(log N) 变高偏移索引与 5000 行大列表窗口切片", () => {
	const count = 5000;
	const heights = (i) => (i % 25 === 0 ? 36 : i % 3 === 0 ? 74 : 52);
	const index = buildOffsetIndex(count, heights);
	assert.equal(index.offsets.length, count);
	assert.equal(index.offsets[0], 0);
	assert.equal(index.offsets[1], 36);
	assert.ok(index.totalHeight > 250_000);

	// 顶部视口
	const topRange = computeVirtualRange(index, 0, 500, 100);
	assert.equal(topRange.start, 0);
	assert.ok(topRange.end > 8 && topRange.end < 30, `顶部渲染窗口应仅覆盖可见区+overscan，实际 end=${topRange.end}`);

	// 中段滚动（scrollTop = 120000）
	const midRange = computeVirtualRange(index, 120_000, 600, 200);
	assert.ok(midRange.start > 1500 && midRange.end > midRange.start);
	assert.ok(midRange.end - midRange.start < 30, "无论列表多长，DOM 挂载行数恒为 O(视口高度)");
	assert.ok(index.offsets[midRange.start] <= 120_000);
	assert.ok(index.offsets[midRange.end - 1] + index.heights[midRange.end - 1] >= 120_600);

	// 空列表
	const empty = buildOffsetIndex(0, () => 52);
	assert.deepEqual(computeVirtualRange(empty, 0, 500), { start: 0, end: 0, totalHeight: 0 });
});

test("ui/date-picker: 42 格月历网格、预设日期区间与月末夹紧翻月", () => {
	const grid = buildMonthGrid(2026, 8); // 2026-09
	assert.equal(grid.length, 42);
	assert.equal(grid.filter((c) => !c.isOutside).length, 30);
	assert.equal(grid.find((c) => !c.isOutside)?.dateStr, "2026-09-01");

	const fixedNow = new Date(2026, 8, 20, 12, 0, 0);
	assert.deepEqual(getPresetRange("all", fixedNow), { from: "", to: "" });
	assert.deepEqual(getPresetRange("today", fixedNow), { from: "2026-09-20", to: "2026-09-20" });
	assert.deepEqual(getPresetRange("7d", fixedNow), { from: "2026-09-14", to: "2026-09-20" });
	assert.deepEqual(getPresetRange("30d", fixedNow), { from: "2026-08-22", to: "2026-09-20" });

	const jan31Next = shiftMonthClamped(2026, 0, 31, 1);
	assert.equal(jan31Next.getFullYear(), 2026);
	assert.equal(jan31Next.getMonth(), 1);
	assert.equal(jan31Next.getDate(), 28, "1 月 31 日加 1 个月必须夹紧到 2 月 28 日而非溢出到 3 月");
});

test("ui/markdown-view: 块级解析支持标题、围栏代码块、引用、列表且保留原始文本防 XSS", () => {
	const blocks = parseMarkdownBlocks([
		"# 架构概览",
		"",
		"普通段落含 <script>alert(1)</script> 标签",
		"",
		"```ts",
		"const x = 1;",
		"```",
		"",
		"> 引用第一行",
		"> 引用第二行",
		"",
		"- 条目一",
		"- 条目二",
		"",
		"1. 步骤 A",
		"2. 步骤 B",
	].join("\n"));

	assert.deepEqual(blocks.map((b) => b.kind), ["heading", "paragraph", "code", "quote", "list", "list"]);
	assert.equal(blocks[0].level, 1);
	assert.equal(blocks[0].text, "架构概览");
	assert.equal(blocks[1].text, "普通段落含 <script>alert(1)</script> 标签");
	assert.equal(blocks[2].lang, "ts");
	assert.equal(blocks[2].code, "const x = 1;");
	assert.deepEqual(blocks[3].lines, ["引用第一行", "引用第二行"]);
	assert.equal(blocks[4].ordered, false);
	assert.deepEqual(blocks[4].items, ["条目一", "条目二"]);
	assert.equal(blocks[5].ordered, true);
	assert.deepEqual(blocks[5].items, ["步骤 A", "步骤 B"]);
});

test("ui/workbench & ui/styles: 行展平、体积格式化、纯浅色主题与 GPU 合成约束", () => {
	assert.equal(formatBytes(0), "0 B");
	assert.equal(formatBytes(512), "512 B");
	assert.equal(formatBytes(2048), "2.0 KB");
	assert.equal(formatBytes(2.5 * 1024 * 1024), "2.50 MB");

	const groups = [
		{ key: "w1", title: "Alpha", sessions: [{ id: "s1", displayTitle: "One" }, { id: "s2", displayTitle: "Two" }] },
		{ key: "w2", title: "Beta", sessions: [{ id: "s3", displayTitle: "Three" }] },
	];
	const hits = new Map([["s2", { sessionId: "s2", seq: 1, snippet: "hit", hitCount: 2 }]]);
	const allOpen = buildWorkbenchRows(groups, new Set(), hits);
	assert.deepEqual(allOpen.map((r) => r.key), ["g:w1", "s:s1", "s:s2", "g:w2", "s:s3"]);
	assert.equal(allOpen[2].hit?.hitCount, 2);

	const w1Collapsed = buildWorkbenchRows(groups, new Set(["w1"]), hits);
	assert.deepEqual(w1Collapsed.map((r) => r.key), ["g:w1", "g:w2", "s:s3"]);
	assert.equal(w1Collapsed[0].open, false);

	// 样式表：方案 4 纯浅色无框手风琴、GPU 合成属性、容器查询双栏布局与 hidden 强约束
	assert.match(WORKBENCH_CSS, /\.dsham_wb \[hidden\]\{display:none!important\}/);
	assert.match(WORKBENCH_CSS, /@container archive \(min-width: 840px\)/);
	assert.match(WORKBENCH_CSS, /contain:strict/);
	assert.match(WORKBENCH_CSS, /will-change:transform/);
	assert.match(WORKBENCH_CSS, /translate3d/);
	assert.match(WORKBENCH_CSS, /\.dsham_selBar\{[^}]*border-top:/);
	assert.match(WORKBENCH_CSS, /\.dsham_checkLabel\{[^}]*font-size:13\.5px/);
	assert.doesNotMatch(WORKBENCH_CSS, /prefers-color-scheme:\s*dark|data-theme=["']dark["']/);
});
