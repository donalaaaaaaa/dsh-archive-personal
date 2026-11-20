# DSH 个人归档

在 DeepSeek Harness 的「设置 → 个人归档」中搜索、预览、收藏和恢复会话。「未归档」页可以按闲置天数预览整理范围，确认后批量归档。要从侧栏进入，请在插件详情里将「入口展示位置」设为「两边显示」。

## 安装和切换

安装包为 `local-dsh-archive-personal-0.3.0.tgz`，包含已编译的宿主和浏览器入口。宿主版本范围沿用上游的 DSH 0.2.2 系列。个人版与上游在同一工作区服务上注册归档操作。已装上游版时，请先在插件页停用 Archive Manager，切换后仅启用个人版。原会话沿用宿主归档标记，收藏沿用 `archive_manager_favorites`，入口偏好沿用 DSH_HOME 下的 `archive-manager/settings.json`。

Windows 桌面版在安装包所在目录执行以下命令。如果使用 Web，请把 `desktop` 改为 `web`。重新打开 DSH 后可在插件列表查看「个人归档」。

```powershell
$dshCli = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
$archivePackage = (Resolve-Path '.\local-dsh-archive-personal-0.3.0.tgz').Path
& $dshCli plugin --profile desktop add $archivePackage
```

归档操作隐藏会话，恢复后可继续使用。永久删除会移除会话日志。若要切回上游版，请停用个人版、重新启用之前的 Archive Manager 并重新加载 DSH。

## 搜索与预览

搜索框同时查找标题和正文。「筛选」可调整项目、收藏、日期、搜索范围和排序。收起面板后，按钮上的数量表示仍在使用的筛选或排序条件。

点击已归档会话的标题先查看只读预览。通过正文搜索进入预览时会定位并高亮命中词，也可切换为 Markdown 排版。按 Esc 返回列表，点击「打开完整会话」可进入会话。闲置整理和维护工具位于结果列表之后。

## 长列表

筛选结果超过 100 条时，面板只挂载滚动视口附近的会话行，以及正在操作或预览的行所在的小段。仍可直接拖动原有滚动条到列表末尾。「全选当前筛选结果」包括屏幕外的匹配项。设置弹窗和侧栏工作区分别记录滚动位置。

## 性能与归档逻辑

- 正文检索复用关键词的小写形式，减少长消息命中时的逐字符遍历。预览保留跨越截断边界的命中词。
- 已归档页跳过闲置候选计算。未归档页按当前行直接检查会话状态。调整显示顺序可复用正文检索结果。
- 按闲置天数批量归档时，插件会按最新状态跳过正在运行、等待交互、已收藏或已被另一窗口归档的目标。恢复结果按请求的 ID 核对。
- 创建时间缺失的记录排在已知日期之后。标题排序复用同一比较器。

## 从源码验证

使用 Node.js 24 和仓库声明的 pnpm 版本安装依赖。基准使用固定合成会话，衡量正文匹配 CPU 时间。

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm bench:search
pnpm pack
```

个人包名为 `@local/dsh-archive-personal`。上游版本 1.4.1 的提交及本地修改说明见 [NOTICE](NOTICE)。原项目及其完整使用指南可在 [GitHub](https://github.com/MichengAI/dsh-archive-manager/tree/4ff94c44c6bcee5585f0633d873a6f2e3a261c0b) 查看。
