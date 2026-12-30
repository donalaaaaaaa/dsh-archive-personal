import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import React from "react";
import { Context, resolveConfig } from "@deepseek-ai/cordis";
import {
	ARCHIVE_MANAGER_SETTINGS_NAMESPACE,
	DEFAULT_ARCHIVE_TOOLS_ENABLED,
	DEFAULT_AUTO_CHECK_UPDATES,
	DEFAULT_ENTRY_LOCATION,
	DEFAULT_FAVORITE_STAR_MODE,
	ENTRY_LOCATIONS,
	FAVORITE_STAR_MODES,
	normalizeArchiveManagerSettings,
	normalizeEntryLocation,
} from "../src/shared/settings.ts";
import {
	apply as applyPlugin,
	Config as HostConfig,
	OPEN_IN_EXPLORER_ENDPOINT,
	PLUGIN_UPDATE_ENDPOINT,
} from "../src/host/index.ts";

test("入口位置配置：DSH 0.4 原生 Config schema、默认策略、settings auto:false 与精简路由", async () => {
	assert.equal(ARCHIVE_MANAGER_SETTINGS_NAMESPACE, "ui-workspace-archive-personal");
	assert.equal(DEFAULT_ENTRY_LOCATION, "settings");
	assert.equal(DEFAULT_FAVORITE_STAR_MODE, "all");
	assert.equal(DEFAULT_ARCHIVE_TOOLS_ENABLED, true);
	assert.equal(DEFAULT_AUTO_CHECK_UPDATES, true);
	assert.deepEqual(ENTRY_LOCATIONS, ["both", "sidebar", "settings"]);
	assert.deepEqual(FAVORITE_STAR_MODES, ["all", "favorites", "none"]);

	assert.equal(normalizeEntryLocation("both"), "both");
	assert.equal(normalizeEntryLocation("sidebar"), "sidebar");
	assert.equal(normalizeEntryLocation("settings"), "settings");
	assert.equal(normalizeEntryLocation("none"), "settings");
	assert.equal(normalizeEntryLocation(undefined), "settings");
	assert.deepEqual(
		normalizeArchiveManagerSettings({ entryLocation: "sidebar", sidebarFavoriteStar: "favorites", archiveToolsEnabled: false, autoCheckUpdates: false }),
		{ entryLocation: "sidebar", sidebarFavoriteStar: "favorites", archiveToolsEnabled: false, autoCheckUpdates: false },
	);

	assert.ok(HostConfig, "src/host/index.ts 必须导出运行时 Config schema");
	assert.equal(HostConfig.dict.entryLocation.meta.volatile, true, "entryLocation 必须声明为 volatile");
	assert.equal(HostConfig.dict.sidebarFavoriteStar.meta.volatile, true, "sidebarFavoriteStar 必须声明为 volatile");
	assert.equal(HostConfig.dict.archiveToolsEnabled.meta.volatile, true, "archiveToolsEnabled 必须声明为 volatile");
	assert.equal(HostConfig.dict.autoCheckUpdates.meta.volatile, true, "autoCheckUpdates 必须声明为 volatile");

	const defaults = resolveConfig({ Config: HostConfig }, {});
	assert.equal(defaults.entryLocation.get(), "settings");
	assert.equal(defaults.sidebarFavoriteStar.get(), "all");
	assert.equal(defaults.archiveToolsEnabled.get(), true);
	assert.equal(defaults.autoCheckUpdates.get(), true);

	for (const loc of ["both", "sidebar", "settings"]) {
		const resolved = resolveConfig({ Config: HostConfig }, { entryLocation: loc });
		assert.equal(resolved.entryLocation.get(), loc);
	}
	assert.throws(() => resolveConfig({ Config: HostConfig }, { entryLocation: "none" }), "非法 entryLocation 必须被宿主 schema 拒绝");

	const temporary = await mkdtemp(join(tmpdir(), "dsh-archive-native-settings-"));
	const previousDshHome = process.env.DSH_HOME;
	process.env.DSH_HOME = temporary;
	try {
		const exactRoutes = new Map();
		const configureCalls = [];
		const ctx = new Context();
		ctx.provide("webServer", {
			register(val) {
				if (val.kind === "exact") exactRoutes.set(val.path, val);
				return () => { exactRoutes.delete(val.path); };
			},
		});
		ctx.provide("workspaceRegistry", { list: () => [] });
		ctx.provide("sessionPersistence", {});
		ctx.provide("typert", { register() { return () => {}; } });
		ctx.provide("settings", {
			configure(policy, owner) {
				configureCalls.push({ policy, owner });
				return () => {};
			},
		});

		const fiber = ctx.plugin({ Config: HostConfig, apply: applyPlugin });
		await fiber;
		assert.equal(exactRoutes.has("/api/local/dsh-archive-personal/sidebar-entry"), false, "不再注册旧 sidebar-entry HTTP 路由");
		assert.equal(exactRoutes.has("/api/local/dsh-archive-personal/sidebar-favorite-star"), false, "不再注册旧 sidebar-favorite-star HTTP 路由");
		assert.equal(exactRoutes.has(OPEN_IN_EXPLORER_ENDPOINT), true, "保留 open-in-explorer 路由");
		assert.equal(exactRoutes.has(PLUGIN_UPDATE_ENDPOINT), true, "保留 plugin-update 路由");
		assert.equal(configureCalls.length, 1, "必须向 settings 服务声明页面策略");
		assert.deepEqual(configureCalls[0].policy, { auto: false }, "必须设置 auto: false 关闭重复自动生成页面");
		assert.equal(configureCalls[0].owner, fiber.ctx.fiber, "策略归属插件自身 fiber");
		await fiber.dispose();
	} finally {
		if (previousDshHome === undefined) delete process.env.DSH_HOME;
		else process.env.DSH_HOME = previousDshHome;
		await rm(temporary, { recursive: true, force: true }).catch(() => {});
	}
});

