# DSH 个人归档

在 DeepSeek Harness 的「设置 → 个人归档」中高效搜索、分页只读预览、导出 Markdown、收藏和批量整理会话。「未归档」页支持按闲置天数（含 `7d / 14d / 30d / 90d` 快捷预设）预览整理范围，确认后批量归档。要从侧栏进入，请在插件详情里将「入口展示位置」设为「两边显示」。

## 安装和切换

安装包为 `local-dsh-archive-personal-0.7.0.tgz`，包含已编译的宿主和浏览器入口。宿主版本范围为 `>=0.2.2-rc.1 <0.4.0-0`，即同时支持 DSH `0.2.2` 系列与 `0.3` 代际（含 `0.3.0-rc.1` 和 `0.3.0-rc.2`）。从 `0.3` 起官方移除了冷缓存重建所需的折快照入口，因此「缓存重建」卡片只在 `0.2.2` 宿主上提供；`0.3` 上会话在打开时会由宿主自行补齐缓存，其余功能不受影响。个人版与上游在同一工作区服务上注册归档操作。已装上游版时，请先在插件页停用 Archive Manager，切换后仅启用个人版。原会话沿用宿主归档标记，收藏沿用 `archive_manager_favorites`，入口与更新偏好沿用 `DSH_HOME` 下的 `archive-manager/settings.json`。

Windows 桌面版在安装包所在目录执行以下命令。如果使用 Web，请把 `desktop` 改为 `web`。重新打开 DSH 后可在插件列表查看「个人归档」，并在插件详情里直接开关「插件更新」自动检测或一键检查/安装 GitHub Releases 新版本。

```powershell
$dshCli = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
$archivePackage = (Resolve-Path '.\local-dsh-archive-personal-0.7.0.tgz').Path
& $dshCli plugin --profile desktop add $archivePackage
```

## Rust 高性能独立版（`rust/`）

仓库内同步包含完整 Rust 重写版本（[rust/README.md](rust/README.md)）：单文件约 `3.1 MB`，零外部依赖，内置三栏主从式现代 Web UI（深浅双主题 + 中英双语 + 实时内存/延迟遥测），同机实测冷全文检索速度提升 **18.1x**、常驻内存降低 **~90%**。

```bash
cd rust
cargo build --release
./target/release/dsh-archive serve --dsh-home ~/.dsh
# 或先用内置演示数据体验 UI：
./target/release/dsh-archive serve --demo
```

也可直接从 GitHub 仓库克隆构建并生成离线包安装。归档操作仅隐藏会话，恢复后可继续使用；永久删除会移除会话日志与关联工件。

## 交互与工作台特性（0.4.0）

- **高效检索与多词匹配**：按 `/` 键一键聚焦搜索框；支持精确短语优先匹配与空格分隔的多关键词无序 AND 匹配，行内显示命中次数徽章（如 `8 处命中`）与全量 `<mark>` 高亮。
- **快捷筛选与可移除条件栏**：搜索栏提供「仅收藏」快捷星标按钮与多项目「全部折叠 / 全部展开」按钮；收起筛选面板后自动展示激活条件芯片条，单点 `×` 即可移除单项筛选。
- **连续区间多选**：勾选首条会话后按住 `Shift` 点击目标行，即可连续选中或取消起止区间内的全部会话。
- **分页只读预览与会话切换**：已归档与未归档会话均支持无副作用只读预览；预览窗顶栏粘性展示只读标记、消息窗口计数（`{shown} / {total}`）、命中词上下跳转器（`1 / N ↑ ↓`）、单轮 `#seq` 复制，支持「加载更早 / 更新消息」连续扩展阅读，以及底部 `← / →`（或 `Alt+↑ / Alt+↓`）直接切换上下篇会话。
- **PKM Markdown 导出**：支持在会话更多菜单或预览顶栏一键「复制 Markdown」或「导出 .md」，自动附带结构化 YAML Frontmatter（标题、会话 ID、工作区、时间与归档状态）及安全清洗后的文件名。

## 长列表与后端性能

- **虚拟窗口列表**：筛选结果超过 100 条时，面板只挂载滚动视口附近的会话行及操作锚点段，设置弹窗与侧栏工作区独立记忆滚动位置。
- **冷会话内存 LRU 缓存**：宿主侧对未加载的冷会话正文提取结果建立带文件指纹（`path|size|mtimeMs`）校验的有界内存 LRU 缓存（上限 64 会话 / 6M 码元），二次检索、翻页预览与导出无需重复解压 `.jsonl.zstd`；在线活跃会话直接读取内存流，删除或迁移时自动逐出。
- **有界并发与防 I/O 风暴**：正文检索、归档元数据读取与孤儿子代理扫描采用 4 路有界并发并严格保序；存储根目录项目列表单次快照复用；`.zstd` 迁移校验仅解压首帧 Header；HTTP 设置接口严格拦截 >64 KiB 请求体。

## 从源码验证

使用 Node.js 24 和仓库声明的 pnpm 版本安装依赖：

```powershell
pnpm install --frozen-lockfile
pnpm verify
pnpm bench:search
pnpm pack
```

个人包名为 `@local/dsh-archive-personal`。上游版本 1.4.1 的提交及本地修改说明见 [NOTICE](NOTICE)。原项目及其完整使用指南可在 [GitHub](https://github.com/MichengAI/dsh-archive-manager/tree/4ff94c44c6bcee5585f0633d873a6f2e3a261c0b) 查看。
