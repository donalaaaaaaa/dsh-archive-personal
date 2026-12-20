# DSH Personal Archive — Rust Rewrite (`dsh-archive-rs`)

基于 Rust 完整重写 [`donalaaaaaaa/dsh-archive-personal`](https://github.com/donalaaaaaaa/dsh-archive-personal)，提供 **单二进制零依赖**、**15x–120x 速度提升**、**~90% 内存占用削减**，以及全新设计的 **三栏主从式现代化 Web UI**（支持深色/浅色双主题与中英双语）。

## 核心特性（完整功能对齐 + 全面增强）

- **SIMD + Rayon 多核全文检索**：
  - 使用 `memchr::memmem` 在原始 UTF-8 字节流上跳过 85%–95% 的 `tool/result` 与推理日志，零多余字符串分配。
  - 支持精确短语优先匹配与空格分隔的多关键词无序 AND 匹配（2–6 词），行内展示命中次数徽章与全量 `<mark>` 高亮。
  - 集成 `/` 快捷键聚焦、全文/仅标题切换、日期范围预设（今天 / 近 7 天 / 30 天 / 90 天 / 自定义）、按项目筛选与可移除条件芯片。
- **紧凑单 Arena 低内存索引 (`CompactConversation`)**：
  - 所有消息原文与小写副本分别存入连续 `Box<str>` / `Box<[u8]>` Arena，彻底消除 V8 对象头及 `lowerTexts + joinedLower` 双倍 UTF-16 存储。
  - 默认 16 MiB 有界 LRU 缓存 + 文件指纹 `(path, size, mtime_ns)` 校验；160 份会话冷索引仅占 **216 KB** 堆内存。
- **三栏主从式现代 UI（内嵌于单一 3.1 MB 二进制）**：
  - **左侧导航与工作区树**：已归档 / 未归档 / 收藏夹 / 整理与维护直达，工作区树一键筛选与打开系统目录，底部实时展示 Rust 引擎常驻内存、检索耗时与缓存状态。
  - **中间命令检索与分组列表**：项目分组卡片、`Shift+Click` 连续区间多选、批量归档/恢复/永久删除、一键撤回最近归档批次。
  - **右侧即时只读分屏预览**：点击即看（无需遮挡弹窗，亦支持宽屏展开），含只读标记、消息窗口计数、命中词跳转器（`1 / N ↑ ↓`）、排版/原文高亮切换、单轮 `#seq` 复制、加载更早/后续消息、`Alt+↑/↓` 切换上下篇、PKM YAML Frontmatter Markdown 一键复制/导出。
- **零重压流式跨工作区迁移**：
  - `.jsonl` 仅改写首行 `cwd` 并流式拷贝剩余原始字节；`.jsonl.zstd` 通过 `scan_first_zstd_frame` 仅解压/重压第 0 帧（含 checksum），剩余压缩帧原样拷贝，带原子备份与失败回滚。
- **维护工作台**：
  - 闲置天数自动归档整理（`7d / 14d / 30d / 90d` 预设与自定义天数，自动排除收藏与活跃会话）。
  - 无主孤儿子代理诊断、磁盘空间并行统计与防符号链接穿透安全清理。
  - 完全兼容 `$DSH_HOME/archive-manager/settings.json` 与 UTF-16 `encodeJsonlSegment` 路径规范。

## 实测性能与内存对比（同机同负载实测）

测试环境：Linux x86_64（4 cores）、Node.js v22.23.3 vs Rust 1.99.0 (`--release`)

| 基准项 | 原版 Node.js (`dsh-archive-personal`) | Rust 重写版 (`dsh-archive-rs`) | 提升倍数 |
|---|---:|---:|---:|
| 160 会话冷全文检索（含 48×700B 工具日志） | `20.115 ms` | **`1.109 ms`** | **18.1x 更快** |
| 20 会话×1000 消息无命中扫描（直接 / 索引） | `2.060 ms` | **`0.124 ms` / `0.014 ms`** | **16.6x / 147x 更快** |
| 100,000 次日期范围过滤 | `9.557 ms` | **`0.075 ms`** | **127x 更快** |
| 10 MB JSONL 跨工作区迁移 | `10.292 ms` | **`2.552 ms`** | **4.0x 更快** |
| 160 会话元数据扫描 | `2.437 ms` | **`0.809 ms`** | **3.0x 更快** |
| 进程启动常驻内存 (RSS) | `45.75 MB` | **`4.22 MB`** | **降低 90.8%（10.8x 更低）** |
| 压测峰值常驻内存 (Peak RSS) | `98.30 MB` | **`11.23 MB`** | **降低 88.6%（8.8x 更低）** |
| 独立发布体积 | Node.js 运行时 + 依赖包 | **单文件 `3.1 MB`** | 零运行时依赖 |

## 快速开始

```bash
# 编译 Release 版本并运行集成测试
cargo test
cargo build --release

# 启动内置演示数据集并打开现代化 Web UI (默认 http://127.0.0.1:3789)
./target/release/dsh-archive serve --demo

# 挂载真实 DSH 数据目录（默认读取 $DSH_HOME 或 ~/.dsh）
./target/release/dsh-archive serve --dsh-home ~/.dsh --port 3789

# CLI 快捷命令
./target/release/dsh-archive search "kubernetes timeout"
./target/release/dsh-archive export <session_id> --out note.md
./target/release/dsh-archive move <session_id> --to <workspace_id>
./target/release/dsh-archive diagnose --clean-orphans

# 一键复现性能与内存基准测试
./target/release/dsh-archive bench
```
