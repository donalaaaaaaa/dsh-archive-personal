// Modified for DSH Personal Archive 0.1.0. See NOTICE.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { zh, en } from "../src/i18n.ts";

const readSrc = (rel) => readFile(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), "utf8");

test("归档入口注册在设置的连接器之后，并移除旧的视图选项入口", async () => {
  const client = await readSrc("client.ts");
  assert.match(client, /name: "settings\.section",[\s\S]*id: "archive-manager",[\s\S]*order: 45/);
  assert.match(client, /id: "archive-manager",[\s\S]*icon: "archive"/);
  assert.match(client, /ArchivedSessionsSection/);
  assert.doesNotMatch(client, /id: "show-archived"|viewOptions\.showArchived/);
});

test("设置菜单与页面大标题统一使用个人版标题", async () => {
  const [client, sidebar] = await Promise.all(["client.ts", "sidebar-entry.ts"].map(readSrc));
  assert.match(client, /label: \(\) => ctx\.locale\.bind\(NS\)\("archives\.title"\)/);
  assert.match(sidebar, /label: \(\) => ctx\.locale\.bind\(ns\)\("archives\.title"\)/);
  assert.equal(zh["archived.badge"], "归档会话");
  assert.equal(zh["archives.title"], "个人归档");
  assert.equal(en["archived.badge"], "Archived sessions");
  assert.equal(en["archives.title"], "Personal archive");
});

test("归档设置页保留筛选并移除重复的全量操作入口", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /dsham_settingsToolbar/);
  assert.match(panel, /contentEnabled \? "discovery\.searchPlaceholder"/);
  assert.match(panel, /"dsham_settingsFilter"/);
  assert.match(panel, /id=\{`\$\{prefix\}-sort-filter`\}/);
  assert.match(panel, /value: "updated", label: t\("archives\.sortUpdated"\)/);
  assert.match(panel, /value: "created", label: t\("archives\.sortCreated"\)/);
  assert.match(panel, /value: "alphabetical", label: t\("archives\.sortAlphabetical"\)/);
  assert.doesNotMatch(panel, /dsham_settingsRestoreAll|allBatchTarget|chatType === "all"/);
});

test("面板标题保持紧凑，上游项目出处可从插件文档查阅", async () => {
  const panel = await readSrc("archive-panel.tsx");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const header = panel.slice(panel.indexOf('className="dsham_settingsHeader"'), panel.indexOf('role="tabpanel"'));
  assert.match(header, /<h2>\{t\("archives\.title"\)\}<\/h2>/);
  assert.match(header, /SegmentedTabs/);
  assert.doesNotMatch(header, /window\.open|archives\.description|dsham_settingsHeaderCard/);
  assert.match(readme, /github\.com\/MichengAI\/dsh-archive-manager/);
});

test("归档设置页原型支持筛选内全选、跨项目选择与确认批量操作", async () => {
  const [client, panel, helpers] = await Promise.all(["client.ts", "archive-panel.tsx", "client-helpers.ts"].map(readSrc));
  assert.match(panel, /className="dsham_settingsSelection"/);
  assert.match(panel, /archives\.selectAllFiltered/);
  assert.match(panel, /toggleArchivedSelection/);
  assert.match(panel, /scope: "sessions", sessionIds: selectedSessionIds/);
  assert.match(panel, /archives\.restoreSelected/);
  assert.match(panel, /archives\.deleteSelectedTitle/);
  assert.match(helpers, /export const pruneArchivedSelection/);
  assert.match(helpers, /export const toggleArchivedSelection/);
  assert.match(client, /ArchivedSessionsSection/);
});

test("恢复和删除后刷新会话投影，使侧栏与宿主状态重新一致", async () => {
  const client = await readSrc("client.ts");
  assert.match(client, /const refreshSessionList = async \(\) =>/);
  assert.match(client, /restored archived sessions but session list refresh failed/);
  assert.match(client, /await unarchiveOne\(id\); await refreshSessionList\(\);/);
  assert.match(client, /unarchiveSessionsViaOfficial\(ctx\.workspaces,[\s\S]*refreshSessionList, unarchiveOne\)/);
  assert.match(client, /await registryCall\("deleteSession", id\); await refreshSessionList\(\);/);
  assert.match(client, /await registryCall\("deleteArchivedSessions", target\)[\s\S]*refreshError: await refreshSessionList\(\)/);
});

test("创建时间排序从宿主归档头部读取元数据，更新时间继续使用客户端摘要", async () => {
  const [client, panel, helpers] = await Promise.all(["client.ts", "archive-panel.tsx", "client-helpers.ts"].map(readSrc));
  assert.match(client, /registryCall\("archivedSessionMetadata"\)/);
  assert.match(panel, /Object\.fromEntries\(result\.items\.map/);
  assert.match(helpers, /sortBy === "created" \? \(createdAtById\[s\.id\] \?\? s\.createdAt\) : s\.updatedAt/);
  assert.match(panel, /archives\.sortArchived/);
  assert.match(panel, /sortArchivedGroups\(groups, sortBy, createdAtById, t/);
});

test("归档元数据请求不触发会话列表刷新", async () => {
  const client = await readSrc("client.ts");
  assert.match(client, /const archivedSessionMetadata = \(\) => registryCall\("archivedSessionMetadata"\);/);
  assert.doesNotMatch(client, /archivedSessionMetadata[\s\S]{0,80}refreshSessionList/);
});

test("归档设置页占满宿主内容区且下拉菜单不强制宿主主题", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(styles, /\.dsham_settings\{[^}]*width:100%/);
  assert.doesNotMatch(styles, /\.dsham_settings\{[^}]*max-width:760px|\.dsham_settingsFilter\{color-scheme:/);
  assert.doesNotMatch(panel, /AntdProvider/);
  assert.match(panel, /SegmentedTabs/);
});

test("单条删除与批量删除分别调用宿主单会话和作用域接口", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /await deleteSession\(deleteTarget\.session\.id\)/);
  assert.match(panel, /await deleteArchivedSessions\(target\)/);
  assert.doesNotMatch(panel, /executeBatch\("delete"|collectSessionAndDescendantIds|collectArchivedDeleteAllIds/);
});

test("批量删除反馈区分真正删除与陈旧归档记录清理", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /archivedDeleteFeedback\(result, t\)/);
  assert.ok(zh["archives.deleteSkipped"] && en["archives.deleteSkipped"]);
  assert.doesNotMatch(panel, /deletedSessionIds\.length \+ result\.skippedSessionIds\.length/);
});

