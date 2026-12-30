# 更新日志

## [1.0.0] - 2026-12-30

### 里程碑重构：专注 DSH 0.4+ 的 100% 内嵌式极速工作台

- **全面适配 DSH 0.4+（放弃 0.2/0.3 历史包袱）**：
  - `engines.dsh` 与全部 DSH 对等依赖收紧至 `>=0.4.0-rc.1 <0.5.0-0`，开发与测试基线对齐 `0.4.0-rc.2`（Cordis `4.3.0`、Schemastery `3.21.0`），彻底移除 `0.2.2 / 0.3.x` 兼容垫片、已失效的 `cache-rebuild` 冷重建流程与不安全的 `persistence.prepare()` 冷会话删除路径（#142）。
  - 接入 DSH 0.4 原生设置体系（`Config` volatile schema + `dsh-settings` + `configForms`），统一管理入口展示位置、侧栏星标模式、归档 Agent 工具开关与自动更新检测。
  - 工作区路径解析升级为优先读取 `environments.mainDirectory(defaultEnvironmentId)`；跨工作区移动同步上游 `1.12.3` 的单一归属（`WORKSPACE_SESSION_OWNED`）解绑重挂与原子回滚机制，并引入空闲驻留会话自动释放/重挂（`session-lifecycle`）。
  - 批量删除引入 `DeferredSessionCleanup` 记账与通知缓冲，避免批量删几十条会话时刷屏侧栏状态。
- **内置 4 个安全归档 Agent 工具**：
  - 同步上游 `1.12.3` 的 `archive-tools` / `archive-service` / `archive-journal` / `archive-policy` / `archive-facts`，向合规主会话与定时任务按需挂载 `archive_list`、`archive_sessions`、`archive_history`、`archive_restore`，可在插件详情页实时热开关。
- **零框架 GPU 合成纯浅色折叠目录工作台**：
  - 彻底删除旧版 `archive-panel.tsx` React 大面板，仅保留极薄插槽挂载桥（`src/client/mount-bridge.ts`）；内部全面改用细粒度原生 DOM + GPU 合成动画与虚拟列表，输入、滚动、多选与预览零 React 重渲染。
  - 纯浅色主题自然对齐 DSH 宿主设置弹窗与侧栏风格：按工作区文件夹折叠展示会话，`未归档` / `已归档` / `星标收藏` 三页签分离（闲置整理内嵌「未归档」、空态纯留白、批量勾选采用通栏浅色底部条）；紧凑容器（`< 840px`）支持全宽下钻只读阅读器（`← 返回`），宽容器（`≥ 840px`）自动展开左右分栏常驻预览。
- **仓库与文档彻底瘦身**：
  - 移除独立 `rust/` 目录，回归纯粹跨平台单包 TypeScript 插件；`src/` 重组为 `shared/`、`host/`、`ui/`、`client/` 四层清晰结构。
  - 清理 6 门失步的外语 README，重构为精炼现代的中英双语文档（`README.md` + `README.en.md`）。

## 历史版本

- `0.7.0` (2026-12-20)：引入插件 GitHub Releases 更新检查/安装与早期 `rust/` 独立实验版（已在 `1.0.0` 收敛为纯内嵌插件架构）。
- `0.6.0` (2026-12-15)：适配 DSH `0.3.0-rc.2` 与预览滚动锚点改进。
- `0.5.0` (2026-12-12)：支持 DSH `0.3.0-rc.1`。
- `0.4.1` (2026-12-10)：拆分客户端模块、单源中英元组字典与性能基准脚本。
- `0.4.0` (2026-11-21)：多词全文检索、冷会话缓存、分页预览与 Markdown 导出。
- [上游 Archive Manager 变更记录](https://github.com/MichengAI/dsh-archive-manager/blob/63036e3/CHANGELOG.zh-CN.md)
