// 使用真实 Cordis、官方工作区插件和插槽服务验证组合与卸载（DSH 0.4+）。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import { loadClientStore } from "./helpers/client-store.mjs";
import { allowArchivedNavigation, currentSessionId } from "../src/shared/experience.ts";

const require = createRequire(import.meta.url);
const statics = {};
for (const id of ["react", "react/jsx-runtime", "react-dom", "react-dom/client", "@deepseek-ai/cordis", "@deepseek-ai/dsh-client-ui-slots"]) {
	statics[id] = await import(id);
}
const store = await loadClientStore();
statics[store.id] = store.exports;
statics["@deepseek-ai/dsh-client-ui-primitives"] = new Proxy({}, { get: () => () => null });
globalThis.window = globalThis;
if (globalThis.localStorage === undefined) {
	const memory = new Map();
	globalThis.localStorage = {
		getItem: (key) => (memory.has(key) ? memory.get(key) : null),
		setItem: (key, value) => { memory.set(String(key), String(value)); },
		removeItem: (key) => { memory.delete(String(key)); },
		clear: () => memory.clear(),
	};
}
globalThis.document = {
	body: null,
	querySelector: () => ({}),
	createElement: () => ({ dataset: {}, style: {} }),
	head: { appendChild() {} },
};
const factories = new Map();
window.__ModuleLoader__ = { load: ({ id, factory }) => factories.set(id, factory) };

async function load(id, path = join(dirname(require.resolve(`${id}/package.json`)), "lib", "client.js")) {
	await import(pathToFileURL(path).href);
	return factories.get(id)((name) => {
		const bare = name.endsWith("/client") ? name.slice(0, -7) : name;
		if (statics[name]) return statics[name];
		if (statics[bare]) return statics[bare];
		throw new Error(`缺少静态模块 ${name}`);
	});
}

const slotsClientPath = join(dirname(require.resolve("@deepseek-ai/dsh-client-ui-slots/package.json")), "lib", "client.js");
if (existsSync(slotsClientPath)) statics["@deepseek-ai/dsh-client-ui-slots"] = await load("@deepseek-ai/dsh-client-ui-slots");
const renderer = await load("@deepseek-ai/dsh-client-ui-renderer");
const SlotRegistry = renderer.SlotRegistry ?? store.exports.SlotRegistry;
const official = await load("@deepseek-ai/dsh-client-ui-workspace");
const archive = await load("@local/dsh-archive-personal", fileURLToPath(new URL("../lib/client.js", import.meta.url)));
const tick = () => new Promise((resolve) => setImmediate(resolve));
const source = (state) => ({ getSnapshot: () => state, subscribe: () => () => {} });

const provideShortcuts = (root) => {
	root.provide("shortcuts", { register: () => () => {}, catalog: source([]) });
	if (root.get("remoteAccess") === undefined) {
		root.provide("remoteAccess", { source: () => undefined });
	}
	if (root.get("contextMenus") === undefined) {
		root.provide("contextMenus", { register: () => () => {}, open: () => {}, close: () => {} });
	}
	if (root.get("uiSession") === undefined) {
		const sessionStatus = { get: () => undefined, ...source({ phase: "ready", byId: {}, order: [] }) };
		root.provide("uiSession", { ...sessionStatus, sessionStatus });
		root.provide("uiSession.sessionStatus", sessionStatus);
	}
};

const installedWorkspaceVersion = JSON.parse(
	await readFile(require.resolve("@deepseek-ai/dsh-client-ui-workspace/package.json"), "utf8"),
).version;
const HOST_GENERATION_03_PLUS = /^0\.[34]\./.test(process.env.DSH_ARCHIVE_TEST_HOST_VERSION ?? installedWorkspaceVersion ?? "");

