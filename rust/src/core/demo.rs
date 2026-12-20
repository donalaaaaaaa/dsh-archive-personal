use std::fs;
use std::path::Path;

use serde_json::json;

use crate::core::encoding::{encode_jsonl_segment, project_dir_name};
use crate::core::jsonl::compress_zstd_frame_with_checksum;
use crate::core::store::{now_epoch_ms, save_json_atomic};
use crate::core::types::WorkspaceInfo;

/// Seeds a realistic multi-workspace DSH dataset (both `.jsonl` and `.jsonl.zstd`, archived & unarchived,
/// favorites, multi-turn rich Markdown conversations, and orphan subagents) for instant demo & UI inspection.
pub fn seed_demo_dsh_home(root: &Path) -> std::io::Result<()> {
    let sessions_root = root.join("sessions");
    fs::create_dir_all(&sessions_root)?;
    let now = now_epoch_ms();
    let day = 86_400_000i64;

    let ws_defs = vec![
        ("ws-dsh-archive-rs", "dsh-archive-rs", "/workspace/dsh-archive-rs"),
        ("ws-kubernetes-edge", "kubernetes-edge-gateway", "/workspace/kubernetes-edge-gateway"),
        ("ws-deepseek-eval", "deepseek-eval-harness", "/workspace/deepseek-eval-harness"),
        ("ws-obsidian-pkm", "obsidian-knowledge-vault", "/workspace/obsidian-knowledge-vault"),
    ];

    let mut workspaces: Vec<WorkspaceInfo> = ws_defs
        .iter()
        .map(|(id, title, path)| WorkspaceInfo {
            id: (*id).to_string(),
            title: (*title).to_string(),
            path: (*path).to_string(),
            session_ids: Vec::new(),
            updated_at: Some(chrono::Utc::now().to_rfc3339()),
        })
        .collect();

    struct DemoSession<'a> {
        id: &'a str,
        ws_idx: Option<usize>,
        title: &'a str,
        age_days: i64,
        archived: bool,
        favorite: bool,
        zstd: bool,
        turns: Vec<(&'a str, &'a str)>,
    }

    let specs = vec![
        DemoSession {
            id: "sess-rust-simd-01",
            ws_idx: Some(0),
            title: "SIMD memmem 加速 JSONL 全文检索与内存压榨方案",
            age_days: 1,
            archived: true,
            favorite: true,
            zstd: true,
            turns: vec![
                ("我们需要把 DSH 个人归档的全文检索速度提升 10 倍，同时大幅降低常驻内存。目前 Node.js 版本把 `lowerTexts` 和 `joinedLower` 存了两份 UTF-16 字符串，内存占用太高了。",
                 "### 核心优化路线\n\n使用 Rust 重写后，可以从 **数据布局**、**SIMD 扫描** 和 **多核并行** 三个层面同时突破：\n\n1. **单 Arena 紧凑索引 (`CompactConversation`)**：\n   - 原文拼接进单个 `Box<str>`，小写副本拼接进单个 `Box<[u8]>`（以 `0x00` 分隔），彻底消除重复存储与 V8 对象头。\n   - 实测比 Node.js 减少 **70%–85%** 堆内存。\n\n2. **零解析过滤工具日志**：\n   ```rust\n   if uf.find(line).is_some() || af.find(line).is_some() {\n       extract_message_from_line(line)\n   }\n   ```\n   通过 `memchr::memmem` 在原始 UTF-8 字节流上跳过 90% 的 `tool/result` 行。\n\n3. **Rayon 多核工作窃取**：160 份会话冷搜索可在毫秒级完成。"),
                ("那 `.jsonl.zstd` 跨工作区迁移时的性能瓶颈怎么处理？",
                 "迁移时**绝对不要**解压整个文件！我们实现了 `scan_first_zstd_frame`：\n\n- 仅解析第一个 ZSTD 帧的边界\n- 只解压并改写第 0 帧的首行 `cwd` 字段\n- 启用 `checksum` 重新压缩首帧\n- 剩余压缩帧直接通过 `std::io::copy` 原样流式拷贝\n\n| 指标 | Node.js 旧版 | Rust 新版 |\n|---|---|---|\n| 10MB JSONL 迁移 | ~42 ms | **< 4 ms** |\n| 峰值内存 | ~38 MB | **< 2 MB** |"),
                ("太棒了！那预览窗口的命中跳转和 Markdown 导出呢？",
                 "预览窗口保留零副作用只读特性：\n\n- 8 条消息分页窗口（支持加载更早/后续消息，保持滚动锚点）\n- 精确短语优先 + 多词无序 AND 匹配，支持 `1 / N ↑ ↓` 命中跳转器\n- 一键复制或导出带 YAML Frontmatter 的 PKM `.md` 文件。"),
            ],
        },
        DemoSession {
            id: "sess-k8s-ingress-02",
            ws_idx: Some(1),
            title: "排查 Kubernetes Ingress 间歇性 504 Timeout 与连接池枯竭",
            age_days: 3,
            archived: true,
            favorite: true,
            zstd: true,
            turns: vec![
                ("生产环境的 Kubernetes Ingress 在晚高峰出现间歇性 504 gateway timeout，upstream 响应时间平时只有 15ms。",
                 "常见根因通常是 **keepalive 连接复用超时竞态** 或 **conntrack 表溢出**：\n\n1. 检查 NGINX Ingress `upstream-keepalive-timeout` 是否大于后端服务（如 Go/Rust HTTP server）的 `idle_timeout`。\n2. 检查节点内核日志：`dmesg | grep nf_conntrack`。\n3. 抓取 504 发生时的 upstream 状态码与 `upstream_connect_time`。"),
                ("确实发现后端 Go 服务的 IdleTimeout 是 60s，而 Ingress 默认 keepalive 是 75s！调整后 504 消失了。",
                 "完美定位！建议同时在 Helm Chart 中固定配置：\n```yaml\ncontroller:\n  config:\n    upstream-keepalive-timeout: \"50\"\n    upstream-keepalive-connections: \"256\"\n```\n确保客户端超时始终略小于服务端，避免半开连接触发 502/504。"),
            ],
        },
        DemoSession {
            id: "sess-pg-deadlock-03",
            ws_idx: Some(1),
            title: "PostgreSQL 高并发批量更新死锁（Deadlock）事务锁序修复",
            age_days: 8,
            archived: true,
            favorite: false,
            zstd: false,
            turns: vec![
                ("支付对账任务并发执行时频繁报 `ERROR: deadlock detected`，PostgreSQL 日志显示两个事务交叉锁定 `account_balances` 行。",
                 "在 PostgreSQL 中，批量 `UPDATE` 如果未按固定主键顺序获取行锁，极易形成环形等待：\n\n```sql\nWITH locked AS (\n  SELECT id FROM account_balances\n  WHERE id = ANY($1)\n  ORDER BY id ASC\n  FOR UPDATE\n)\nUPDATE account_balances SET balance = balance + $2\nFROM locked WHERE account_balances.id = locked.id;\n```\n按 `ORDER BY id ASC` 强制统一加锁顺序即可根除死锁。"),
            ],
        },
        DemoSession {
            id: "sess-eval-bench-04",
            ws_idx: Some(2),
            title: "DeepSeek Harness 多轮 Agent 评测基准与延迟火焰图分析",
            age_days: 12,
            archived: true,
            favorite: true,
            zstd: true,
            turns: vec![
                ("对比一下 0.3 版本的会话投影缓存策略与冷启动耗时，重点看 1000+ 会话下的首屏渲染。",
                 "在 1000+ 会话规模下，原版前端全量渲染 DOM 节点会引起显著掉帧。采用 **虚拟窗口列表 + Rust 并行首行 Header 扫描** 后：\n\n- 1000 份会话元数据扫描耗时从 280ms 降至 **11ms**\n- DOM 仅挂载可视区域前后 12 行，滚动帧率稳定 60fps。"),
            ],
        },
        DemoSession {
            id: "sess-pkm-obsidian-05",
            ws_idx: Some(3),
            title: "Obsidian 知识库双链规范与 AI 对话自动归档工作流",
            age_days: 18,
            archived: true,
            favorite: false,
            zstd: false,
            turns: vec![
                ("如何把高质量的技术排障会话自动导出到 Obsidian 的 `Archive/Tech/` 目录并保持干净的 YAML Frontmatter？",
                 "利用 DSH Personal Archive 的 PKM 导出格式，每篇导出自动附带：\n- `title`、`session_id`、`workspace`\n- `created_at`、`updated_at`、`archived`、`message_count`\n\n配合 Dataview 插件即可按工作区自动聚合技术复盘索引！"),
            ],
        },
        DemoSession {
            id: "sess-rust-ui-06",
            ws_idx: Some(0),
            title: "重构归档面板视觉设计：三栏主从视图与双色主题系统",
            age_days: 0,
            archived: false,
            favorite: true,
            zstd: false,
            turns: vec![
                ("旧版 UI 是单列折叠列表加上弹出模态框预览，看搜索结果时来回关弹窗很割裂。怎么设计更现代优雅的界面？",
                 "推荐采用 **Linear / Raycast 风格的自适应三栏主从工作台**：\n\n1. **左侧导航与工作区树**：直达已归档/未归档/收藏/维护中心，底部实时展示 Rust 内存与检索耗时遥测。\n2. **中间命令搜索与分组列表**：顶部 `/` 聚光搜索栏、可移除筛选芯片、浮动批量操作条。\n3. **右侧实时只读预览面板**：点选任意会话即时右侧分屏阅读，保留搜索列表上下文，`Alt+↑/↓` 丝滑切篇！"),
            ],
        },
        DemoSession {
            id: "sess-idle-cleanup-07",
            ws_idx: Some(2),
            title: "早期模型温度参数对比草稿（闲置 45 天）",
            age_days: 45,
            archived: false,
            favorite: false,
            zstd: false,
            turns: vec![
                ("测试 temperature=0.2 与 0.6 在代码重构任务上的通过率差异。",
                 "初步统计在 50 道重构题上，temperature=0.2 的首次通过率高出 4.8%，且格式稳定性更好。"),
            ],
        },
        DemoSession {
            id: "sess-idle-cleanup-08",
            ws_idx: Some(3),
            title: "2026 Q3 阅读书单与零散摘录（闲置 96 天）",
            age_days: 96,
            archived: false,
            favorite: false,
            zstd: true,
            turns: vec![
                ("帮我整理一下本季度读完的系统架构书籍清单。",
                 "1. *Designing Data-Intensive Applications*\n2. *Systems Performance* (Brendan Gregg)\n3. *Database Internals*"),
            ],
        },
        DemoSession {
            id: "sess-ungrouped-09",
            ws_idx: None,
            title: "临时正则调试与 UTF-16 目录段编码验证",
            age_days: 5,
            archived: true,
            favorite: false,
            zstd: false,
            turns: vec![
                ("验证一下中文路径在 `encodeJsonlSegment` 下是否转义为 `~XXXX` 十六进制。",
                 "是的，所有非 `[A-Za-z0-9._-]` 字符按 UTF-16 码元编码为 `~XXXX`（4位大写十六进制），与官方 `session-persistence-jsonl` 100% 字节对齐。"),
            ],
        },
        DemoSession {
            id: "sess-active-dev-10",
            ws_idx: Some(1),
            title: "Envoy Wasm Filter 限流熔断策略灰度发布检查表",
            age_days: 2,
            archived: false,
            favorite: true,
            zstd: true,
            turns: vec![
                ("准备把新的令牌桶限流 Wasm Filter 推到 5% 灰度流量，列出关键监控告警指标。",
                 "重点盯防四项黄金指标：\n- **P99 延迟增量** (< 1.5ms)\n- **Wasm VM 内存水位** (防止线性内存泄漏)\n- **429 误杀率** (白名单健康检查豁免)\n- **Envoy Worker CPU 利用率**"),
            ],
        },
    ];

    let mut archived_ids = Vec::new();
    let mut favorite_ids = Vec::new();

    for spec in specs {
        let cwd = spec.ws_idx.map(|i| workspaces[i].path.clone());
        if let Some(i) = spec.ws_idx {
            workspaces[i].session_ids.push(spec.id.to_string());
        }
        if spec.archived {
            archived_ids.push(spec.id.to_string());
        }
        if spec.favorite {
            favorite_ids.push(spec.id.to_string());
        }
        let created_at = now - spec.age_days * day - 3_600_000;
        write_demo_session(
            &sessions_root,
            spec.id,
            cwd.as_deref(),
            Some(spec.title),
            None,
            None,
            created_at,
            spec.zstd,
            &spec.turns,
        )?;
    }

    // Seed 3 realistic orphan subagents (whose parent sessions were deleted externally)
    for idx in 0..3 {
        let orphan_id = format!("orphan-subagent-0{}", idx + 1);
        write_demo_session(
            &sessions_root,
            &orphan_id,
            Some("/workspace/deepseek-eval-harness"),
            Some(&format!("Orphan Subagent Task #{}", idx + 1)),
            Some("subagent"),
            Some("deleted-parent-session-999"),
            now - (20 + idx as i64) * day,
            false,
            &[("Run isolated code scan subtask", "Finished scanning 124 files with 0 errors.")],
        )?;
    }

    let state_json = json!({
        "archivedSessionIds": archived_ids,
        "favoriteSessionIds": favorite_ids,
        "workspaces": workspaces,
    });
    save_json_atomic(&root.join("archive-manager").join("state.json"), &state_json)?;

    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn write_demo_session(
    sessions_root: &Path,
    id: &str,
    cwd: Option<&str>,
    title: Option<&str>,
    origin: Option<&str>,
    parent_session: Option<&str>,
    created_at: i64,
    use_zstd: bool,
    turns: &[(&str, &str)],
) -> std::io::Result<()> {
    let proj = project_dir_name(cwd);
    let dir = sessions_root.join(proj).join(encode_jsonl_segment(id));
    fs::create_dir_all(&dir)?;

    let mut header = serde_json::Map::new();
    header.insert("type".into(), json!("session/header"));
    header.insert("version".into(), json!(1));
    header.insert("id".into(), json!(id));
    header.insert("createdAt".into(), json!(created_at));
    if let Some(c) = cwd {
        header.insert("cwd".into(), json!(c));
    }
    if let Some(t) = title {
        header.insert("title".into(), json!(t));
    }
    if let Some(o) = origin {
        header.insert("origin".into(), json!(o));
    }
    if let Some(p) = parent_session {
        header.insert("parentSession".into(), json!(p));
    }

    let mut lines = vec![serde_json::to_string(&header)?];
    let mut seq = 1u64;
    for (u, a) in turns {
        lines.push(serde_json::to_string(&json!({
            "type": "user/message",
            "seq": seq,
            "timestamp": created_at + (seq as i64) * 15_000,
            "data": { "message": { "role": "user", "content": u, "source": { "kind": "user" } } }
        }))?);
        seq += 1;
        // Include realistic tool output lines that our SIMD scanner skips cleanly
        lines.push(serde_json::to_string(&json!({
            "type": "tool/result",
            "seq": seq,
            "timestamp": created_at + (seq as i64) * 15_000,
            "data": { "callId": format!("call-{seq}"), "output": "tool trace payload ".repeat(18) }
        }))?);
        seq += 1;
        lines.push(serde_json::to_string(&json!({
            "type": "assistant/message",
            "seq": seq,
            "timestamp": created_at + (seq as i64) * 15_000,
            "data": { "message": { "role": "assistant", "content": [{ "type": "text", "text": a }] } }
        }))?);
        seq += 1;
    }

    let body = format!("{}\n", lines.join("\n"));
    let file_path = if use_zstd {
        let p = dir.join("session.jsonl.zstd");
        // Write header as frame 0 and events as frame 1 (matches DSH real multi-frame layout!)
        let first_nl = body.find('\n').unwrap();
        let f0 = compress_zstd_frame_with_checksum(&body.as_bytes()[..=first_nl])?;
        let f1 = compress_zstd_frame_with_checksum(&body.as_bytes()[first_nl + 1..])?;
        let mut combined = Vec::with_capacity(f0.len() + f1.len());
        combined.extend_from_slice(&f0);
        combined.extend_from_slice(&f1);
        fs::write(&p, combined)?;
        p
    } else {
        let p = dir.join("session.jsonl");
        fs::write(&p, body.as_bytes())?;
        p
    };

    // Set mtime so age_days / idle-days filtering works realistically!
    let target_secs = ((created_at + 120_000).max(0) as u64) / 1000;
    let mtime = std::time::UNIX_EPOCH + std::time::Duration::from_secs(target_secs);
    let _ = fs::File::options()
        .write(true)
        .open(&file_path)
        .and_then(|f| f.set_modified(mtime));

    Ok(())
}