function createMockConfigForm(
	initial = { entryLocation: "settings", sidebarFavoriteStar: "all", archiveToolsEnabled: true, autoCheckUpdates: true },
	options = {},
) {
	let snapshot = {
		status: options.status ?? "ready",
		value: options.status === "unavailable" || options.status === "loading" ? undefined : { ...initial },
		base: undefined,
		user: {},
		revision: 0,
		writable: options.writable ?? true,
	};
	const listeners = new Set();
	const setCalls = [];
	const emit = () => { for (const fn of [...listeners]) fn(); };
	const form = {
		getSnapshot: () => snapshot,
		subscribe(fn) {
			listeners.add(fn);
			return () => { listeners.delete(fn); };
		},
		async set(field, value) {
			setCalls.push({ field, value });
			if (typeof options.onSet === "function") {
				const res = await options.onSet(field, value, snapshot);
				if (res === false) return false;
			}
			snapshot = {
				...snapshot,
				status: "ready",
				value: { ...(snapshot.value ?? initial), [field]: value },
				revision: (snapshot.revision ?? 0) + 1,
			};
			emit();
			return true;
		},
		async unset(field) {
			const defaults = { entryLocation: "settings", sidebarFavoriteStar: "all", archiveToolsEnabled: true, autoCheckUpdates: true };
			return form.set(field, defaults[field]);
		},
		async mutate(ops) {
			for (const op of ops) {
				if (op.op === "set" && op.path.length === 1) {
					const ok = await form.set(op.path[0], op.value);
					if (!ok) return false;
				}
			}
			return true;
		},
		pushHostUpdate(next) {
			snapshot = { ...snapshot, ...next };
			emit();
		},
		setCalls,
	};
	const forms = {
		get(ns) {
			if (ns !== ARCHIVE_MANAGER_SETTINGS_NAMESPACE) throw new Error(`unexpected namespace: ${ns}`);
			return form;
		},
	};
	return { form, forms };
}