test("单条恢复按会话阻止重复提交，并在请求结束后释放", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /unarchivingRef\.current\.has\(sessionId\)/);
  assert.match(panel, /unarchivingRef\.current\.add\(sessionId\)/);
  assert.match(panel, /unarchivingRef\.current\.delete\(sessionId\)/);
  assert.match(panel, /const rowBusy = busy \|\| unarchivingIds\.has\(session\.id\)/);
});

test("删除文案中英键齐全，并统一使用子代理用语", async () => {
  const helpers = await readSrc("client-helpers.ts");
  assert.equal(zh["deleteSession.unknown"], "会话已不存在或已被删除。");
  assert.equal(en["deleteSession.unknown"], "This session no longer exists or was already deleted.");
  assert.equal(zh["deleteSession.failed"], "删除会话失败：{detail}");
  assert.equal(en["deleteSession.failed"], "Could not delete the session: {detail}");
  assert.match(zh["deleteSession.desc"], /及其子代理（含正在运行的）/);
  assert.match(en["deleteSession.desc"], /its child agents \(including any that are still running\)/);
  assert.match(en["archives.deleteSelectedDesc"], /their child agents \(including any that are still running\)/);
  assert.doesNotMatch(zh["deleteSession.desc"], /及其子会话和记录/);
  assert.match(helpers, /isUnknownSessionError/);
  assert.equal(zh["archives.archiveFailed"], "归档失败：{detail}");
  assert.equal(en["archives.archiveFailed"], "Could not archive the session: {detail}");
});

test("归档设置页筛选使用宿主官方原语 Menu，而不是原生 select 或 AntdSelect", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(panel, /function ArchiveFilterSelect/);
  assert.match(panel, /<ui\.Menu/);
  assert.doesNotMatch(panel + styles, /dsham_selectMenu|dsham_selectOption|dsham_selectTrigger|<select/);
});

test("批量计数直接取归档集合与 workspace 记账，不依赖摘要是否已加载", async () => {
  const helpers = await readSrc("client-helpers.ts");
  assert.match(helpers, /const acc = new Set\(items\.find/);
  assert.match(helpers, /const acc = new Set\(items\.flatMap/);
});

test("每个项目分组提供恢复全部与删除全部菜单，未分组使用简短文案", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /function ArchivedGroupActions/);
  assert.match(panel, /archives\.restoreProject/);
  assert.match(panel, /archives\.deleteProject/);
  assert.match(panel, /id: "restore",[\s\S]*?IconUnarchiveOutlineMedium/);
  assert.match(panel, /MoreIcon\(\)/);
  assert.match(panel, /archivedBatchTargetForGroup\(group\.key\)/);
  assert.match(panel, /archives\.deleteProjectDesc/);
  assert.equal(zh["archives.restoreUngrouped"], "全部恢复");
  assert.equal(zh["archives.deleteUngrouped"], "全部删除");
  assert.equal(en["archives.restoreUngrouped"], "Restore all");
  assert.equal(en["archives.deleteUngrouped"], "Delete all");
});

test("项目筛选与分组使用 workspaceId 作为 key，选中项消失时回退所有项目", async () => {
  const [panel, helpers] = await Promise.all(["archive-panel.tsx", "client-helpers.ts"].map(readSrc));
  assert.match(helpers, /key: ws\.workspaceId/);
  assert.match(panel, /value: g\.key, label: g\.title/);
  assert.match(panel, /project === "all" \|\| project === g\.key/);
  assert.match(panel, /setProject\("all"\)/);
});

test("确认框按 Escape 只关闭最上层，不关掉设置页", async () => {
  const panel = await readSrc("archive-panel.tsx");
  assert.match(panel, /window\.addEventListener\("keydown", onKey, true\)/);
  assert.match(panel, /event\.stopImmediatePropagation/);
  assert.match(panel, /if \(event\.key !== "Escape"\) return;/);
});

test("Issue #91 & 旧宿主兼容: settings.section 使用 archive-manager 且 icon 与 section 独立 try/catch 防护", async () => {
  const client = await readSrc("client.ts");
  assert.match(client, /name:\s*"settings\.section",[\s\S]*?id:\s*"archive-manager"/);
  assert.doesNotMatch(client, /name:\s*"settings\.section",[\s\S]*?id:\s*"archived-sessions"/);
  const mountMatch = client.match(/const mountSettings = \(\) => \{([\s\S]*?)\n\t\t\};/);
  assert.ok(mountMatch, "必须存在 mountSettings 函数");
  assert.match(mountMatch[1], /try\s*\{[\s\S]*?name:\s*"settings\.section\.icon"[\s\S]*?\}\s*catch[\s\S]*?try\s*\{[\s\S]*?name:\s*"settings\.section"/);
});
