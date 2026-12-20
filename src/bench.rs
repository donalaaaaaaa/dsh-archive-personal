use std::fs;
use std::path::Path;
use std::time::Instant;

use rayon::prelude::*;
use serde_json::json;

use crate::core::encoding::{encode_jsonl_segment, project_dir_name};
use crate::core::index::{ColdConversationIndex, CompactConversation};
use crate::core::jsonl::{compress_zstd_frame_with_checksum, rewrite_session_artifact_cwd_streaming};
use crate::core::search::{
    find_content_match_direct, find_indexed_content_match, matches_updated_range_bounds,
    parse_ymd_ms, search_sessions_parallel, CompiledQuery,
};
use crate::core::store::{current_rss_bytes, ArchiveStore};
use crate::core::types::{MessageRole, TextMessage};

fn write_bench_jsonl(
    root: &Path,
    id: &str,
    cwd: Option<&str>,
    created_at: i64,
    origin: Option<&str>,
    parent_session: Option<&str>,
    user_text: &str,
    assistant_text: &str,
    tool_count: usize,
    pad_size: usize,
    use_zstd: bool,
) -> std::path::PathBuf {
    let proj = project_dir_name(cwd);
    let dir = root.join(proj).join(encode_jsonl_segment(id));
    fs::create_dir_all(&dir).unwrap();

    let mut header = serde_json::Map::new();
    header.insert("type".into(), json!("session/header"));
    header.insert("version".into(), json!(1));
    header.insert("id".into(), json!(id));
    header.insert("createdAt".into(), json!(created_at));
    if let Some(c) = cwd {
        header.insert("cwd".into(), json!(c));
    }
    if let Some(o) = origin {
        header.insert("origin".into(), json!(o));
    }
    if let Some(p) = parent_session {
        header.insert("parentSession".into(), json!(p));
    }

    let tool_payload = "x".repeat(pad_size);
    let mut buf = String::with_capacity((tool_count + 14) * (pad_size + 128));
    buf.push_str(&serde_json::to_string(&header).unwrap());
    buf.push('\n');

    let mut seq = 0u64;
    let tools_per_turn = (tool_count / 6).max(1);
    for i in 0..6 {
        buf.push_str(&format!(
            "{{\"type\":\"user/message\",\"seq\":{seq},\"timestamp\":{},\"data\":{{\"message\":{{\"role\":\"user\",\"content\":\"{user_text} turn-{i}\",\"source\":{{\"kind\":\"user\"}}}}}}}}\n",
            created_at + (seq as i64) * 1000
        ));
        seq += 1;
        for t in 0..tools_per_turn {
            buf.push_str(&format!(
                "{{\"type\":\"tool/result\",\"seq\":{seq},\"timestamp\":{},\"data\":{{\"callId\":\"c-{i}-{t}\",\"output\":\"{tool_payload} tool_noise_{i}_{t}\"}}}}\n",
                created_at + (seq as i64) * 1000
            ));
            seq += 1;
        }
        buf.push_str(&format!(
            "{{\"type\":\"assistant/message\",\"seq\":{seq},\"timestamp\":{},\"data\":{{\"message\":{{\"role\":\"assistant\",\"content\":[{{\"type\":\"text\",\"text\":\"{assistant_text} reply-{i}\"}}]}}}}}}\n",
            created_at + (seq as i64) * 1000
        ));
        seq += 1;
    }

    if use_zstd {
        let p = dir.join("session.jsonl.zstd");
        let nl = buf.find('\n').unwrap();
        let f0 = compress_zstd_frame_with_checksum(&buf.as_bytes()[..=nl]).unwrap();
        let f1 = compress_zstd_frame_with_checksum(&buf.as_bytes()[nl + 1..]).unwrap();
        let mut out = Vec::with_capacity(f0.len() + f1.len());
        out.extend_from_slice(&f0);
        out.extend_from_slice(&f1);
        fs::write(&p, out).unwrap();
        p
    } else {
        let p = dir.join("session.jsonl");
        fs::write(&p, buf.as_bytes()).unwrap();
        p
    }
}