async function loadClientBundle() {
	let definition;
	new Function("window", await readFile(new URL("../lib/client.js", import.meta.url), "utf8"))({
		__ModuleLoader__: { load(value) { definition = value; } },
	});
	return definition.factory((id) => {
		if (id === "react") return React;
		if (id === "react/jsx-runtime") return { jsx: React.createElement, jsxs: React.createElement, Fragment: React.Fragment };
		if (id.startsWith("react-dom")) return { createPortal: (node) => node };
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return {
				Button: (props) => React.createElement("button", props, props.children),
				Input: (props) => React.createElement("input", props),
				Modal: () => null,
				SegmentedControl: (props) => React.createElement("div", props),
				Switch: (props) => React.createElement("input", { type: "checkbox", checked: props.checked, onChange: (e) => props.onChange(e.target.checked) }),
				IconArchiveOutlineMedium: () => null,
			};
		}
		return new Proxy({}, { get: () => function Dummy() { return null; } });
	});
}

test("客户端侧边栏入口与 bundle.config 原生 ConfigForm 全生命周期（含 archiveToolsEnabled / autoCheckUpdates）", async () => {
	const client = await loadClientBundle();
	const { setupSidebarEntry } = client.__test;
	assert.equal(typeof setupSidebarEntry, "function");

	const slotRegistrations = new Map();
	const slotInjections = new Map();
	let selectedPanel = "archived-sessions";
	let sidebarPanellistDisposer = () => {};
	let mainDisposer = () => {};
	const { form, forms } = createMockConfigForm();

	const mockCtx = {
		locale: { bind: () => (key) => key },
		get(name) { return name === "configForms" ? forms : undefined; },
		slots: {
			inject(name, fn) {
				slotInjections.set(name, () => {
					const res = fn();
					if (name === "sidebar.panellist") sidebarPanellistDisposer = typeof res === "function" ? res : () => {};
					if (name === "main") mainDisposer = typeof res === "function" ? res : () => {};
					return res;
				});
			},
			register(meta, component) {
				slotRegistrations.set(meta.name, { meta, component });
				return () => { slotRegistrations.delete(meta.name); };
			},
		},
		inject(deps, fn) {
			if (deps.includes("layout")) {
				fn({
					layout: {
						panelInfo: { getSnapshot: () => ({ activePanelId: selectedPanel }) },
						selectPanel: (id) => { selectedPanel = id; },
					},
				});
			}
			if (deps.includes("configForms")) return fn({ configForms: forms });
		},
	};

	const controller = setupSidebarEntry(mockCtx, {
		renderPanel: () => "panel-element",
		injectProps: () => ({ archiveSessions: () => {}, unarchiveSession: () => {}, deleteSession: () => {} }),
		ns: "archive-manager-workspace",
	});

	assert.equal(controller.isEnabled(), false);
	assert.equal(controller.isSupported(), false);
	slotInjections.get("sidebar.panellist")();
	slotInjections.get("main")();
	assert.equal(controller.isSupported(), true);
	assert.equal(slotRegistrations.has("sidebar.panellist"), false);
	assert.equal(slotRegistrations.has("main"), false);

	slotInjections.get("plugins.bundle.config")();
	assert.ok(slotRegistrations.has("plugins.bundle.config"));
	assert.equal(slotRegistrations.get("plugins.bundle.config").meta.key, "@local/dsh-archive-personal");

	await controller.setEnabled(true);
	assert.equal(controller.getLocation(), "both");
	assert.equal(controller.isSettingsSectionEnabled(), true);
	assert.deepEqual(form.setCalls.at(-1), { field: "entryLocation", value: "both" });
	assert.ok(slotRegistrations.has("main"));
	assert.equal(slotRegistrations.get("main").meta.key, "archived-sessions");
	assert.ok(slotRegistrations.has("sidebar.panellist"));
	assert.equal(slotRegistrations.get("sidebar.panellist").meta.order, 4);

	await controller.setLocation("sidebar");
	assert.equal(controller.getLocation(), "sidebar");
	assert.equal(controller.isSettingsSectionEnabled(), false);
	assert.ok(slotRegistrations.has("sidebar.panellist"));

	selectedPanel = "archived-sessions";
	await controller.setLocation("settings");
	assert.equal(controller.getLocation(), "settings");
	assert.equal(slotRegistrations.has("main"), false);
	assert.equal(slotRegistrations.has("sidebar.panellist"), false);
	assert.equal(selectedPanel, null, "关闭正在查看的面板时安全切回 null");

	// archiveToolsEnabled & autoCheckUpdates 写回原生 ConfigForm
	await controller.setArchiveToolsEnabled(false);
	assert.equal(controller.getArchiveToolsEnabled(), false);
	assert.deepEqual(form.setCalls.at(-1), { field: "archiveToolsEnabled", value: false });

	await controller.setAutoCheckUpdates(false);
	assert.equal(controller.getAutoCheckUpdates(), false);
	assert.deepEqual(form.setCalls.at(-1), { field: "autoCheckUpdates", value: false });

	// 宿主外部更新热同步
	form.pushHostUpdate({
		status: "ready",
		value: { entryLocation: "both", sidebarFavoriteStar: "favorites", archiveToolsEnabled: true, autoCheckUpdates: true },
		revision: 9,
	});
	assert.equal(controller.getLocation(), "both");
	assert.equal(controller.getSidebarFavoriteStarMode(), "favorites");
	assert.equal(controller.getArchiveToolsEnabled(), true);
	assert.equal(controller.getAutoCheckUpdates(), true);

	sidebarPanellistDisposer();
	mainDisposer();
	assert.equal(slotRegistrations.has("sidebar.panellist"), false);
	slotInjections.get("sidebar.panellist")();
	slotInjections.get("main")();
	assert.equal(slotRegistrations.has("sidebar.panellist"), true);

	controller.destroy();
});

