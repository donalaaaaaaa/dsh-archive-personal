use dsh_archive_rs::core::demo::seed_demo_dsh_home;
use dsh_archive_rs::core::encoding::{
    authorize_explorer_path, encode_jsonl_segment, is_session_log_filename, project_dir_name,
    sanitize_export_filename,
};
use dsh_archive_rs::core::index::CompactConversation;
use dsh_archive_rs::core::jsonl::{
    compress_zstd_frame_with_checksum, extract_conversation_from_jsonl_bytes,
    read_session_header_from_file, rewrite_session_artifact_cwd_streaming, scan_first_zstd_frame,
};
use dsh_archive_rs::core::search::{
    find_indexed_content_match, format_conversation_markdown, matches_updated_range,
    preview_conversation, CompiledQuery,
};
use dsh_archive_rs::core::store::ArchiveStore;
use dsh_archive_rs::core::types::{
    ArchiveManagerSettings, EntryLocation, FavoriteStarMode, MessageRole, TextMessage,
};

#[test]
fn encoding_matches_dsh_jsonl_contract() {
    assert_eq!(encode_jsonl_segment("."), "~002E");
    assert_eq!(encode_jsonl_segment(".."), "~002E~002E");
    assert_eq!(encode_jsonl_segment("abc_123-x.y"), "abc_123-x.y");
    assert_eq!(encode_jsonl_segment("im:chat/1"), "im~003Achat~002F1");
    assert_eq!(project_dir_name(None), "_no-cwd");
    assert_eq!(project_dir_name(Some("/workspace/app")), "--workspace-app--");

    assert!(is_session_log_filename("session.jsonl"));
    assert!(is_session_log_filename("session.jsonl.zstd"));
    assert!(is_session_log_filename("session.v2.jsonl"));
    assert!(is_session_log_filename("session.v12.jsonl.zstd"));
    assert!(!is_session_log_filename("session.v0.jsonl"));
    assert!(!is_session_log_filename("other.jsonl"));
}

#[test]
fn explorer_path_policy_blocks_unregistered_and_traversal() {
    let registered = vec!["/workspace/alpha".to_string(), "/workspace/beta".to_string()];
    assert!(authorize_explorer_path("/workspace/alpha", &registered).is_some());
    assert!(authorize_explorer_path("/workspace/alpha/", &registered).is_some());
    assert!(authorize_explorer_path("/workspace/alpha/../beta", &registered).is_some());
    assert!(authorize_explorer_path("/workspace/alpha/../etc", &registered).is_none());
    assert!(authorize_explorer_path("/etc/passwd", &registered).is_none());
}

#[test]
fn search_exact_and_unordered_multi_token() {
    let msgs = vec![
        TextMessage {
            seq: 1,
            role: MessageRole::User,
            text: "Investigate Kubernetes ingress timeout under load".into(),
        },
        TextMessage {
            seq: 2,
            role: MessageRole::Assistant,
            text: "Fixed PostgreSQL deadlock and Kubernetes ingress retry timeout".into(),
        },
    ];
    let conv = CompactConversation::from_messages(&msgs);

    // Exact phrase match
    let q1 = CompiledQuery::new("kubernetes ingress").unwrap();
    let m1 = find_indexed_content_match(&conv, &q1).expect("exact hit");
    assert_eq!(m1.seq, 1);
    assert_eq!(m1.hit_count, 2);

    // Unordered multi-token AND match across turns
    let q2 = CompiledQuery::new("deadlock timeout").unwrap();
    let m2 = find_indexed_content_match(&conv, &q2).expect("unordered hit");
    assert_eq!(m2.hit_count, 2);

    // Missing token returns None
    let q3 = CompiledQuery::new("kubernetes nonexistent").unwrap();
    assert!(find_indexed_content_match(&conv, &q3).is_none());
}

#[test]
fn preview_pagination_and_markdown_export() {
    let msgs: Vec<TextMessage> = (1..=15)
        .map(|i| TextMessage {
            seq: i,
            role: if i % 2 == 1 { MessageRole::User } else { MessageRole::Assistant },
            text: format!("Message turn #{i} with keyword rust-rewrite"),
        })
        .collect();
    let conv = CompactConversation::from_messages(&msgs);

    let initial = preview_conversation("sess-1", &conv, "", None, None);
    assert_eq!(initial.total_messages, 15);
    assert_eq!(initial.messages.len(), 8);
    assert!(initial.has_earlier);
    assert!(!initial.has_later);
    assert_eq!(initial.messages[0].seq, 8);

    let earlier = preview_conversation("sess-1", &conv, "", Some(initial.messages[0].seq), None);
    assert_eq!(earlier.messages.len(), 7);
    assert!(!earlier.has_earlier);
    assert!(earlier.has_later);
    assert_eq!(earlier.messages[0].seq, 1);

    let md = format_conversation_markdown(
        "sess-1234567890",
        Some("My / Unsafe: Title.md"),
        Some("/workspace/demo"),
        Some(true),
        Some(1_760_000_000_000),
        Some(1_760_000_060_000),
        &msgs[..2],
    );
    assert_eq!(md.filename, "My-Unsafe-Title-sess-123.md");
    assert!(md.markdown.starts_with("---\ntitle: \"My / Unsafe: Title.md\"\n"));
    assert!(md.markdown.contains("## #1 · User"));
    assert!(md.markdown.contains("## #2 · Assistant"));
    assert_eq!(sanitize_export_filename(Some(""), "abc"), "session-abc.md");
}

