import test from "node:test";
import assert from "node:assert/strict";
import { Context } from "@deepseek-ai/cordis";
import {
	classifyCandidate,
	decodeCursor,
	encodeCursor,
	isAutomationSessionId,
	isExternalImSessionId,
	parseArchiveHistoryArgs,
	parseArchiveListArgs,
	parseArchiveRestoreArgs,
} from "../src/host/archive-policy.ts";
import { installArchiveTools, isEligibleArchiveAgent } from "../src/host/archive-tools.ts";
import { apply as applyHostIndex, Config as HostConfig } from "../src/host/index.ts";

test("archive-policy: 参数校验、分页游标往返与保护分类", () => {
	assert.equal(isExternalImSessionId("im:weixin:dm:1"), true);
	assert.equal(isExternalImSessionId("dsh-im-session-1"), true);
	assert.equal(isExternalImSessionId("normal-session"), false);
	assert.equal(isAutomationSessionId("dsh-automation-session-9"), true);
	assert.equal(isAutomationSessionId("normal-session"), false);

	const listReq = parseArchiveListArgs({ state: "idle", days: 14, limit: 10 });
	assert.equal(listReq.state, "idle");
	assert.equal(listReq.days, 14);
	assert.equal(listReq.limit, 10);
	assert.throws(() => parseArchiveListArgs({ state: "unknown" }));
	assert.throws(() => parseArchiveListArgs({ state: "idle", days: 0 }));

	const cursor = encodeCursor({ offset: 20, binding: "bind-1" });
	assert.equal(decodeCursor(cursor, "bind-1"), 20);
	assert.equal(decodeCursor(cursor, "bind-other"), null);
	assert.equal(decodeCursor("not-valid-base64!!!", "bind-1"), null);

	assert.equal(parseArchiveHistoryArgs({ limit: 5 }).limit, 5);
	assert.equal(parseArchiveRestoreArgs({ mode: "preview", batchId: "b-1" }).batchId, "b-1");
	assert.throws(() => parseArchiveRestoreArgs({ mode: "preview" }));

	const now = Date.parse("2026-10-01T00:00:00Z");
	const base = {
		sessionId: "s-old",
		workspaceId: "ws-1",
		inScope: true,
		ownershipUnique: true,
		workspaceHidden: false,
		isCurrent: false,
		isAutomation: false,
		delegationDepth: 0,
		blank: false,
		archived: false,
		protectionTrusted: true,
		pinned: false,
		favorite: false,
		running: false,
		runningSubagentCount: 0,
		pendingInteraction: false,
		open: false,
		cooldown: false,
		updatedAtTrusted: true,
		updatedAt: now - 40 * 86_400_000,
	};
	assert.deepEqual(classifyCandidate(base, { asOf: now, days: 30 }), { eligible: true });
	assert.deepEqual(classifyCandidate({ ...base, isCurrent: true }, { asOf: now, days: 30 }), { eligible: false, reason: "unsupported_origin" });
	assert.deepEqual(classifyCandidate({ ...base, favorite: true }, { asOf: now, days: 30 }), { eligible: false, reason: "favorite" });
	assert.deepEqual(classifyCandidate({ ...base, pinned: true }, { asOf: now, days: 30 }), { eligible: false, reason: "pinned" });
	assert.deepEqual(classifyCandidate({ ...base, running: true }, { asOf: now, days: 30 }), { eligible: false, reason: "running" });
	assert.deepEqual(classifyCandidate({ ...base, cooldown: true }, { asOf: now, days: 30 }), { eligible: false, reason: "cooldown" });
});

test("archive-tools: 工具作用域仅放行主会话/rewind/定时任务，严格排除子代理/side/IM/未知来源", () => {
	assert.equal(isEligibleArchiveAgent({ id: "main-1", session: { header: {} } }), true);
	assert.equal(isEligibleArchiveAgent({ id: "rewind-1", session: { header: { origin: "rewind" } } }), true);
	assert.equal(isEligibleArchiveAgent({ id: "dsh-automation-session-1", session: { header: {} } }), true);
	assert.equal(isEligibleArchiveAgent({ id: "sub-1", session: { header: { origin: "subagent" } } }), false);
	assert.equal(isEligibleArchiveAgent({ id: "side-1", session: { header: { origin: "side" } } }), false);
	assert.equal(isEligibleArchiveAgent({ id: "bg-1", session: { header: { origin: "unknown" } } }), false);
	assert.equal(isEligibleArchiveAgent({ id: "deep-1", session: { header: { delegationDepth: 1 } } }), false);
	assert.equal(isEligibleArchiveAgent({ id: "im:123", session: { header: {} } }), false);
	assert.equal(isEligibleArchiveAgent({ id: "dsh-im-session-1", session: { header: {} } }), false);
});