test("客户端写入异常、宿主拒写、只读状态与真实 Cordis 延迟注入恢复", async () => {
	const client = await loadClientBundle();
	const { setupSidebarEntry } = client.__test;
	const slotHarness = { inject() { return () => {}; }, register() { return () => {}; } };

	// 1. 传输异常抛错 -> 回滚
	const throwingMock = createMockConfigForm(undefined, { onSet: async () => { throw new Error("Network error"); } });
	const throwingCtrl = setupSidebarEntry({
		locale: { bind: () => (k) => k },
		get: (n) => (n === "configForms" ? throwingMock.forms : undefined),
		slots: slotHarness,
	}, { renderPanel: () => null, ns: "archive-manager-workspace" });
	await assert.rejects(() => throwingCtrl.setLocation("sidebar"), /Network error/);
	assert.equal(throwingCtrl.getLocation(), "settings");
	throwingCtrl.destroy();

	// 2. 宿主拒写（返回 false）-> 回滚
	const refusedMock = createMockConfigForm(undefined, { onSet: async () => false });
	const refusedCtrl = setupSidebarEntry({
		locale: { bind: () => (k) => k },
		get: (n) => (n === "configForms" ? refusedMock.forms : undefined),
		slots: slotHarness,
	}, { renderPanel: () => null, ns: "archive-manager-workspace" });
	await assert.rejects(() => refusedCtrl.setLocation("both"), /rejected|refused|read-only|保存|失败/i);
	assert.equal(refusedCtrl.getLocation(), "settings");
	refusedCtrl.destroy();

	// 3. 只读状态禁止写入
	const readonlyMock = createMockConfigForm(undefined, { writable: false });
	const readonlyCtrl = setupSidebarEntry({
		locale: { bind: () => (k) => k },
		get: (n) => (n === "configForms" ? readonlyMock.forms : undefined),
		slots: slotHarness,
	}, { renderPanel: () => null, ns: "archive-manager-workspace" });
	await assert.rejects(() => readonlyCtrl.setLocation("sidebar"));
	await assert.rejects(() => readonlyCtrl.setSidebarFavoriteStarMode("none"));
	assert.equal(readonlyMock.form.setCalls.length, 0);
	readonlyCtrl.destroy();

	// 4. 真实 Cordis Context 延迟 provide 与卸载
	const rootCtx = new Context();
	rootCtx.provide("locale", { bind: () => (k) => k });
	rootCtx.provide("slots", slotHarness);
	const cordisCtrl = setupSidebarEntry(rootCtx, { renderPanel: () => null, ns: "archive-manager-workspace" });
	await assert.rejects(() => cordisCtrl.setLocation("both"));

	const realMock = createMockConfigForm({ entryLocation: "sidebar", sidebarFavoriteStar: "favorites", archiveToolsEnabled: false, autoCheckUpdates: true });
	const disposeProvide = rootCtx.provide("configForms", realMock.forms);
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(cordisCtrl.getLocation(), "sidebar");
	assert.equal(cordisCtrl.getSidebarFavoriteStarMode(), "favorites");
	assert.equal(cordisCtrl.getArchiveToolsEnabled(), false);

	await cordisCtrl.setLocation("both");
	assert.equal(realMock.form.setCalls.length, 1);
	disposeProvide();
	await new Promise((r) => setTimeout(r, 20));
	await assert.rejects(() => cordisCtrl.setLocation("settings"));
	cordisCtrl.destroy();

	// 5. 在途写防抖动
	let releaseWrite;
	const delayedMock = createMockConfigForm(undefined, {
		onSet: async () => { await new Promise((resolve) => { releaseWrite = resolve; }); return true; },
	});
	const debounceCtrl = setupSidebarEntry({
		locale: { bind: () => (k) => k },
		slots: slotHarness,
		get: (n) => (n === "configForms" ? delayedMock.forms : undefined),
	}, { renderPanel: () => null, ns: "archive-manager-workspace" });
	const p = debounceCtrl.setLocation("both");
	assert.equal(debounceCtrl.getLocation(), "both");
	delayedMock.form.pushHostUpdate({ status: "ready", value: { entryLocation: "settings", sidebarFavoriteStar: "all", archiveToolsEnabled: true, autoCheckUpdates: true } });
	assert.equal(debounceCtrl.getLocation(), "both", "在途写期间滞后快照不得拉回旧值");
	releaseWrite();
	await p;
	assert.equal(debounceCtrl.getLocation(), "both");
	debounceCtrl.destroy();
});