test("真实官方导航监听器：显式查看归档不再被清空，切换和卸载恢复默认策略", { skip: HOST_GENERATION_03_PLUS ? "官方 0.3/0.4 客户端要求真实 uiSession 存储实例，归档导航守卫由 archive-experience.test.mjs 覆盖" : false }, async (t) => {
	const observable = (state) => {
		const listeners = new Set();
		return { getSnapshot: () => state, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, update(next) { state = next; for (const fn of listeners) fn(); } };
	};
	const root = new Context();
	new SlotRegistry(root);
	root.provide("locale", { register: () => () => {}, bind: () => (key) => key });
	const list = observable({ phase: "ready", ids: ["old", "normal"], byId: { old: { id: "old", retainedBy: {} }, normal: { id: "normal", retainedBy: {} } }, current: "normal" });
	const sessions = { list, open(id) { list.update({ ...list.getSnapshot(), current: id }); }, clear() { list.update({ ...list.getSnapshot(), current: undefined }); }, subagentAddress() {}, refreshSubagents() {} };
	const workspaces = { list: observable({ phase: "ready", items: [], archivedSessionIds: ["old"] }) };
	root.provide("sessions", sessions);
	root.provide("workspaces", workspaces);
	root.provide("remote", {});
	root.provide("remote.directoryPicker", {});
	root.provide("connection", {});
	root.provide("typert", {});
	root.provide("layout", { beginNavigation: () => new AbortController().signal, selectPanel() {} });
	provideShortcuts(root);
	const stock = root.plugin(official, { recentViewLimit: source(20) });
	await stock;
	const navigation = root.get("uiWorkspace");
	if (typeof navigation?.openSession !== "function") { await stock.dispose(); t.skip("此宿主无会话打开接口"); return; }
	const guard = allowArchivedNavigation(navigation, sessions, workspaces);
	try {
		guard.open("old");
		assert.equal(currentSessionId(list.getSnapshot()), "old");
	} finally {
		guard.dispose();
		await stock.dispose();
	}
});

test("已废弃的旧侧栏样式与注入函数已被彻底清理", () => {
	const client = factories.get("@local/dsh-archive-personal")((id) => {
		if (statics[id]) return statics[id];
		const bare = id.endsWith("/client") ? id.slice(0, -7) : id;
		if (statics[bare]) return statics[bare];
		throw new Error(`缺少静态模块 ${id}`);
	});
	assert.equal(typeof client.__test.ensureLegacyWorkspaceCss, "undefined", "新版不再暴露 ensureLegacyWorkspaceCss");
});

test("安装补丁保持官方 ui-workspace 启用并仅声明个人插件条目", async () => {
	const patch = await readFile(new URL("../cordis.patch.yml", import.meta.url), "utf8");
	assert.doesNotMatch(patch, /id: ui-workspace\s+disabled: true/);
	assert.doesNotMatch(patch, /id: ui-settings-unarchive-sessions/);
	assert.doesNotMatch(patch, /id: workspace\s+disabled: true/);
	assert.doesNotMatch(patch, /id: session-projection-cache\s+disabled: true/);
	assert.doesNotMatch(patch, /id: archive-manager-host/);
	assert.match(patch, /id: ui-workspace-archive-personal/);
});

for (const archiveFirst of [false, true]) {
	test(`官方选择器和导航保持唯一，侧栏覆盖可恢复（归档先加载=${archiveFirst}）`, async () => {
		const root = new Context();
		const slots = new SlotRegistry(root);
		const dictionaries = new Set();
		root.provide("locale", {
			register(ns) { assert.ok(!dictionaries.has(ns), `字典重复 ${ns}`); dictionaries.add(ns); return () => dictionaries.delete(ns); },
			bind: () => (key) => key,
		});
		const opened = [];
		root.provide("sessions", {
			list: source({ phase: "ready", ids: [], byId: {}, current: "existing" }),
			open: (id) => opened.push(id),
			create: async () => "new-session",
			retain(id) {
				const sessionId = typeof id === "string" ? id : id.sessionId;
				opened.push(sessionId);
				return { sessionId, release() {} };
			},
			subagentAddress() {},
			refreshSubagents() {},
		});
		root.provide("workspaces", {
			list: source({ phase: "ready", items: [{ workspaceId: "w1", defaultEnvironmentId: "env1", path: "C:\\project", sessionIds: [] }], archivedSessionIds: [] }),
			environments: source([{ environmentId: "env1", resources: [{ kind: "dir", path: "C:\\project" }], createdAt: "", updatedAt: "" }]),
		});
		root.provide("remote", { $mount: async () => () => {} });
		root.provide("remote.directoryPicker", {});
		root.provide("connection", {});
		root.provide("typert", {});
		root.provide("layout", { beginNavigation: () => new AbortController().signal, selectPanel() {} });
		provideShortcuts(root);
		const declare = () => slots.register({
			name: "root",
			children: {
				"sidebar.workspaces": { kind: "single", scope: "root" },
				"conversation.hero.workspace": { kind: "single", scope: "root" },
				"settings.section": { kind: "list", scope: "root" },
			},
		}, () => null);
		let disposeRoot = declare();
		let stock;
		let custom;
		try {
			if (archiveFirst) custom = root.plugin(archive);
			stock = root.plugin(official, { recentViewLimit: source(20) });
			await stock;
			const navigation = root.get("uiWorkspace");
			if (navigation) navigation.archiveCompositionMarker = "official-instance";
			const picker = slots.entries("conversation.hero.workspace")[0];
			const stockSidebar = slots.entries("sidebar.workspaces").find((entry) => (entry.options.priority ?? 0) === 0);
			if (!custom) custom = root.plugin(archive);
			await custom;
			await tick();
			assert.equal(slots.entries("sidebar.workspaces").length, 1);
			assert.equal(slots.entries("sidebar.workspaces")[0].component, stockSidebar.component);
			assert.deepEqual(slots.entries("conversation.hero.workspace"), [picker]);
			assert.equal(root.get("uiWorkspace")?.archiveCompositionMarker, navigation ? "official-instance" : undefined);
			if (typeof navigation?.openWorkspace === "function") {
				const draft = [];
				await navigation.openWorkspace("w1", (id) => draft.push(id));
				assert.deepEqual(draft, ["new-session"]);
				assert.ok(opened.includes("new-session"));
			}
			disposeRoot();
			disposeRoot = declare();
			await tick();
			assert.equal(slots.entries("sidebar.workspaces").length, 1);
			assert.equal(slots.entries("conversation.hero.workspace").length, 1);
			await custom.dispose();
			assert.equal(slots.entries("sidebar.workspaces").length, 1);
			assert.equal(slots.entries("sidebar.workspaces")[0].component, stockSidebar.component);
			assert.equal(root.get("uiWorkspace")?.archiveCompositionMarker, navigation ? "official-instance" : undefined);
			assert.ok(dictionaries.has("workspace"));
			await stock.dispose();
			assert.equal(root.get("uiWorkspace"), undefined);
		} finally {
			await custom?.dispose();
			await stock?.dispose();
			disposeRoot();
		}
	});
}