test("archive-tools: 注册 4 工具、防重复、半途异常回滚与逆序卸载", async () => {
	const ctx = new Context();
	const registered = new Map();
	const disposed = [];
	const makeAgent = (id, failAt) => ({
		id,
		session: { id, header: { cwd: "D:\\proj\\A" } },
		ctx: {
			effect(fn) {
				const cleanup = fn();
				return () => { cleanup?.(); };
			},
			tools: {
				register(def) {
					if (failAt && def.name === failAt) throw new Error(`DUPLICATE:${def.name}`);
					registered.set(`${id}:${def.name}`, def);
					return () => {
						disposed.push(`${id}:${def.name}`);
						registered.delete(`${id}:${def.name}`);
					};
				},
			},
		},
	});

	const agent1 = makeAgent("a1");
	const agentFail = makeAgent("a-fail", "archive_history");
	const subAgent = makeAgent("sub-1");
	subAgent.session.header.origin = "subagent";
	ctx.provide("agents", { list: () => [agent1, subAgent] });

	const fakeService = {
		resolveWorkspaceForSession: () => "ws-a",
		list: async () => ({ ok: true, state: "idle", items: [] }),
		archiveSessions: async () => ({ ok: true, batchId: "b1", status: "completed" }),
		history: async () => ({ ok: true, items: [], nextCursor: null }),
		restore: async () => ({ ok: true, restorableIds: [] }),
	};

	const dispose = installArchiveTools(ctx, fakeService);
	assert.deepEqual([...registered.keys()].sort(), [
		"a1:archive_history",
		"a1:archive_list",
		"a1:archive_restore",
		"a1:archive_sessions",
	]);

	ctx.emit("agent/created", { agent: agent1 });
	assert.equal(registered.size, 4);

	assert.throws(
		() => ctx.emit("agent/created", { agent: agentFail }),
		(err) => err instanceof AggregateError
			? err.errors.some((inner) => String(inner).includes("DUPLICATE:archive_history"))
			: String(err).includes("DUPLICATE:archive_history"),
	);
	assert.equal([...registered.keys()].filter((k) => k.startsWith("a-fail:")).length, 0);

	const listTool = registered.get("a1:archive_list");
	const res = await listTool.execute({ state: "idle" }, { agent: agent1, signal: new AbortController().signal });
	assert.equal(res.ok, true);
	assert.deepEqual(listTool.output.render({}, res), [{ type: "text", text: JSON.stringify(res) }]);

	dispose();
	assert.equal(registered.size, 0);
	assert.ok(disposed.includes("a1:archive_restore"));
	assert.ok(disposed.includes("a1:archive_list"));
});

test("host/index: archiveToolsEnabled 热切换立即挂载/卸载 4 个归档工具", async () => {
	const ctx = new Context();
	const registered = new Map();
	const agent = {
		id: "main-hot-toggle",
		session: { id: "main-hot-toggle", header: {} },
		ctx: {
			tools: {
				register(def) {
					registered.set(def.name, def);
					return () => { registered.delete(def.name); };
				},
			},
		},
	};
	ctx.provide("webServer", { register: () => () => {} });
	ctx.provide("workspaceRegistry", { list: () => [], unarchiveSession: async () => {}, requireState: () => ({ archivedSessionIds: [] }) });
	ctx.provide("sessionPersistence", { list: async () => [] });
	ctx.provide("typert", { register: () => () => {} });
	ctx.provide("settings", { configure: () => () => {} });
	ctx.provide("storageDomain", { open: async () => ({ table: () => ({ get: () => undefined, put: async () => {}, delete: async () => {}, entries: () => [].entries() }), global: { get: () => ({}), set: async () => {} }, close() {} }) });
	ctx.provide("agents", { list: () => [agent], get: () => agent });

	let enabledFlag = false;
	const fiber = ctx.plugin({ Config: HostConfig, apply: applyHostIndex }, { archiveToolsEnabled: false });
	await fiber;
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(registered.size, 0, "初始 archiveToolsEnabled=false 时不得注册工具");

	// 模拟宿主运行期切换 effectiveConfig 并广播 settings/document-updated
	enabledFlag = true;
	Object.defineProperty(fiber.ctx.fiber, "effectiveConfig", {
		value: { ...fiber.ctx.fiber.effectiveConfig, archiveToolsEnabled: { get: () => enabledFlag } },
		configurable: true,
	});
	ctx.emit("settings/document-updated", "ui-workspace-archive-personal");
	await new Promise((r) => setTimeout(r, 10));
	assert.deepEqual([...registered.keys()].sort(), ["archive_history", "archive_list", "archive_restore", "archive_sessions"]);

	enabledFlag = false;
	ctx.emit("app-boot/config-reload", {});
	await new Promise((r) => setTimeout(r, 10));
	assert.equal(registered.size, 0, "关闭开关后必须立即卸载 4 个工具");

	await fiber.dispose();
});