/// Runs the exact same workloads as `scripts/bench-search.mjs` and `scripts/bench-perf.mjs`
/// and prints JSON metrics including median timings and RSS / index memory usage.
pub fn run_all_benchmarks() {
    let rss_start = current_rss_bytes();

    // 1. Mirror `scripts/bench-search.mjs` (20-session lateHit & noHit in-memory matching)
    let needle = "archive target";
    let compiled = CompiledQuery::new(needle).unwrap();
    let batch_size = 20usize;
    let long_text = "Archive 日志 0123456789 ".repeat(3000);

    let late_matches: Vec<Vec<TextMessage>> = (0..batch_size)
        .map(|s| {
            vec![TextMessage {
                seq: s as u64,
                role: MessageRole::Assistant,
                text: format!("{s}{long_text}ARCHIVE TARGET"),
            }]
        })
        .collect();
    let misses: Vec<Vec<TextMessage>> = (0..batch_size)
        .map(|s| {
            (0..1000)
                .map(|seq| TextMessage {
                    seq,
                    role: MessageRole::User,
                    text: format!("历史记录 {s}/{seq} - search for archived conversations"),
                })
                .collect()
        })
        .collect();

    // Unindexed parallel scan (same inputs as bench-search.mjs)
    let late_hit_direct_ms = measure_median_ms(11, || {
        let hits: usize = late_matches
            .par_iter()
            .filter(|msgs| find_content_match_direct(msgs, &compiled).is_some())
            .count();
        assert_eq!(hits, batch_size);
    });
    let no_hit_direct_ms = measure_median_ms(11, || {
        let hits: usize = misses
            .par_iter()
            .filter(|msgs| find_content_match_direct(msgs, &compiled).is_some())
            .count();
        assert_eq!(hits, 0);
    });

    // Compact indexed parallel scan
    let indexed_late: Vec<CompactConversation> =
        late_matches.iter().map(|m| CompactConversation::from_messages(m)).collect();
    let indexed_misses: Vec<CompactConversation> =
        misses.iter().map(|m| CompactConversation::from_messages(m)).collect();
    let late_hit_indexed_ms = measure_median_ms(11, || {
        let hits: usize = indexed_late
            .par_iter()
            .filter(|c| find_indexed_content_match(c, &compiled).is_some())
            .count();
        assert_eq!(hits, batch_size);
    });
    let no_hit_indexed_ms = measure_median_ms(11, || {
        let hits: usize = indexed_misses
            .par_iter()
            .filter(|c| find_indexed_content_match(c, &compiled).is_some())
            .count();
        assert_eq!(hits, 0);
    });

    // Drop large synthetic bench-search payloads before disk workload
    drop(late_matches);
    drop(misses);
    drop(indexed_late);
    drop(indexed_misses);

    // 2. Mirror `scripts/bench-perf.mjs` — 160 sessions (10 projects, 48 tool outputs x 700B each)
    let tmp_dir = std::env::temp_dir().join(format!("dsh-rs-bench-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp_dir);
    let sessions_root = tmp_dir.join("sessions");
    fs::create_dir_all(&sessions_root).unwrap();

    let session_count = 160usize;
    let project_count = 10usize;
    let base_time = 1_760_000_000_000i64;
    let cwds: Vec<String> = (0..project_count)
        .map(|i| tmp_dir.join(format!("ws-{i}")).to_string_lossy().into_owned())
        .collect();
    let mut targets = Vec::with_capacity(session_count);
    for i in 0..session_count {
        let id = format!("sess-{i:04}");
        let user_text = if i % 20 == 0 {
            format!("Investigate kubernetes ingress timeout {id}")
        } else {
            format!("Routine workspace note {id}")
        };
        let assistant_text = if i % 25 == 0 {
            format!("Fixed postgresql deadlock transaction {id}")
        } else {
            format!("Completed checklist item {id}")
        };
        let p = write_bench_jsonl(
            &sessions_root,
            &id,
            Some(&cwds[i % project_count]),
            base_time + (i as i64) * 60_000,
            None,
            None,
            &user_text,
            &assistant_text,
            48,
            700,
            false,
        );
        targets.push((id, p));
    }

    // Metadata scan (header-only across 160 files)
    let t0 = Instant::now();
    let store = ArchiveStore::open(tmp_dir.clone(), false);
    let metadata_ms = t0.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(store.list_sessions().len(), session_count);

    // Cold full-text search across 160 sessions
    let idx = ColdConversationIndex::default_bounded();
    let t1 = Instant::now();
    let cold_res = search_sessions_parallel(&targets, "kubernetes timeout", &idx);
    let cold_ms = t1.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(cold_res.items.len(), session_count.div_ceil(20));

    // Warm repeat query
    let t2 = Instant::now();
    let warm1_res = search_sessions_parallel(&targets, "kubernetes timeout", &idx);
    let warm_repeat_ms = t2.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(warm1_res.items.len(), cold_res.items.len());

    // Warm new query
    let t3 = Instant::now();
    let warm2_res = search_sessions_parallel(&targets, "postgresql deadlock", &idx);
    let warm_new_ms = t3.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(warm2_res.items.len(), session_count.div_ceil(25));

    let (indexed_count, index_bytes) = idx.stats();

    // 3. Orphan subagent diagnosis & cleanup (120 parents + 40 orphans)
    let orphan_tmp = std::env::temp_dir().join(format!("dsh-rs-orphan-{}", std::process::id()));
    let _ = fs::remove_dir_all(&orphan_tmp);
    let orphan_sessions = orphan_tmp.join("sessions");
    fs::create_dir_all(&orphan_sessions).unwrap();
    for i in 0..120 {
        let id = format!("parent-{i}");
        write_bench_jsonl(
            &orphan_sessions,
            &id,
            Some(&format!("/tmp/p-{}", i % 8)),
            base_time + (i as i64) * 1000,
            None,
            None,
            "hi",
            "ok",
            6,
            64,
            false,
        );
    }
    for i in 0..40 {
        let id = format!("orphan-{i}");
        write_bench_jsonl(
            &orphan_sessions,
            &id,
            Some(&format!("/tmp/p-{}", i % 8)),
            base_time + 200_000 + (i as i64) * 1000,
            Some("subagent"),
            Some(&format!("deleted-parent-{}", i % 5)),
            "subtask",
            "done",
            6,
            64,
            false,
        );
    }
    let orphan_store = ArchiveStore::open(orphan_tmp.clone(), false);
    let t_od = Instant::now();
    let od = orphan_store.diagnose_orphan_subagents();
    let orphan_diag_ms = t_od.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(od.count, 40);

    let t_oc = Instant::now();
    let oc = orphan_store.clean_orphan_subagents(None);
    let orphan_clean_ms = t_oc.elapsed().as_secs_f64() * 1000.0;
    assert_eq!(oc.cleaned_session_ids.len(), 40);

    // 4. 10 MB JSONL & ZSTD streaming session move
    let move_tmp = std::env::temp_dir().join(format!("dsh-rs-move-{}", std::process::id()));
    let _ = fs::remove_dir_all(&move_tmp);
    let move_sessions = move_tmp.join("sessions");
    fs::create_dir_all(&move_sessions).unwrap();
    let big_src = write_bench_jsonl(
        &move_sessions,
        "big-move-session",
        Some("/tmp/ws-src"),
        base_time,
        None,
        None,
        "big payload",
        "big reply",
        600,
        16_000,
        false,
    );
    let big_dst = move_tmp.join("big-moved.jsonl");
    let t_mv = Instant::now();
    rewrite_session_artifact_cwd_streaming(&big_src, &big_dst, "big-move-session", "/tmp/ws-dst", false)
        .unwrap();
    let move_10mb_jsonl_ms = t_mv.elapsed().as_secs_f64() * 1000.0;

    // 5. 100,000 date range checks (50 * 2000)
    let timestamps: Vec<i64> = (0..2000).map(|i| base_time + (i as i64) * 3_600_000).collect();
    let t_df = Instant::now();
    let start_b = parse_ymd_ms("2025-10-15", false);
    let end_b = parse_ymd_ms("2025-12-15", true);
    let mut df_hits = 0usize;
    for _ in 0..50 {
        for &ts in &timestamps {
            if matches_updated_range_bounds(ts, start_b, end_b) {
                df_hits += 1;
            }
        }
    }
    let date_filter_100k_ms = t_df.elapsed().as_secs_f64() * 1000.0;
    assert!(df_hits > 0);

    let rss_end = current_rss_bytes();

    // Cleanup temp dirs
    let _ = fs::remove_dir_all(&tmp_dir);
    let _ = fs::remove_dir_all(&orphan_tmp);
    let _ = fs::remove_dir_all(&move_tmp);

    let report = json!({
        "engine": format!("dsh-archive-rs {}", env!("CARGO_PKG_VERSION")),
        "benchSearch": {
            "lateHitDirectBatchMs": round3(late_hit_direct_ms),
            "noHitDirectBatchMs": round3(no_hit_direct_ms),
            "lateHitIndexedBatchMs": round3(late_hit_indexed_ms),
            "noHitIndexedBatchMs": round3(no_hit_indexed_ms),
        },
        "benchPerf": {
            "archivedMetadata160Ms": round3(metadata_ms),
            "searchCold160Ms": round3(cold_ms),
            "searchWarmRepeat160Ms": round3(warm_repeat_ms),
            "searchWarmNewQuery160Ms": round3(warm_new_ms),
            "orphanDiagnose160Ms": round3(orphan_diag_ms),
            "orphanClean40Ms": round3(orphan_clean_ms),
            "move10MbJsonlMs": round3(move_10mb_jsonl_ms),
            "dateFilter100kMs": round3(date_filter_100k_ms),
        },
        "memory": {
            "rssStartMb": round3(rss_start as f64 / (1024.0 * 1024.0)),
            "rssPeakMb": round3(rss_end as f64 / (1024.0 * 1024.0)),
            "indexedSessions": indexed_count,
            "indexHeapKb": round3(index_bytes as f64 / 1024.0),
        }
    });
    println!("{}", serde_json::to_string_pretty(&report).unwrap());
}

fn measure_median_ms(runs: usize, mut f: impl FnMut()) -> f64 {
    for _ in 0..3 {
        f();
    }
    let mut times = Vec::with_capacity(runs);
    for _ in 0..runs {
        let s = Instant::now();
        f();
        times.push(s.elapsed().as_secs_f64() * 1000.0);
    }
    times.sort_by(|a, b| a.total_cmp(b));
    times[runs / 2]
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}
