import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const readSrc = (rel) => readFile(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), "utf8");

test("旧侧栏自绘组件与样式已被完全清理，不再打入发布产物", async () => {
  const bundle = (await Promise.all(["client.ts", "archive-panel.tsx", "client-styles.ts"].map(readSrc))).join("\n");
  for (const legacy of [/dsham_archiveCardActions/, /dsham_archiveCardMeta/, /onUnarchive\(node\.id\)/, /onDeleteSession\(node\.id, row\.title\)/, /dshamRow_sessionRow/, /dsham_archiveCardDelete/]) {
    assert.doesNotMatch(bundle, legacy);
  }
});

test("设置页不再桥接 Ant，控件直接使用宿主原语和令牌", async () => {
  const [client, panel, styles, discovery, organizer] = await Promise.all(["client.ts", "archive-panel.tsx", "client-styles.ts", "archive-discovery-ui.ts", "archive-organizer-ui.ts"].map(readSrc));
  for (const source of [client, panel, styles, discovery, organizer]) {
    assert.doesNotMatch(source, /from ["']antd|antd-ui\.js|from ["']dayjs/);
  }
  assert.match(panel, /SegmentedTabs/);
  assert.match(panel, /dsham_modalDialog/);
  assert.match(styles, /--dsw-radius-panel/);
  assert.match(styles, /--dsw-alias-bg-layer-2/);
  assert.match(discovery, /SegmentedControl/);
  assert.match(organizer, /NumberField/);
});

test("图标按钮、模态与侧栏确认卡片样式全局注入，不依赖设置页先渲染 (Issue #59 / #60)", async () => {
  const [client, styles] = await Promise.all(["client.ts", "client-styles.ts"].map(readSrc));
  assert.match(client, /ensurePluginStyle\("dsh-archive-manager\/Core\.css", CORE_GLOBAL_CSS\)/);
  assert.match(styles, /\.dsham_iconAction\{[^}]*display:inline-flex/);
  assert.match(styles, /\.dsham_sidebarCardRoot/);
  assert.match(styles, /\.dsham_sidebarCardBtnCancel/);
});

test("模态内容独立滚动，底部操作栏在短视口保持可见", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(styles, /\.dsham_modalDialog\{[^}]*overflow:hidden/);
  assert.doesNotMatch(styles, /\.dsham_modalDialog\{[^}]*overflow:auto/);
  assert.match(styles, /\.dsham_modalBody\{[^}]*min-height:0;overflow:auto/);
  assert.match(styles, /\.dsham_modalFooter\{[^}]*flex:none/);
  const body = panel.indexOf('className="dsham_modalBody"');
  const footer = panel.indexOf('className="dsham_modalFooter"');
  assert.ok(body > 0 && footer > body, "footer 必须是 body 的兄弟节点，而不是滚动内容的一部分");
});

test("删除与停止确认用红色描边按钮，弹窗底部按钮用宿主默认尺寸", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(panel, /mBtn\(\{ danger: true, disabled: busy, onClick: \(\) => confirmDelete\(\)/);
  assert.match(panel, /const mBtn =[\s\S]*danger \? "outline" : \(props\.variant \?\? "outline"\)/);
  assert.match(panel, /danger \? "dsham_btnDanger" : undefined/);
  assert.match(styles, /\.dsham_btnDanger:not\(:disabled\)\{[^}]*color:var\(--dsw-alias-state-error-primary/);
  assert.doesNotMatch(panel, /dsham_modalDanger|dsham_settingsDeleteConfirm|WorkspaceBrowser_module_css_default\.deleteAction|dsham_archiveWorkspaceConfirm/);
  assert.doesNotMatch(styles, /border-color:var\(--dsw-alias-state-error-primary\)!important/);
});

test("预览通过原生模态层逃逸包含块，保留清晰的遮罩与关闭按钮", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(panel, /className="dsham_modalWide"/);
  assert.match(panel, /<dialog ref=\{dialogRef\}/);
  assert.match(panel, /dialog\.showModal\(\)/);
  assert.match(panel, /className="dsham_modalHeader"/);
  assert.match(panel, /className="dsham_modalClose"/);
  assert.match(styles, /\.dsham_modalMask\{[^}]*backdrop-filter:[^}]*blur/);
  assert.match(styles, /\.dsham_modalDialog\{[^}]*background(?:-color)?:/);
  assert.match(styles, /\.dsham_modalDialog\{[^}]*backdrop-filter:/);
  assert.match(styles, /\.dsham_modalDialog\{[^}]*box-shadow:/);
  assert.match(styles, /\.dsham_modalHeader\{[^}]*justify-content:space-between/);
  assert.match(styles, /\.dsham_modalClose\{[^}]*cursor:pointer/);
  assert.match(styles, /\.dsham_modalWide\{[^}]*width:min\(900px/);
  assert.match(styles, /\.dsham_modalWide \.dsham_modalBody\{overflow:hidden/);
  assert.match(styles, /\.dsham_modalWide \.dsham_previewMessages\{[^}]*overflow-y:auto/);
});

test("工作区分组折叠状态与文件夹图标及隐藏边框正确联动", async () => {
  const [panel, styles] = await Promise.all(["archive-panel.tsx", "client-styles.ts"].map(readSrc));
  assert.match(panel, /collapsed \? <ui\.IconFolderCloseMedium \/> : <ui\.IconFolderOpenOutlineMedium \/>/);
  assert.match(styles, /\.dsham_settingsList\[hidden\]\{display:none!important;border:0!important\}/);
});

test("工作区分组采用一体化卡片，列表行高46px并美化暗色复选框", async () => {
  const styles = await readSrc("client-styles.ts");
  assert.match(styles, /\.dsham_settingsGroup\{[^}]*border:1px solid var\(--dsw-alias-border-l2\)/);
  assert.match(styles, /\.dsham_settingsGroupHeading\{[^}]*min-height:38px/);
  assert.match(styles, /\.dsham_settingsList\{[^}]*border-top:1px solid var\(--dsw-alias-border-l2\)/);
  assert.match(styles, /\.dsham_settingsRow\{[^}]*min-height:46px/);
  assert.match(styles, /\.dsham_settingsRow\{[^}]*padding:4px 10px/);
  assert.match(styles, /\.dsham_settingsTitleLink\{[^}]*line-height:20px/);
  assert.match(styles, /\.dsham_checkbox\{[^}]*accent-color:var\(--dsw-alias-brand-primary\)/);
  assert.doesNotMatch(styles, /\.dsham_checkbox\{[^}]*appearance:none/);
});