#[test]
fn date_range_filtering_works() {
    let oct20 = 1_760_918_400_000i64; // 2025-10-20T00:00:00Z
    assert!(matches_updated_range(oct20, "2025-10-15", "2025-10-25"));
    assert!(!matches_updated_range(oct20, "2025-10-21", "2025-10-25"));
    assert!(!matches_updated_range(oct20, "2025-10-25", "2025-10-15")); // inverted range
}

#[test]
fn zstd_first_frame_rewrite_preserves_second_frame() {
    let dir = tempfile::tempdir().unwrap();
    let src = dir.path().join("session.jsonl.zstd");
    let dst = dir.path().join("moved.jsonl.zstd");

    let line0 = b"{\"type\":\"session/header\",\"version\":1,\"id\":\"s-zstd\",\"createdAt\":1760000000000,\"cwd\":\"/old/ws\"}\n";
    let line1 = b"{\"type\":\"user/message\",\"seq\":1,\"data\":{\"message\":{\"role\":\"user\",\"content\":\"hello zstd\"}}}\n";
    let f0 = compress_zstd_frame_with_checksum(line0).unwrap();
    let f1 = compress_zstd_frame_with_checksum(line1).unwrap();
    let mut raw = Vec::new();
    raw.extend_from_slice(&f0);
    raw.extend_from_slice(&f1);
    std::fs::write(&src, &raw).unwrap();

    let (_, end0) = scan_first_zstd_frame(&raw).unwrap();
    assert_eq!(end0, f0.len());

    rewrite_session_artifact_cwd_streaming(&src, &dst, "s-zstd", "/new/ws", true).unwrap();
    let hdr = read_session_header_from_file(&dst).unwrap();
    assert_eq!(hdr.id, "s-zstd");
    assert_eq!(hdr.cwd.as_deref(), Some("/new/ws"));

    let moved_bytes = std::fs::read(&dst).unwrap();
    let (_, new_end0) = scan_first_zstd_frame(&moved_bytes).unwrap();
    // Frame 1 bytes must be IDENTICAL (zero recompression!)
    assert_eq!(&moved_bytes[new_end0..], f1.as_slice());

    let plain = dsh_archive_rs::core::jsonl::decompress_zstd_all(&moved_bytes).unwrap();
    let (_, msgs) = extract_conversation_from_jsonl_bytes(&plain).unwrap();
    assert_eq!(msgs.len(), 1);
    assert_eq!(msgs[0].text, "hello zstd");
}

#[test]
fn end_to_end_demo_store_lifecycle() {
    let tmp = tempfile::tempdir().unwrap();
    seed_demo_dsh_home(tmp.path()).unwrap();
    let store = ArchiveStore::open(tmp.path().to_path_buf(), true);

    let sessions = store.list_sessions();
    assert_eq!(sessions.len(), 10);

    // Full-text search across zstd & jsonl
    let all_ids: Vec<String> = sessions.iter().map(|s| s.id.clone()).collect();
    let res = store.search_content(&all_ids, "kubernetes timeout");
    assert!(res.items.iter().any(|h| h.session_id == "sess-k8s-ingress-02"));

    // Preview & export
    let prev = store.preview_session("sess-rust-simd-01", "zstd", None, None).unwrap();
    assert_eq!(prev.total_messages, 6);
    let exp = store.export_markdown("sess-rust-simd-01").unwrap();
    assert_eq!(exp.message_count, 6);
    assert!(exp.markdown.contains("CompactConversation"));

    // Idle candidates (30d excludes favorites & recent)
    let idle = store.idle_candidates(30);
    assert_eq!(idle.len(), 2);

    // Archive + Undo
    let arch = store.batch_archive(&idle, Some(30));
    assert_eq!(arch.succeeded.len(), 2);
    assert_eq!(store.undoable_archive_count(), 2);
    let undone = store.undo_last_archive();
    assert_eq!(undone.succeeded.len(), 2);

    // Cross-workspace move on a zstd session
    let moved = store
        .move_session_to_workspace("sess-rust-simd-01", "ws-obsidian-pkm")
        .unwrap();
    assert!(moved.ok && moved.moved && !moved.already_cwd);

    // Orphan diagnosis & cleanup
    let orphans = store.diagnose_orphan_subagents();
    assert_eq!(orphans.count, 3);
    let cleaned = store.clean_orphan_subagents(None);
    assert_eq!(cleaned.cleaned_session_ids.len(), 3);
    assert_eq!(store.diagnose_orphan_subagents().count, 0);

    // Settings persistence
    let saved = store
        .update_settings(ArchiveManagerSettings {
            entry_location: EntryLocation::Both,
            sidebar_entry: true,
            sidebar_favorite_star: FavoriteStarMode::Favorites,
            auto_check_updates: true,
            update_channel: "stable".to_string(),
        })
        .unwrap();
    assert_eq!(saved.entry_location, EntryLocation::Both);
    assert_eq!(saved.sidebar_favorite_star, FavoriteStarMode::Favorites);
    assert!(saved.auto_check_updates);
}
