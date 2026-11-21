// Personal Archive 0.4.0 comprehensive backend + frontend regression suite.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
	mkdtempSync,
	mkdirSync,
	writeFileSync,
	realpathSync,
	rmSync,
	utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Context, Service } from "@deepseek-ai/cordis";
import { sessionDir } from "@deepseek-ai/dsh-spill-local";
import {
	findAllTextRanges,
	matchesQueryTokens,
	findContentMatch,
	previewConversation,
	previewInputSchema,
	previewResultSchema,
	formatConversationMarkdown,
	sanitizeExportFilename,
	exportMarkdownInputSchema,
	exportMarkdownResultSchema,
} from "../src/archive-discovery.ts";
import { toggleRangeSelection } from "../src/archive-experience.ts";
import {
	createDiscoveryTools,
	discoveryZh,
	discoveryEn,
	discoveryRu,
	discoveryJa,
	discoveryEs,
	discoveryFr,
	discoveryDe,
	discoveryPt,
} from "../src/archive-discovery-ui.ts";
import { createOrganizerPanel } from "../src/archive-organizer-ui.ts";
import { registerSettingsRoutes } from "../src/index.ts";
import { moveSessionToWorkspace } from "../src/session-move.ts";
import { ArchiveWorkspaceRegistry } from "../lib/workspace.js";

test("v0.4.0 检索引擎：多处命中区间、Unicode 折叠展开与多关键词无序 AND 回退", () => {
	const multi = findAllTextRanges("İ订单退款，再次订单退款😀尾", "订单退款");
	assert.deepEqual(multi, [
		{ start: 1, end: 5 },
		{ start: 8, end: 12 },
	]);

	// 多关键词无序 AND 高亮区间
	const tokenRanges = findAllTextRanges("数据库连接池超时导致退款接口重试", "退款 超时", { allowTokenFallback: true });
	assert.deepEqual(tokenRanges, [
		{ start: 6, end: 8 },
		{ start: 10, end: 12 },
	]);

	assert.equal(matchesQueryTokens("Refactor authentication middleware", "middleware refactor"), true);
	assert.equal(matchesQueryTokens("Refactor authentication middleware", "middleware graphql"), false);

	// 跨轮次多关键词 AND 正文匹配与 hitCount 累计
	const turns = [
		{ seq: 0, role: "user", text: "线上网关出现 TLS 握手超时" },
		{ seq: 1, role: "assistant", text: "建议先排查证书链与负载均衡健康检查，握手超时通常来自上游连接复用" },
	];
	const exactHit = findContentMatch(turns, "握手超时");
	assert.ok(exactHit);
	assert.equal(exactHit.seq, 0);
	assert.equal(exactHit.hitCount, 2);

	const crossTurnHit = findContentMatch(turns, "证书链 网关");
	assert.ok(crossTurnHit, "不同轮次分别包含全部关键词时应命中会话");
	assert.ok((crossTurnHit.hitCount ?? 0) >= 2);
	assert.equal(findContentMatch(turns, "证书链 Kubernetes"), null);
});

