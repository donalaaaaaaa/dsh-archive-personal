import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("工作台采用零框架纯浅色 DOM 与宿主原语，并彻底清理旧版 Ant / React 控件", async () => {
  const workbench = await readFile(new URL("../src/ui/workbench.ts", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/ui/styles.ts", import.meta.url), "utf8");
  const client = await readFile(new URL("../src/client/index.ts", import.meta.url), "utf8");
  for (const source of [workbench, styles, client]) {
    assert.doesNotMatch(source, /antd-ui\.js/);
    assert.doesNotMatch(source, /dsham_selectTrigger|dsham_selectMenu|dsham_selectOption|dsham_idleDays|dsham_healthButton|createSegmentedControls/);
  }
  assert.doesNotMatch(styles, /prefers-color-scheme:\s*dark|data-theme=["']dark["']/, "1.0.0 锁定纯浅色跟随宿主主题，不维护深色主题分支");
  assert.match(client, /@deepseek-ai\/dsh-client-ui-primitives/);
});
