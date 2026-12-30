# DSH 个人归档 (`@local/dsh-archive-personal`)

> **v1.0.0** · 专为 **DeepSeek Harness 0.4+** 打造的 100% 内嵌式会话归档工作台：零框架 GPU 合成浅色分栏 UI、多词全文检索、实时分页预览、Markdown 导出、跨工作区安全迁移与 4 个安全归档 Agent 工具。

[English](README.en.md) · [更新日志](CHANGELOG.zh-CN.md) · [上游 Archive Manager 1.12.3](https://github.com/MichengAI/dsh-archive-manager/tree/63036e3) · [NOTICE](NOTICE) · [Apache-2.0](LICENSE)

---

## 核心特性

- **零框架 GPU 合成纯浅色折叠目录工作台**：彻底摒弃旧版重型 React 面板，仅保留极薄插槽挂载桥；内部采用细粒度原生 DOM 与 GPU 合成渲染（`translate3d` 滑动标签下划线 + 虚拟列表），打字、滚动与批量勾选零 React 重渲染。纯浅色主题自然融入 DSH 宿主设置弹窗与侧栏。
  - **工作区折叠目录 + 三标签极简布局**：`未归档` / `已归档` / `星标收藏` 三页签清晰分离（闲置整理内嵌于「未归档」页，空态留白无冗余卡片，多选时使用通栏浅色底部操作条）。
  - **自适应双形态预览**：设置弹窗等紧凑容器（`< 840px`）自动采用单栏目录 + 点击全宽下钻只读阅读器（`← 返回`）；侧边栏主面板等宽容器（`≥ 840px`）自动展开为左侧目录 + 右侧常驻实时预览分栏工作台。
- **多词全文检索与冷会话增量索引**：宿主侧维护 `4096` 会话 / `48M` 码元的指纹校验冷会话索引与 JSONL 快速扫描通道（32 路有界并发）。按 `/` 聚焦搜索框，优先精确短语匹配并支持 2～6 词跨消息 AND 匹配，行内展示命中计数徽章与高亮片段。
- **分页只读预览与 PKM Markdown 导出**：预览支持「加载更早 / 后续消息」（保留阅读位置）、命中词上下跳转（`1 / N ↑ ↓`）、排版/原文切换、单轮 `#seq` 复制、`Alt+↑ / Alt+↓` 切换上下会话，以及一键复制/导出含 YAML Frontmatter 的 `.md` 文件。
- **收藏、批量整理与跨工作区安全移动**：支持侧栏收藏星标（全部显示 / 仅已收藏 / 隐藏）、`Shift+Click` 连续多选、未归档页 `7d / 14d / 30d / 90d` 闲置天数试算归档与页内撤回、孤儿子代理清理，以及适配 DSH 0.4 单一归属约束（`WORKSPACE_SESSION_OWNED`）与 `environments.mainDirectory` 的原子跨工作区迁移。
- **内置 4 个安全归档 Agent 工具（可开关）**：同步上游 `1.12.3` 能力，向普通主会话与定时任务按需挂载 `archive_list`、`archive_sessions`、`archive_history`、`archive_restore`，完整遵循 DSH 权限预设（`read-only` / `workspace-write` 人工审批 / `danger-full-access`）、保护条件与 24 小时恢复冷却，禁止强停与永久删除。
- **DSH 0.4 原生配置与内置更新检测**：通过 DSH 原生 `Config` / `configForms` 管理入口展示位置、侧栏星标模式、归档工具开关与自动检测更新，并支持在插件详情页一键检查/安装 GitHub Releases 新版本。

---

## 架构概览

```mermaid
flowchart LR
  subgraph DSH["DeepSeek Harness 0.4+ (Electron + Cordis)"]
    subgraph Host["src/host/ · Node.js 24 宿主层"]
      Index["host/index.ts\nConfig + 回环安全路由"]
      WS["host/workspace.ts\n冷会话索引 / 批量删除缓冲 / 孤儿诊断"]
      Move["host/session-move.ts\n0.4 单一归属原子迁移"]
      Tools["host/archive-tools.ts\n4 个安全 Agent 工具 + 审计日志"]
    end
    subgraph Client["src/client/ + src/ui/ · 浏览器内嵌层"]
      Bridge["client/mount-bridge.ts\n极薄插槽挂载桥"]
      WB["ui/workbench.ts\n零框架 GPU 合成折叠目录 + 纯浅色工作台"]
      PV["ui/preview-pane.ts\n全宽下钻 / 宽屏分栏预览 + Markdown 导出"]
      Menus["client/index.ts\n原生 contextMenus + 侧栏星标 + 插件配置卡"]
    end
  end

  Host <-->|Typert RPC & 宿主 Store| Client
  WB <--> PV
```

目录分层结构：

| 目录 | 职责 |
| :--- | :--- |
| `src/shared/` | 跨端共享数据契约、DSH 0.4 设置归一化、多词搜索与导出算法、双语字典（中/英单源表） |
| `src/host/` | DSH 0.4 Cordis 宿主入口、工作区 overlay、冷会话索引、原子跨区迁移、4 个归档 Agent 工具与更新器 |
| `src/ui/` | 零框架原生 DOM 浅色工作台、GPU 合成虚拟列表、日期选择器、安全 Markdown 渲染与分栏预览面板 |
| `src/client/` | 极薄 React 插槽挂载桥、DSH 0.4 `configForms` 配置卡、原生 `contextMenus` 与侧栏收藏星标 |

---

## 安装与升级

- **宿主版本要求**：仅支持 DeepSeek Harness **`0.4.0-rc.1` ～ `0.4.x`**（`engines.dsh: ">=0.4.0-rc.1 <0.5.0-0"`）。DSH `0.2.x / 0.3.x` 用户请停留在 `v0.7.0`。
- 若已安装上游 `@michengai/dsh-archive-manager`，请先在 DSH 插件页停用上游版，再启用本插件。原归档标记与 `archive_manager_favorites` 收藏数据自动沿用。

在安装包所在目录执行 PowerShell 命令（Web 版将 `desktop` 改为 `web`），安装后重启 DSH：

```powershell
$dshCli = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
& $dshCli plugin --profile desktop add (Resolve-Path '.\local-dsh-archive-personal-1.0.0.tgz').Path
```

安装后可在 **「设置 → 个人归档」** 直接使用；在 **「插件 → 个人归档」** 详情页可配置入口展示位置（仅设置 / 仅侧边栏 / 两边显示）、侧栏收藏星标模式、对话归档工具总开关与插件更新检查。

---

## 常用快捷键与交互

| 操作 | 说明 |
| :--- | :--- |
| `/` | 快速聚焦搜索框（支持精确短语与 2～6 词无序 AND） |
| `Shift + Click` | 勾选首条后连续区间批量选中或取消 |
| `Alt + ↑ / ↓` | 预览面板内直接切换上一条 / 下一条会话 |
| `Esc` | 关闭当前确认弹窗或退出紧凑全宽阅读器 |

---

## 从源码构建与验证

需使用 **Node.js 24** 与 **pnpm 11.22.0**：

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm verify
pnpm bench:search
pnpm pack
```

`pnpm verify` 会依次执行 TypeScript 类型检查、分层产物构建、包结构校验、全量单元与集成测试、DSH `0.4.0-rc.1` / `0.4.0-rc.2` 隔离宿主回归矩阵、试打包及生成物边界检查。