test("v0.4.0 预览分页与 Markdown 导出格式及文件名清洗", () => {
	const messages = Array.from({ length: 20 }, (_, seq) => ({
		seq,
		role: seq % 2 === 0 ? "user" : "assistant",
		text: `Turn #${seq} body`,
	}));

	const tail = previewConversation(messages, "");
	assert.deepEqual(tail.messages.map(m => m.seq), [12, 13, 14, 15, 16, 17, 18, 19]);
	assert.equal(tail.hasEarlier, true);
	assert.equal(tail.hasLater, false);
	assert.equal(tail.totalMessages, 20);

	const earlier = previewConversation(messages, "", { beforeSeq: 12 });
	assert.deepEqual(earlier.messages.map(m => m.seq), [4, 5, 6, 7, 8, 9, 10, 11]);
	assert.equal(earlier.hasEarlier, true);
	assert.equal(earlier.hasLater, true);

	const later = previewConversation(messages, "", { afterSeq: 11 });
	assert.deepEqual(later.messages.map(m => m.seq), [12, 13, 14, 15, 16, 17, 18, 19]);
	assert.equal(later.hasEarlier, true);
	assert.equal(later.hasLater, false);

	const parsedInput = previewInputSchema.parse({ sessionId: "s-1", query: "hi", beforeSeq: 10 });
	assert.equal(parsedInput.beforeSeq, 10);
	assert.equal(previewResultSchema.parse({ sessionId: "s-1", ...earlier }).totalMessages, 20);

	const filename = sanitizeExportFilename('Fix: "Auth" <bug> | v2?.md', "abcdef12-0000");
	assert.equal(filename, "Fix-Auth-bug-v2-abcdef12.md");
	assert.equal(/[<>:"/\\|?*]/.test(filename), false);

	const md = formatConversationMarkdown(
		[
			{ seq: 0, role: "user", text: "How to fix Bug #42?" },
			{ seq: 1, role: "assistant", text: "Use `AbortSignal.timeout(5000)`." },
		],
		{
			sessionId: "sess-42",
			title: 'Fix "Bug #42"',
			cwd: "D:\\repo\\backend",
			createdAt: 1760000000000,
			updatedAt: 1760000060000,
			archived: true,
		},
	);
	assert.match(md, /^---\n/);
	assert.match(md, /session_id: "sess-42"/);
	assert.match(md, /workspace: "D:\\\\repo\\\\backend"/);
	assert.match(md, /archived: true/);
	assert.match(md, /## #0 · User/);
	assert.match(md, /## #1 · Assistant/);

	assert.equal(exportMarkdownInputSchema.parse({ sessionId: "sess-42" }).sessionId, "sess-42");
	assert.equal(
		exportMarkdownResultSchema.parse({
			sessionId: "sess-42",
			title: "Fix",
			filename,
			markdown: md,
			messageCount: 2,
		}).messageCount,
		2,
	);
});

test("v0.4.0 Shift+Click 连续区间多选保留过滤外已选项并支持正反向选择与取消", () => {
	const visible = ["s1", "s2", "s3", "s4", "s5"];
	// 正向区间选中 s2..s4，同时保留过滤外的 hidden-1
	const step1 = toggleRangeSelection(["hidden-1", "s2"], visible, "s2", "s4", true, true);
	assert.deepEqual(step1, ["hidden-1", "s2", "s3", "s4"]);

	// 反向区间选中 s5..s3 -> 合并后包含 s2..s5
	const step2 = toggleRangeSelection(step1, visible, "s5", "s3", true, true);
	assert.deepEqual(step2, ["hidden-1", "s2", "s3", "s4", "s5"]);

	// Shift+Click 批量取消 s2..s4
	const step3 = toggleRangeSelection(step2, visible, "s4", "s2", false, true);
	assert.deepEqual(step3, ["hidden-1", "s5"]);

	// 锚点不在可见列表时退化为单条切换
	const step4 = toggleRangeSelection(step3, visible, "missing-anchor", "s1", true, true);
	assert.deepEqual(step4, ["hidden-1", "s5", "s1"]);
});

test("v0.4.0 HTTP 设置路由拒绝超过 64 KiB 的超大请求体，避免截断 JSON 误解析", async () => {
	const routes = new Map();
	const ctx = {
		webServer: {
			register(route) {
				routes.set(route.path, route);
				return () => routes.delete(route.path);
			},
			router: { unregister() {} },
		},
		get: () => ({ list: () => [{ id: "ws-1", path: "D:\\repo" }] }),
		logger: { warn() {} },
	};
	const dispose = registerSettingsRoutes(ctx);
	try {
		const route = routes.get("/api/local/dsh-archive-personal/open-in-explorer");
		assert.ok(route);

		const req = new EventEmitter();
		req.method = "POST";
		req.socket = { remoteAddress: "127.0.0.1" };
		req.headers = {
			host: "localhost",
			"sec-fetch-site": "same-origin",
			"x-local-archive-settings": "1",
			"content-type": "application/json",
		};
		let statusCode = 0;
		let responseText = "";
		const res = {
			writeHead(code) { statusCode = code; },
			end(body = "") { responseText = String(body); },
		};

		const handling = route.handler(req, res);
		// 第一块是合法授权路径 JSON，第二块把总长度推过 64 KiB：旧实现会丢弃后续块并误放行，新实现必须严格拒绝
		req.emit("data", Buffer.from('{"path":"D:\\\\repo"}'));
		req.emit("data", Buffer.from(" ".repeat(70 * 1024)));
		req.emit("end");
		await handling;

		assert.equal(statusCode, 400);
		assert.equal(JSON.parse(responseText).ok, false);
	} finally {
		dispose();
	}
});

test("v0.4.0 会话跨工作区移动对明文 .jsonl 执行影子改写与提交前首行 Header ID 校验", async () => {
	const root = mkdtempSync(join(tmpdir(), "dsh-move-jsonl-"));
	try {
		const srcProject = join(root, "ws-src");
		const dstProject = join(root, "ws-dst");
		const sessionsRoot = join(root, "sessions");
		mkdirSync(srcProject, { recursive: true });
		mkdirSync(dstProject, { recursive: true });
		mkdirSync(join(sessionsRoot, "--src--", "s-plain"), { recursive: true });
		const srcFile = join(sessionsRoot, "--src--", "s-plain", "session.v2.jsonl");
		// 写入合法明文 .jsonl 首行 header + 多条事件，验证明文迁移及首行校验完整跑通
		const header = { type: "session", id: "s-plain", cwd: srcProject, version: 2 };
		writeFileSync(
			srcFile,
			[
				JSON.stringify(header),
				JSON.stringify({ type: "user/message", seq: 0, text: "hello" }),
			].join("\n") + "\n",
			"utf8",
		);

		const wsSrc = {
			id: "ws-src",
			path: srcProject,
			sessionIds: ["s-plain"],
			async detachSession(id) { this.sessionIds = this.sessionIds.filter((x) => x !== id); },
		};
		const wsDst = {
			id: "ws-dst",
			path: dstProject,
			sessionIds: [],
			async attachSession(id) { this.sessionIds.push(id); },
		};
		const ctx = {
			workspaceRegistry: {
				list: () => [wsSrc, wsDst],
				readSessionHeader: async (id) => (id === "s-plain" ? header : undefined),
				sessionPaths: new Map([["s-plain", srcProject]]),
				headers: new Map([["s-plain", header]]),
				invalidSessionPaths: new Map(),
			},
			sessionProjectionCache: { coldSnapshot: async () => {} },
			sessions: { get: () => undefined, flush: async () => {}, store: new Map() },
			agents: { get: () => undefined, store: new Map() },
			sessionPersistence: {
				name: "session-persistence-jsonl",
				root: sessionsRoot,
				open: async () => ({ header, inheritedEventCount: 0, read: async () => ({ events: [] }), close: async () => {} }),
				locate: (h) => ({
					kind: "jsonl",
					path: join(sessionsRoot, h.cwd === dstProject ? "--dst--" : "--src--", "s-plain", "session.v2.jsonl"),
				}),
			},
		};
		const res = await moveSessionToWorkspace(ctx, "s-plain", "ws-dst");
		assert.equal(res.ok, true);
		assert.equal(res.moved, true);
		assert.deepEqual(wsDst.sessionIds, ["s-plain"]);
		assert.deepEqual(wsSrc.sessionIds, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("v0.4.0 后端冷会话 LRU 缓存、未归档/已归档分页预览、Markdown 导出与嵌套孤儿体积估算", async () => {
	const root = mkdtempSync(join(tmpdir(), "dsh-v040-host-"));
	try {
		const projDir = join(root, "proj-a");
		mkdirSync(projDir, { recursive: true });
		const canonicalProj = realpathSync.native(projDir);

		const sArchived = "session-00001-0000-0000-0000-000000000000";
		const sActive = "session-00002-0000-0000-0000-000000000000";
		const sLive = "session-00003-0000-0000-0000-000000000000";
		const sOrphan = "session-00004-0000-0000-0000-000000000000";

		const sessionsRoot = join(root, "sessions");
		const encodeSegment = (t) => t.replace(/[^A-Za-z0-9._-]/g, (ch) => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
		const projectSeg = `--${encodeSegment(canonicalProj.replace(/[\\/:]+/g, "-")).replace(/^-+/, "").slice(0, 251)}--`;
		const files = new Map();
		for (const id of [sArchived, sActive, sLive, sOrphan]) {
			const dir = join(sessionsRoot, projectSeg, encodeSegment(id));
			mkdirSync(join(dir, "nested", "artifacts"), { recursive: true });
			const logPath = join(dir, "session.jsonl.zstd");
			writeFileSync(logPath, "frame-data");
			if (id === sOrphan) {
				writeFileSync(join(dir, "nested", "artifacts", "output.bin"), Buffer.alloc(4096, 7));
			}
			files.set(id, logPath);
		}
		const spillRoot = join(root, "spill");
		const orphanSpillDir = sessionDir(spillRoot, sOrphan);
		mkdirSync(join(orphanSpillDir, "deep"), { recursive: true });
		writeFileSync(join(orphanSpillDir, "deep", "chunk.txt"), Buffer.alloc(2048, 9));

		const headers = [
			{ id: sArchived, title: "Archived Design Spec", cwd: canonicalProj, createdAt: "2026-10-01T10:00:00.000Z" },
			{ id: sActive, title: "Active Sprint Plan", cwd: canonicalProj, createdAt: "2026-10-02T10:00:00.000Z" },
			{ id: sLive, title: "Live Debugging", cwd: canonicalProj, createdAt: "2026-10-03T10:00:00.000Z" },
			{
				id: sOrphan,
				title: "Orphan Subagent",
				cwd: canonicalProj,
				origin: "subagent",
				parentSession: "missing-parent-session",
				createdAt: "2026-10-04T10:00:00.000Z",
			},
		];

		let openCalls = 0;
		let coldAnswer = "初始冷数据方案：采用 LRU 缓存加速正文搜索";
		const liveEvents = [
			{ seq: 0, type: "user/message", data: { role: "user", content: [{ type: "text", text: "检查实时流" }] } },
			{ seq: 1, type: "assistant/message", data: { message: { role: "assistant", content: [{ type: "text", text: "实时输出 v1" }] } } },
		];
		const liveSessionObj = {
			id: sLive,
			title: "Live Debugging",
			header: headers[2],
			events: liveEvents,
			snapshotEvents: () => liveEvents,
		};

		const globalState = {
			initialized: true,
			workspaceIds: ["ws-1"],
			archivedSessionIds: [sArchived],
			pinnedSessionIds: [],
		};
		const wsMap = new Map([
			["ws-1", {
				id: "ws-1",
				title: "Core Platform",
				path: canonicalProj,
				sessionIds: [sArchived, sActive, sLive],
				createdAt: "2026-10-01T00:00:00.000Z",
				updatedAt: "2026-10-05T00:00:00.000Z",
			}],
		]);
		const makeTable = (map) => ({
			get size() { return map.size; },
			get: (k) => map.get(k),
			has: (k) => map.has(k),
			keys: () => map.keys(),
			values: () => map.values(),
			entries: () => map.entries(),
			put: async (k, v) => { map.set(k, v); },
			delete: async (k) => { map.delete(k); },
			update: async (k, fn) => { const next = fn(map.get(k)); map.set(k, next); return next; },
		});
		const wsDomain = {
			table: () => makeTable(wsMap),
			global: { get: () => globalState, set: async (next) => { Object.assign(globalState, next); } },
			close() {},
		};
		const favState = { favoriteSessionIds: [] };
		const favDomain = {
			table: () => makeTable(new Map()),
			global: { get: () => favState, set: async (next) => { Object.assign(favState, next); } },
			close() {},
		};

		const persistence = {
			name: "session-persistence-jsonl",
			root: sessionsRoot,
			list: async () => headers.map((header) => ({ header })),
			stat: async (id) => (headers.some((h) => h.id === id) ? { id } : undefined),
			open: async (id) => {
				openCalls += 1;
				const header = headers.find((h) => h.id === id);
				const events = Array.from({ length: 16 }, (_, seq) =>
					seq % 2 === 0
						? { seq, type: "user/message", data: { role: "user", content: [{ type: "text", text: `问题 ${seq} (${id})` }] } }
						: { seq, type: "assistant/message", data: { message: { role: "assistant", content: [{ type: "text", text: `${coldAnswer} #${seq}` }] } } },
				);
				return {
					header,
					inheritedEventCount: 0,
					read: async () => ({ events }),
					close: async () => {},
				};
			},
			locate: (meta) => {
				const p = files.get(meta.id);
				if (!p) throw new Error(`missing ${meta.id}`);
				return { kind: "jsonl", path: p };
			},
		};

		const ctx = new Context();
		ctx.provide("storageDomain", { open: async (spec) => (spec.name === "archive_manager_favorites" ? favDomain : wsDomain) });
		ctx.provide("sessionPersistence", persistence);
		ctx.provide("sessionProjectionCache", { requireTable: () => ({ delete: async () => {} }) });
		ctx.provide("sessions", {
			get: (id) => (id === sLive ? liveSessionObj : undefined),
			list: () => [liveSessionObj],
			enter: () => () => {},
			announce() {},
			flush: async () => {},
			liveEntryFor: (s) => ({ session: s, id: s.id }),
			detachEntered() {},
		});
		ctx.provide("spillStore", { root: spillRoot });

		const registry = new ArchiveWorkspaceRegistry(ctx);
		await registry[Service.init]();

		// 1. 首次全文检索打开冷会话 sArchived 与 sActive 各一次
		const hit1 = await registry.searchSessionContent({ sessionIds: [sArchived, sActive], query: "LRU 缓存" });
		assert.equal(hit1.items.length, 2);
		assert.equal(hit1.items[0].hitCount, 8);
		assert.equal(openCalls, 2);

		// 2. 第二次换关键词检索同一批冷会话：完全命中内存 LRU，零磁盘反序列化！
		const hit2 = await registry.searchSessionContent({ sessionIds: [sArchived, sActive], query: "问题 14" });
		assert.equal(hit2.items.length, 2);
		assert.equal(openCalls, 2, "冷会话文件未变化时应复用内存提取结果");

		// 3. 文件 mtime 更新后自动失效并重新读取最新内容
		coldAnswer = "升级后新正文：支持多关键词流式预览";
		const bumpedTime = new Date(Date.now() + 5000);
		utimesSync(files.get(sActive), bumpedTime, bumpedTime);
		const hit3 = await registry.searchSessionContent({ sessionIds: [sActive], query: "流式预览" });
		assert.equal(hit3.items.length, 1);
		assert.equal(openCalls, 3, "底层日志文件时间戳变化后必须失效重读");

		// 4. 在线活跃会话不走冷缓存，实时反映新消息
		const liveHit1 = await registry.searchSessionContent({ sessionIds: [sLive], query: "v1" });
		assert.equal(liveHit1.items.length, 1);
		liveSessionObj.events.push({
			seq: 2,
			type: "assistant/message",
			data: { message: { role: "assistant", content: [{ type: "text", text: "实时输出 v2 新增内容" }] } },
		});
		const liveHit2 = await registry.searchSessionContent({ sessionIds: [sLive], query: "v2 新增" });
		assert.equal(liveHit2.items.length, 1);
		assert.equal(openCalls, 3, "在线会话直接读取内存对象，不触发冷打开");

		// 5. previewSession 同时支持未归档会话与已归档会话，并支持前后分页
		const unarchivedPreview = await registry.previewSession({ sessionId: sActive });
		assert.equal(unarchivedPreview.totalMessages, 16);
		assert.equal(unarchivedPreview.messages.length, 8);
		assert.equal(unarchivedPreview.hasEarlier, true);
		assert.equal(unarchivedPreview.hasLater, false);

		const olderPage = await registry.previewSession({
			sessionId: sActive,
			beforeSeq: unarchivedPreview.messages[0].seq,
		});
		assert.deepEqual(olderPage.messages.map((m) => m.seq), [0, 1, 2, 3, 4, 5, 6, 7]);
		assert.equal(olderPage.hasEarlier, false);
		assert.equal(olderPage.hasLater, true);

		// 6. exportSessionMarkdown 对已归档与未归档均输出完整 Markdown 与安全文件名
		const exported = await registry.exportSessionMarkdown({ sessionId: sArchived });
		assert.equal(exported.sessionId, sArchived);
		assert.equal(exported.messageCount, 16);
		assert.match(exported.filename, /^Archived-Design-Spec-.*\.md$/);
		assert.match(exported.markdown, /title: "Archived Design Spec"/);
		assert.match(exported.markdown, /archived: true/);

		// 7. 嵌套目录孤儿体积递归统计（4096 + 2048 + 日志文件 > 6144 bytes）
		const orphans = await registry.diagnoseOrphanSubagents();
		assert.equal(orphans.count, 1);
		assert.equal(orphans.items[0].sessionId, sOrphan);
		assert.ok(orphans.totalSizeBytes >= 6144, `应递归统计嵌套子目录体积，实际=${orphans.totalSizeBytes}`);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("v0.4.0 前端发现与整理 UI：多处高亮、预览向上/向下加载、Markdown 栏、闲置快捷预设与 8 语对齐", async () => {
	// 1. SSR 渲染验证多处 <mark>、分页按钮、工具栏动作及闲置天数预设芯片
	const discovery = createDiscoveryTools(React);
	const highlightHtml = renderToStaticMarkup(
		React.createElement(discovery.HighlightedText, {
			text: "First needle and second NEEDLE in one line",
			query: "needle",
		}),
	);
	assert.equal((highlightHtml.match(/<mark>/g) ?? []).length, 2);

	const previewHtml = renderToStaticMarkup(
		React.createElement(discovery.PreviewContent, {
			t: (key, params) => `${key}${params ? JSON.stringify(params) : ""}`,
			onCopyMarkdown: () => {},
			onExportMarkdown: () => {},
			preview: {
				target: { session: { id: "s1", title: "Demo" }, query: "needle" },
				status: "ready",
				loadingMore: null,
				error: null,
				retry() {},
				loadEarlier() {},
				loadLater() {},
				value: {
					sessionId: "s1",
					totalMessages: 24,
					hasEarlier: true,
					hasLater: true,
					messages: [
						{ seq: 4, role: "user", text: "Find needle one and needle two", truncated: false },
						{ seq: 5, role: "assistant", text: "Found needle three", truncated: false },
					],
				},
			},
		}),
	);
	assert.match(previewHtml, /dsham_previewToolbar/);
	assert.match(previewHtml, /dsham_previewPager/);
	assert.match(previewHtml, /discovery\.loadEarlier/);
	assert.match(previewHtml, /discovery\.loadLater/);
	assert.match(previewHtml, /discovery\.copyMarkdown/);
	assert.match(previewHtml, /discovery\.exportMarkdown/);
	assert.match(previewHtml, /discovery\.matchNav\{&quot;current&quot;:1,&quot;total&quot;:3\}/);

	let pickedDays = null;
	const OrganizerPanel = createOrganizerPanel(React);
	const organizerTree = OrganizerPanel({
		placement: "tools",
		t: (k) => k,
		archived: false,
		busy: false,
		ready: true,
		days: "30",
		onDays: (d) => { pickedDays = d; },
		count: 5,
		onPreview() {},
		progress: null,
		result: null,
		onRetry() {},
		undoCount: 0,
		onUndo() {},
		onReload() {},
	});
	const organizerHtml = renderToStaticMarkup(React.createElement(() => organizerTree));
	assert.match(organizerHtml, /7d/);
	assert.match(organizerHtml, /14d/);
	assert.match(organizerHtml, /30d/);
	assert.match(organizerHtml, /90d/);
	const walk = (node) =>
		Array.isArray(node)
			? node.flatMap(walk)
			: node?.props
				? [node, ...walk(node.props.children)]
				: [];
	const chip7 = walk(organizerTree).find((n) => n.props?.className === "dsham_idleChip" && n.props?.children === "7d");
	assert.ok(chip7);
	chip7.props.onClick();
	assert.equal(pickedDays, "7");

	// 2. Hook 异步分页行为：loadEarlier 前置拼接、loadLater 后置追加且不闪烁主状态
	const slots = [];
	let cursor = 0;
	let effects = [];
	const hookReact = {
		useState(initial) {
			const i = cursor++;
			slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
			return [
				slots[i].value,
				(next) => { slots[i].value = typeof next === "function" ? next(slots[i].value) : next; },
			];
		},
		useEffect(fn, deps) {
			const i = cursor++;
			const prev = slots[i];
			if (!prev || deps.some((v, j) => !Object.is(v, prev.deps[j]))) {
				effects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
			}
		},
		useRef(initial) { const i = cursor++; return (slots[i] ??= { current: initial }); },
		useMemo(fn, deps) {
			const i = cursor++;
			if (!slots[i] || deps.some((v, j) => !Object.is(v, slots[i].deps[j]))) slots[i] = { deps, value: fn() };
			return slots[i].value;
		},
		createElement: React.createElement,
	};
	const tools = createDiscoveryTools(hookReact);
	// 验证 discovery 8 门语言词典键集合完全一致
	const localeEntries = Object.entries({
		zh: discoveryZh,
		en: discoveryEn,
		ru: discoveryRu,
		ja: discoveryJa,
		es: discoveryEs,
		fr: discoveryFr,
		de: discoveryDe,
		pt: discoveryPt,
	});
	assert.equal(localeEntries.length, 8);
	const zhKeys = Object.keys(discoveryZh).sort();
	for (const [lang, dict] of localeEntries) {
		assert.deepEqual(Object.keys(dict).sort(), zhKeys, `discovery.${lang} 词条键必须与 zh 严格一致`);
	}

	const calls = [];
	const previewApi = async (input) => {
		calls.push(input);
		if (input.beforeSeq !== undefined) {
			return {
				sessionId: input.sessionId,
				messages: [{ seq: 1, role: "user", text: "Older", truncated: false }],
				hasEarlier: false,
				hasLater: true,
				totalMessages: 3,
			};
		}
		if (input.afterSeq !== undefined) {
			return {
				sessionId: input.sessionId,
				messages: [{ seq: 3, role: "assistant", text: "Newer", truncated: false }],
				hasEarlier: true,
				hasLater: false,
				totalMessages: 3,
			};
		}
		return {
			sessionId: input.sessionId,
			messages: [{ seq: 2, role: "assistant", text: "Middle", truncated: false }],
			hasEarlier: true,
			hasLater: true,
			totalMessages: 3,
		};
	};
	const renderPreview = () => {
		cursor = 0;
		const out = tools.useArchivePreview(previewApi, ["s1"]);
		const pending = effects;
		effects = [];
		pending.forEach((fn) => fn());
		return out;
	};
	const tick = () => new Promise((r) => setImmediate(r));
	try {
		renderPreview().open({ id: "s1" }, "");
		renderPreview();
		await tick();
		let state = renderPreview();
		assert.deepEqual(state.value.messages.map((m) => m.seq), [2]);

		state.loadEarlier();
		state = renderPreview();
		assert.equal(state.status, "ready", "增量翻页保持 ready，不清空已有对话");
		await tick();
		state = renderPreview();
		assert.deepEqual(state.value.messages.map((m) => m.seq), [1, 2]);
		assert.equal(state.value.hasEarlier, false);

		state.loadLater();
		renderPreview();
		await tick();
		state = renderPreview();
		assert.deepEqual(state.value.messages.map((m) => m.seq), [1, 2, 3]);
		assert.equal(state.value.hasLater, false);
	} finally {
		slots.forEach((s) => s.cleanup?.());
	}
});