test("ArchiveBundleConfigCard 渲染错误提示、归档工具开关与更新检查入口", async () => {
	const client = await loadClientBundle();
	const { ArchiveBundleConfigCard } = client.__test;
	assert.equal(typeof ArchiveBundleConfigCard, "function");

	const el = ArchiveBundleConfigCard({
		t: (key) => key,
		location: "both",
		errorMessage: "入口保存失败",
		favoriteStarErrorMessage: "星标保存失败",
		onSidebarFavoriteStarModeChange: () => {},
		archiveToolsEnabled: true,
		archiveToolsErrorMessage: "工具开关失败",
		onToggleArchiveTools: () => {},
		autoCheckUpdates: true,
		onAutoCheckUpdatesChange: () => {},
		onCheckUpdates: () => {},
		updateInfo: { currentVersion: "1.0.0", latestVersion: "1.1.0", hasUpdate: true, releaseUrl: "https://github.com/donalaaaaaaa/dsh-archive-personal/releases/tag/v1.1.0" },
		onInstallUpdate: () => {},
	});
	const rows = el.props.children;
	assert.equal(rows.length, 4, "应渲染入口位置、收藏星标、归档工具开关、自动更新检查 4 行配置");
	assert.equal(rows[0].props.children[0].props.children[2].props.className, "dsham_bundle_error");
	assert.equal(rows[0].props.children[0].props.children[2].props.children, "入口保存失败");
	assert.equal(rows[1].props.children[0].props.children[2].props.children, "星标保存失败");
	assert.equal(rows[2].props.children[0].props.children[2].props.children, "工具开关失败");

	const src = await readFile(new URL("../src/client/sidebar-entry.ts", import.meta.url), "utf8");
	assert.match(src, /\.dsham_bundle_error\{[^}]*color:var\(--dsw-alias-state-error-primary/);
	assert.doesNotMatch(src, /dsw-alias-status-danger/);
});