for (const codexFirst of [false, true]) {
	test(`Codex 侧栏保留组件与交互，卸载后恢复归档侧栏（Codex 先加载=${codexFirst}）`, async () => {
		const root = new Context();
		const slots = new SlotRegistry(root);
		root.provide("locale", { register: () => () => {}, bind: () => (key) => key });
		root.provide("sessions", { list: source({ phase: "ready", ids: [], byId: {} }) });
		root.provide("workspaces", { list: source({ phase: "ready", items: [], archivedSessionIds: [] }) });
		root.provide("remote", { $mount: async () => () => {} });
		root.provide("remote.directoryPicker", {});
		root.provide("connection", {});
		root.provide("typert", {});
		root.provide("layout", { beginNavigation: () => new AbortController().signal, selectPanel() {} });
		provideShortcuts(root);
		const disposeRoot = slots.register({
			name: "root",
			children: {
				"sidebar.workspaces": { kind: "single", scope: "root" },
				"conversation.hero.workspace": { kind: "single", scope: "root" },
				"settings.section": { kind: "list", scope: "root" },
			},
		}, () => null);
		const CodexSidebar = () => null;
		const opened = [];
		const inject = () => ({ openSession: (id) => opened.push(id) });
		const mountCodex = () => slots.register({ name: "sidebar.workspaces", priority: -1, inject }, CodexSidebar);
		let disposeCodex;
		let stock;
		let custom;
		try {
			stock = root.plugin(official, { recentViewLimit: source(20) });
			await stock;
			if (codexFirst) disposeCodex = mountCodex();
			custom = root.plugin(archive);
			await custom;
			await tick();
			if (!disposeCodex) disposeCodex = mountCodex();
			const winner = slots.entries("sidebar.workspaces")[0];
			assert.equal(winner.component, CodexSidebar, "归档插件不能抢占 Codex 工作区列表");
			assert.equal(winner.inject, inject);
			winner.inject().openSession("existing-session");
			assert.deepEqual(opened, ["existing-session"]);
			assert.ok(slots.entries("settings.section").some((entry) => entry.options.id === "archive-manager"));
			disposeCodex();
			disposeCodex = undefined;
			assert.equal(slots.entries("sidebar.workspaces")[0].component.name, "WorkspaceBrowser");
			disposeCodex = mountCodex();
			await custom.dispose();
			assert.equal(slots.entries("sidebar.workspaces")[0].component, CodexSidebar);
		} finally {
			disposeCodex?.();
			await custom?.dispose();
			await stock?.dispose();
			disposeRoot();
		}
	});
}
