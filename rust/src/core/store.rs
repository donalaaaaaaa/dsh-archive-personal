use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Utc;
use parking_lot::RwLock;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

use crate::core::encoding::{
    authorize_explorer_path, encode_jsonl_segment, is_session_log_filename, normalize_path_key,
    project_dir_name,
};
use crate::core::index::ColdConversationIndex;
use crate::core::jsonl::{
    read_session_header_from_file, rewrite_session_artifact_cwd_streaming,
};
use crate::core::search::{
    format_conversation_markdown, preview_conversation, search_sessions_parallel,
};
use crate::core::types::{
    ArchiveManagerSettings, ArchivePreviewResult, BatchResult, CacheDiagnosis, CacheDiagnosisItem,
    EngineMetrics, ExportMarkdownResult, OrphanCleanResult, OrphanDiagnosis, OrphanItem,
    PluginUpdateStatus, SearchResult, SessionFailure, SessionHeader, SessionMoveResult,
    SessionSummary, WorkspaceInfo,
};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ArchiveStateFile {
    #[serde(default)]
    archived_session_ids: Vec<String>,
    #[serde(default)]
    favorite_session_ids: Vec<String>,
    #[serde(default)]
    workspaces: Vec<WorkspaceInfo>,
}

#[derive(Debug, Clone)]
struct DiscoveredSession {
    header: SessionHeader,
    file_path: PathBuf,
    dir_path: PathBuf,
    size_bytes: u64,
    updated_at_ms: i64,
    is_zstd: bool,
    title_hint: String,
}

/// Core DSH Archive Engine: manages sessions on disk, workspaces, archived IDs, favorites,
/// settings, bounded LRU cold index, orphan subagents, and atomic cross-workspace moves.
pub struct ArchiveStore {
    dsh_home: PathBuf,
    sessions_root: PathBuf,
    spill_root: PathBuf,
    demo_mode: bool,
    index: ColdConversationIndex,
    state: RwLock<ArchiveStateFile>,
    settings: RwLock<ArchiveManagerSettings>,
    discovered: RwLock<HashMap<String, DiscoveredSession>>,
    last_archive_batch: RwLock<Vec<String>>,
    last_search_us: AtomicU64,
}

impl ArchiveStore {
    pub fn open(dsh_home: PathBuf, demo_mode: bool) -> Self {
        let sessions_root = dsh_home.join("sessions");
        let spill_root = dsh_home.join("spill");
        let store = Self {
            dsh_home,
            sessions_root,
            spill_root,
            demo_mode,
            index: ColdConversationIndex::default_bounded(),
            state: RwLock::new(ArchiveStateFile::default()),
            settings: RwLock::new(ArchiveManagerSettings::default()),
            discovered: RwLock::new(HashMap::new()),
            last_archive_batch: RwLock::new(Vec::new()),
            last_search_us: AtomicU64::new(0),
        };
        store.reload_all();
        store
    }

    pub fn dsh_home(&self) -> &Path {
        &self.dsh_home
    }

    pub fn sessions_root(&self) -> &Path {
        &self.sessions_root
    }

    fn settings_path(&self) -> PathBuf {
        self.dsh_home.join("archive-manager").join("settings.json")
    }

    fn state_path(&self) -> PathBuf {
        self.dsh_home.join("archive-manager").join("state.json")
    }

    /// Scans `$DSH_HOME/sessions`, loads `settings.json` and `state.json`, and synthesizes
    /// workspaces from on-disk `cwd` values if not explicitly persisted yet.
    pub fn reload_all(&self) {
        let settings = load_json_or_default::<ArchiveManagerSettings>(&self.settings_path());
        *self.settings.write() = settings;

        let mut persisted = load_json_or_default::<ArchiveStateFile>(&self.state_path());
        let found = scan_sessions_root(&self.sessions_root);

        // Auto-discover workspaces from session headers if missing
        let mut ws_by_norm: HashMap<String, usize> = HashMap::new();
        for (idx, ws) in persisted.workspaces.iter().enumerate() {
            if let Some(norm) = normalize_path_key(&ws.path) {
                ws_by_norm.insert(norm, idx);
            }
        }

        let mut dirty_ws = false;
        for sess in found.values() {
            if sess.header.origin.as_deref() == Some("subagent") {
                continue;
            }
            if let Some(ref cwd) = sess.header.cwd {
                if let Some(norm) = normalize_path_key(cwd) {
                    if let Some(&idx) = ws_by_norm.get(&norm) {
                        if !persisted.workspaces[idx].session_ids.contains(&sess.header.id) {
                            persisted.workspaces[idx].session_ids.push(sess.header.id.clone());
                            dirty_ws = true;
                        }
                    } else {
                        let title = Path::new(cwd)
                            .file_name()
                            .and_then(|s| s.to_str())
                            .filter(|s| !s.is_empty())
                            .unwrap_or(cwd)
                            .to_string();
                        let ws_id = format!("ws-{}", encode_jsonl_segment(&title));
                        let idx = persisted.workspaces.len();
                        persisted.workspaces.push(WorkspaceInfo {
                            id: ws_id,
                            title,
                            path: cwd.clone(),
                            session_ids: vec![sess.header.id.clone()],
                            updated_at: Some(Utc::now().to_rfc3339()),
                        });
                        ws_by_norm.insert(norm, idx);
                        dirty_ws = true;
                    }
                }
            }
        }

        // Prune unknown archived/favorite/workspace IDs whose artifacts no longer exist on disk
        let before_arch = persisted.archived_session_ids.len();
        persisted.archived_session_ids.retain(|id| found.contains_key(id));
        let before_fav = persisted.favorite_session_ids.len();
        persisted.favorite_session_ids.retain(|id| found.contains_key(id));
        for ws in &mut persisted.workspaces {
            ws.session_ids.retain(|id| found.contains_key(id));
        }
        if dirty_ws
            || persisted.archived_session_ids.len() != before_arch
            || persisted.favorite_session_ids.len() != before_fav
        {
            let _ = save_json_atomic(&self.state_path(), &persisted);
        }

        *self.discovered.write() = found;
        *self.state.write() = persisted;
    }

    pub fn list_workspaces(&self) -> Vec<WorkspaceInfo> {
        self.state.read().workspaces.clone()
    }

    pub fn list_sessions(&self) -> Vec<SessionSummary> {
        let state = self.state.read();
        let discovered = self.discovered.read();
        let archived_order: HashMap<&str, usize> = state
            .archived_session_ids
            .iter()
            .enumerate()
            .map(|(i, id)| (id.as_str(), i))
            .collect();
        let fav_set: HashSet<&str> = state
            .favorite_session_ids
            .iter()
            .map(String::as_str)
            .collect();
        let mut session_to_ws: HashMap<&str, &str> = HashMap::new();
        for ws in &state.workspaces {
            for sid in &ws.session_ids {
                session_to_ws.entry(sid.as_str()).or_insert(ws.id.as_str());
            }
        }

        let mut list: Vec<SessionSummary> = discovered
            .values()
            .filter(|s| s.header.origin.as_deref() != Some("subagent"))
            .map(|s| {
                let id = s.header.id.as_str();
                let ord = archived_order.get(id).copied();
                SessionSummary {
                    id: s.header.id.clone(),
                    title: s.title_hint.clone(),
                    cwd: s.header.cwd.clone(),
                    workspace_id: session_to_ws.get(id).map(|w| (*w).to_string()),
                    created_at: s.header.created_at,
                    updated_at: s.updated_at_ms,
                    origin: s.header.origin.clone(),
                    parent_session: s.header.parent_session.clone(),
                    archived: ord.is_some(),
                    archived_order: ord,
                    favorite: fav_set.contains(id),
                    message_count: None,
                    size_bytes: s.size_bytes,
                    format: if s.is_zstd {
                        "jsonl.zstd".to_string()
                    } else {
                        "jsonl".to_string()
                    },
                    running: false,
                    running_subagent_count: 0,
                    pending_interaction: false,
                    main_view_retained: false,
                }
            })
            .collect();

        list.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then_with(|| a.id.cmp(&b.id)));
        list
    }

    pub fn search_content(&self, session_ids: &[String], query: &str) -> SearchResult {
        let targets: Vec<(String, PathBuf)> = {
            let discovered = self.discovered.read();
            let mut seen = HashSet::with_capacity(session_ids.len());
            session_ids
                .iter()
                .filter(|id| seen.insert((*id).clone()))
                .filter_map(|id| discovered.get(id).map(|d| (id.clone(), d.file_path.clone())))
                .collect()
        };
        let res = search_sessions_parallel(&targets, query, &self.index);
        self.last_search_us.store(res.elapsed_us, Ordering::Relaxed);
        res
    }

    pub fn preview_session(
        &self,
        session_id: &str,
        query: &str,
        before_seq: Option<u64>,
        after_seq: Option<u64>,
    ) -> Result<ArchivePreviewResult, String> {
        let path = self
            .discovered
            .read()
            .get(session_id)
            .map(|d| d.file_path.clone())
            .ok_or_else(|| format!("会话不存在: {session_id}"))?;
        let conv = self
            .index
            .get_or_load(session_id, &path)
            .map_err(|e| format!("读取会话失败: {e}"))?;
        Ok(preview_conversation(session_id, &conv, query, before_seq, after_seq))
    }

    pub fn export_markdown(&self, session_id: &str) -> Result<ExportMarkdownResult, String> {
        let (path, header, title, updated_at) = {
            let disc = self.discovered.read();
            let entry = disc
                .get(session_id)
                .ok_or_else(|| format!("会话不存在: {session_id}"))?;
            (
                entry.file_path.clone(),
                entry.header.clone(),
                entry.title_hint.clone(),
                entry.updated_at_ms,
            )
        };
        let archived = self
            .state
            .read()
            .archived_session_ids
            .iter()
            .any(|id| id == session_id);
        let conv = self
            .index
            .get_or_load(session_id, &path)
            .map_err(|e| format!("读取会话失败: {e}"))?;
        let messages = conv.to_text_messages();
        Ok(format_conversation_markdown(
            session_id,
            Some(&title),
            header.cwd.as_deref(),
            Some(archived),
            Some(header.created_at),
            Some(updated_at),
            &messages,
        ))
    }

    pub fn set_favorite(&self, session_id: &str, favorite: bool) -> Result<Vec<String>, String> {
        if favorite && !self.discovered.read().contains_key(session_id) {
            return Err("会话不存在，无法收藏".to_string());
        }
        let mut state = self.state.write();
        if favorite {
            if !state.favorite_session_ids.iter().any(|id| id == session_id) {
                state.favorite_session_ids.push(session_id.to_string());
            }
        } else {
            state.favorite_session_ids.retain(|id| id != session_id);
        }
        let _ = save_json_atomic(&self.state_path(), &*state);
        Ok(state.favorite_session_ids.clone())
    }

    pub fn favorites(&self) -> Vec<String> {
        self.state.read().favorite_session_ids.clone()
    }

    pub fn settings(&self) -> ArchiveManagerSettings {
        self.settings.read().clone()
    }

    pub fn update_settings(&self, next: ArchiveManagerSettings) -> Result<ArchiveManagerSettings, String> {
        let channel = if next.update_channel == "prerelease" {
            "prerelease".to_string()
        } else {
            "stable".to_string()
        };
        let normalized = ArchiveManagerSettings {
            entry_location: next.entry_location,
            sidebar_entry: !matches!(next.entry_location, crate::core::types::EntryLocation::Settings),
            sidebar_favorite_star: next.sidebar_favorite_star,
            auto_check_updates: next.auto_check_updates,
            update_channel: channel,
        };
        save_json_atomic(&self.settings_path(), &normalized)
            .map_err(|e| format!("保存设置失败: {e}"))?;
        *self.settings.write() = normalized.clone();
        Ok(normalized)
    }

    /// Checks GitHub Releases (`donalaaaaaaa/dsh-archive-personal`) for newer plugin/binary releases.
    pub fn check_plugin_update(&self) -> PluginUpdateStatus {
        const REPO: &str = "donalaaaaaaa/dsh-archive-personal";
        let current = env!("CARGO_PKG_VERSION").to_string();
        let fallback_url = format!("https://github.com/{REPO}/releases");
        let output = Command::new("curl")
            .args([
                "-fsSL",
                "--max-time",
                "10",
                "-H",
                "Accept: application/vnd.github+json",
                "-H",
                &format!("User-Agent: dsh-archive-rs/{current}"),
                &format!("https://api.github.com/repos/{REPO}/releases/latest"),
            ])
            .output();
        let Ok(out) = output else {
            return PluginUpdateStatus {
                current_version: current,
                latest_version: None,
                has_update: false,
                repo: REPO.to_string(),
                release_url: fallback_url,
                asset_name: None,
                asset_url: None,
                error: Some("无法调用网络检查工具".to_string()),
            };
        };
        if !out.status.success() {
            return PluginUpdateStatus {
                current_version: current,
                latest_version: None,
                has_update: false,
                repo: REPO.to_string(),
                release_url: fallback_url,
                asset_name: None,
                asset_url: None,
                error: Some(String::from_utf8_lossy(&out.stderr).trim().to_string()),
            };
        }
        let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
            return PluginUpdateStatus {
                current_version: current,
                latest_version: None,
                has_update: false,
                repo: REPO.to_string(),
                release_url: fallback_url,
                asset_name: None,
                asset_url: None,
                error: Some("解析 GitHub Release 响应失败".to_string()),
            };
        };
        let tag = val.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
        let latest = tag.trim().trim_start_matches(['v', 'V']).to_string();
        let release_url = val
            .get("html_url")
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned)
            .unwrap_or(fallback_url);
        let tgz_asset = val
            .get("assets")
            .and_then(|a| a.as_array())
            .and_then(|arr| {
                arr.iter().find(|a| {
                    a.get("name")
                        .and_then(|n| n.as_str())
                        .is_some_and(|n| n.ends_with(".tgz"))
                })
            });
        let asset_name = tgz_asset
            .and_then(|a| a.get("name"))
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned);
        let asset_url = tgz_asset
            .and_then(|a| a.get("browser_download_url"))
            .and_then(|v| v.as_str())
            .map(ToOwned::to_owned);
        let has_update = !latest.is_empty() && compare_semver_simple(&latest, &current) > 0;
        PluginUpdateStatus {
            current_version: current,
            latest_version: if latest.is_empty() { None } else { Some(latest) },
            has_update,
            repo: REPO.to_string(),
            release_url,
            asset_name,
            asset_url,
            error: None,
        }
    }

    /// Idle archive candidate check matching `idleArchiveCandidate` in `archive-organizer.ts`.
    pub fn idle_candidates(&self, days: u32) -> Vec<String> {
        if days < 1 || days > 36500 {
            return Vec::new();
        }
        let now_ms = now_epoch_ms();
        let cutoff = now_ms - (days as i64) * 86_400_000;
        let state = self.state.read();
        let archived: HashSet<&str> = state.archived_session_ids.iter().map(String::as_str).collect();
        let favorites: HashSet<&str> = state.favorite_session_ids.iter().map(String::as_str).collect();
        self.discovered
            .read()
            .values()
            .filter(|s| {
                let id = s.header.id.as_str();
                s.header.origin.as_deref() != Some("subagent")
                    && !archived.contains(id)
                    && !favorites.contains(id)
                    && s.updated_at_ms <= cutoff
            })
            .map(|s| s.header.id.clone())
            .collect()
    }

    pub fn batch_archive(&self, ids: &[String], idle_days: Option<u32>) -> BatchResult {
        let mut seen = HashSet::new();
        let requested: Vec<String> = ids
            .iter()
            .filter(|id| !id.is_empty() && seen.insert((*id).clone()))
            .cloned()
            .collect();
        let mut succeeded = Vec::new();
        let mut skipped = Vec::new();
        let failures = Vec::new();
        let cutoff = idle_days.map(|d| now_epoch_ms() - (d as i64) * 86_400_000);

        let discovered = self.discovered.read();
        let mut state = self.state.write();
        let favs: HashSet<String> = state.favorite_session_ids.iter().cloned().collect();
        let mut archived_set: HashSet<String> = state.archived_session_ids.iter().cloned().collect();

        for id in &requested {
            if archived_set.contains(id) {
                skipped.push(id.clone());
                continue;
            }
            let Some(sess) = discovered.get(id) else {
                skipped.push(id.clone());
                continue;
            };
            if let Some(cut) = cutoff {
                if favs.contains(id) || sess.updated_at_ms > cut {
                    skipped.push(id.clone());
                    continue;
                }
            }
            state.archived_session_ids.push(id.clone());
            archived_set.insert(id.clone());
            succeeded.push(id.clone());
        }

        if !succeeded.is_empty() {
            let _ = save_json_atomic(&self.state_path(), &*state);
            *self.last_archive_batch.write() = succeeded.clone();
        }

        BatchResult {
            requested,
            succeeded,
            skipped,
            failures,
            remaining: Vec::new(),
        }
    }

    pub fn batch_restore(&self, ids: &[String]) -> BatchResult {
        let mut seen = HashSet::new();
        let requested: Vec<String> = ids
            .iter()
            .filter(|id| !id.is_empty() && seen.insert((*id).clone()))
            .cloned()
            .collect();
        let mut succeeded = Vec::new();
        let mut skipped = Vec::new();

        let mut state = self.state.write();
        let mut archived_set: HashSet<String> = state.archived_session_ids.iter().cloned().collect();
        for id in &requested {
            if archived_set.remove(id) {
                succeeded.push(id.clone());
            } else {
                skipped.push(id.clone());
            }
        }
        if !succeeded.is_empty() {
            let removed: HashSet<&str> = succeeded.iter().map(String::as_str).collect();
            state
                .archived_session_ids
                .retain(|id| !removed.contains(id.as_str()));
            let _ = save_json_atomic(&self.state_path(), &*state);
            self.last_archive_batch
                .write()
                .retain(|id| !removed.contains(id.as_str()));
        }

        BatchResult {
            requested,
            succeeded,
            skipped,
            failures: Vec::new(),
            remaining: Vec::new(),
        }
    }

    pub fn undo_last_archive(&self) -> BatchResult {
        let batch = self.last_archive_batch.read().clone();
        self.batch_restore(&batch)
    }

    pub fn undoable_archive_count(&self) -> usize {
        let state = self.state.read();
        let archived: HashSet<&str> = state.archived_session_ids.iter().map(String::as_str).collect();
        self.last_archive_batch
            .read()
            .iter()
            .filter(|id| archived.contains(id.as_str()))
            .count()
    }

    /// Permanently deletes sessions, their descendant subagents, and spill artifacts safely
    /// (with symlink traversal protection matching `removeTranscriptDirectory`).
    pub fn batch_delete(&self, ids: &[String]) -> BatchResult {
        let mut seen = HashSet::new();
        let requested: Vec<String> = ids
            .iter()
            .filter(|id| !id.is_empty() && seen.insert((*id).clone()))
            .cloned()
            .collect();

        let mut succeeded = Vec::new();
        let mut skipped = Vec::new();
        let mut failures = Vec::new();
        let mut remaining = Vec::new();

        for id in &requested {
            match self.delete_session_single(id) {
                Ok(true) => succeeded.push(id.clone()),
                Ok(false) => skipped.push(id.clone()),
                Err(msg) => {
                    failures.push(SessionFailure {
                        session_id: id.clone(),
                        message: msg,
                    });
                    remaining.push(id.clone());
                }
            }
        }

        BatchResult {
            requested,
            succeeded,
            skipped,
            failures,
            remaining,
        }
    }

    fn delete_session_single(&self, session_id: &str) -> Result<bool, String> {
        // Find target + any subagent descendants
        let (target_opt, descendants) = {
            let disc = self.discovered.read();
            let target = disc.get(session_id).cloned();
            let mut kids = Vec::new();
            for s in disc.values() {
                if s.header.origin.as_deref() == Some("subagent")
                    && s.header.parent_session.as_deref() == Some(session_id)
                {
                    kids.push(s.clone());
                }
            }
            (target, kids)
        };

        let Some(target) = target_opt else {
            self.cleanup_bookkeeping(session_id);
            return Ok(false);
        };

        // Cascade delete subagents first
        for child in descendants {
            let _ = remove_session_dir_safely(&child.dir_path, &child.file_path);
            self.clean_spill(&child.header.id);
            self.cleanup_bookkeeping(&child.header.id);
        }

        remove_session_dir_safely(&target.dir_path, &target.file_path)?;
        self.clean_spill(session_id);
        self.cleanup_bookkeeping(session_id);
        Ok(true)
    }

    fn clean_spill(&self, session_id: &str) {
        let dir = self.spill_root.join(encode_jsonl_segment(session_id));
        let _ = fs::remove_dir_all(dir);
    }

    fn cleanup_bookkeeping(&self, session_id: &str) {
        self.index.invalidate(session_id);
        self.discovered.write().remove(session_id);
        self.last_archive_batch.write().retain(|id| id != session_id);
        let mut state = self.state.write();
        state.archived_session_ids.retain(|id| id != session_id);
        state.favorite_session_ids.retain(|id| id != session_id);
        for ws in &mut state.workspaces {
            ws.session_ids.retain(|id| id != session_id);
        }
        let _ = save_json_atomic(&self.state_path(), &*state);
    }

    /// Cross-workspace session move with streaming first-line/first-frame `cwd` rewrite,
    /// atomic backup, stage, rename, and full rollback on failure.
    pub fn move_session_to_workspace(
        &self,
        session_id: &str,
        target_workspace_id: &str,
    ) -> Result<SessionMoveResult, String> {
        let clean_id = session_id.trim();
        let clean_ws = target_workspace_id.trim();
        if clean_id.is_empty() || clean_ws.is_empty() {
            return Err("sessionId 和 targetWorkspaceId 必须是非空字符串".to_string());
        }

        let target_ws = {
            let state = self.state.read();
            state
                .workspaces
                .iter()
                .find(|w| w.id == clean_ws || w.path == clean_ws)
                .cloned()
                .ok_or_else(|| format!("目标工作区不存在: {clean_ws}"))?
        };

        let sess = self
            .discovered
            .read()
            .get(clean_id)
            .cloned()
            .ok_or_else(|| format!("无法获取会话 {clean_id} 的元数据"))?;

        if sess.header.origin.as_deref() == Some("subagent") {
            return Err("子代理（subagent）会话不支持跨工作区移动。".to_string());
        }

        self.index.invalidate(clean_id);

        let cur_norm = sess.header.cwd.as_deref().and_then(normalize_path_key);
        let tgt_norm = normalize_path_key(&target_ws.path);
        if cur_norm.is_some() && cur_norm == tgt_norm {
            self.relink_workspace_session(clean_id, &target_ws.id);
            return Ok(SessionMoveResult {
                ok: true,
                moved: true,
                already_cwd: true,
                session_id: clean_id.to_string(),
                to_workspace_id: target_ws.id,
                to_workspace_title: target_ws.title,
                to_workspace_path: target_ws.path,
            });
        }

        let proj = project_dir_name(Some(&target_ws.path));
        let seg = encode_jsonl_segment(clean_id);
        let tgt_dir = self.sessions_root.join(&proj).join(&seg);
        let file_name = sess
            .file_path
            .file_name()
            .ok_or_else(|| "无法解析源文件名".to_string())?;
        let tgt_file = tgt_dir.join(file_name);

        if tgt_file.exists() {
            return Err(format!(
                "目标工作区已存在同名会话工件，拒绝覆盖: {}",
                tgt_file.display()
            ));
        }

        let backup_root = self.dsh_home.join("dsham-move-backup");
        fs::create_dir_all(&backup_root).map_err(|e| format!("创建备份目录失败: {e}"))?;
        let backup_dir = backup_root.join(format!(
            "{}-{}-{}",
            encode_jsonl_segment(clean_id),
            std::process::id(),
            now_epoch_ms()
        ));

        // 1. Stream-rewrite to stage file inside target dir first (zero full-file RAM copy!)
        fs::create_dir_all(&tgt_dir).map_err(|e| format!("创建目标目录失败: {e}"))?;
        let stage_file = tgt_dir.join(format!(".stage-{}-{}", std::process::id(), now_epoch_ms()));
        if let Err(err) = rewrite_session_artifact_cwd_streaming(
            &sess.file_path,
            &stage_file,
            clean_id,
            &target_ws.path,
            sess.is_zstd,
        ) {
            let _ = fs::remove_file(&stage_file);
            let _ = fs::remove_dir_all(&tgt_dir);
            return Err(err);
        }

        // Verify non-empty staged artifact
        let stage_size = fs::metadata(&stage_file).map(|m| m.len()).unwrap_or(0);
        if stage_size == 0 {
            let _ = fs::remove_file(&stage_file);
            let _ = fs::remove_dir_all(&tgt_dir);
            return Err("目标写入工件为空".to_string());
        }

        // 2. Atomically move source dir to backup, then publish staged file -> target file
        if let Err(err) = fs::rename(&sess.dir_path, &backup_dir) {
            let _ = fs::remove_file(&stage_file);
            let _ = fs::remove_dir_all(&tgt_dir);
            return Err(format!("备份原会话目录失败: {err}"));
        }

        if let Err(err) = fs::rename(&stage_file, &tgt_file) {
            // Rollback!
            let _ = fs::remove_file(&stage_file);
            let _ = fs::remove_dir_all(&tgt_dir);
            let _ = fs::rename(&backup_dir, &sess.dir_path);
            return Err(format!("提交新会话文件失败并已回滚: {err}"));
        }

        let _ = fs::remove_dir_all(&backup_dir);

        // 3. Update in-memory & persisted state
        {
            let mut disc = self.discovered.write();
            if let Some(entry) = disc.get_mut(clean_id) {
                entry.header.cwd = Some(target_ws.path.clone());
                entry.dir_path = tgt_dir;
                entry.file_path = tgt_file;
                entry.size_bytes = stage_size;
            }
        }
        self.relink_workspace_session(clean_id, &target_ws.id);
        self.index.invalidate(clean_id);

        Ok(SessionMoveResult {
            ok: true,
            moved: true,
            already_cwd: false,
            session_id: clean_id.to_string(),
            to_workspace_id: target_ws.id,
            to_workspace_title: target_ws.title,
            to_workspace_path: target_ws.path,
        })
    }

    fn relink_workspace_session(&self, session_id: &str, target_ws_id: &str) {
        let mut state = self.state.write();
        for ws in &mut state.workspaces {
            if ws.id == target_ws_id {
                if !ws.session_ids.iter().any(|id| id == session_id) {
                    ws.session_ids.push(session_id.to_string());
                }
            } else {
                ws.session_ids.retain(|id| id != session_id);
            }
        }
        let _ = save_json_atomic(&self.state_path(), &*state);
    }

    /// Diagnoses orphan subagents (`origin == "subagent"` whose `parentSession` no longer exists)
    /// and computes their total disk usage in parallel via Rayon.
    pub fn diagnose_orphan_subagents(&self) -> OrphanDiagnosis {
        let disc = self.discovered.read();
        let candidates: Vec<&DiscoveredSession> = disc
            .values()
            .filter(|s| {
                s.header.origin.as_deref() == Some("subagent")
                    && s.header
                        .parent_session
                        .as_deref()
                        .is_some_and(|p| !p.is_empty() && !disc.contains_key(p))
            })
            .collect();

        let spill_root = &self.spill_root;
        let items: Vec<OrphanItem> = candidates
            .par_iter()
            .map(|s| {
                let mut total = estimate_path_size(&s.dir_path, 4);
                let spill = spill_root.join(encode_jsonl_segment(&s.header.id));
                if spill.exists() {
                    total += estimate_path_size(&spill, 4);
                }
                OrphanItem {
                    session_id: s.header.id.clone(),
                    parent_session_id: s.header.parent_session.clone().unwrap_or_default(),
                    created_at: s.header.created_at,
                    size_bytes: total,
                }
            })
            .collect();

        let total_size_bytes = items.iter().map(|i| i.size_bytes).sum();
        OrphanDiagnosis {
            count: items.len(),
            items,
            total_size_bytes,
        }
    }

    pub fn clean_orphan_subagents(&self, explicit_ids: Option<&[String]>) -> OrphanCleanResult {
        let diag = self.diagnose_orphan_subagents();
        let orphan_set: HashSet<String> = diag.items.iter().map(|i| i.session_id.clone()).collect();
        let target_ids: Vec<String> = match explicit_ids {
            Some(ids) => ids.to_vec(),
            None => diag.items.into_iter().map(|i| i.session_id).collect(),
        };

        let mut cleaned = Vec::new();
        let mut skipped = Vec::new();
        let mut failures = Vec::new();

        for id in target_ids {
            if !orphan_set.contains(&id) {
                if explicit_ids.is_some() {
                    skipped.push(id);
                }
                continue;
            }
            match self.delete_session_single(&id) {
                Ok(true) => cleaned.push(id),
                Ok(false) => skipped.push(id),
                Err(message) => failures.push(SessionFailure {
                    session_id: id,
                    message,
                }),
            }
        }

        OrphanCleanResult {
            cleaned_session_ids: cleaned,
            skipped_session_ids: skipped,
            failures,
        }
    }

    /// Diagnoses sessions with missing title or unreadable logs.
    pub fn diagnose_session_caches(&self) -> CacheDiagnosis {
        let disc = self.discovered.read();
        let items: Vec<CacheDiagnosisItem> = disc
            .values()
            .filter(|s| {
                s.header.origin.is_none()
                    && !s.header.id.starts_with("im:")
                    && s.header.title.as_deref().map(str::trim).unwrap_or("").is_empty()
            })
            .map(|s| CacheDiagnosisItem {
                session_id: s.header.id.clone(),
                reason: "missing_title_projection".to_string(),
            })
            .collect();
        CacheDiagnosis {
            count: items.len(),
            items,
        }
    }

    /// Opens an authorized workspace directory in the host OS file explorer.
    pub fn open_in_explorer(&self, requested_path: &str) -> Result<String, String> {
        let registered: Vec<String> = self
            .state
            .read()
            .workspaces
            .iter()
            .map(|w| w.path.clone())
            .collect();
        let authorized = authorize_explorer_path(requested_path, &registered)
            .ok_or_else(|| "仅允许打开已注册的工作区目录。".to_string())?;
        let via = if cfg!(target_os = "windows") {
            Command::new("explorer").arg(&authorized).spawn().map_err(|e| e.to_string())?;
            "explorer"
        } else if cfg!(target_os = "macos") {
            Command::new("open").arg(&authorized).spawn().map_err(|e| e.to_string())?;
            "open"
        } else {
            Command::new("xdg-open").arg(&authorized).spawn().map_err(|e| e.to_string())?;
            "xdg-open"
        };
        Ok(via.to_string())
    }

    pub fn metrics(&self) -> EngineMetrics {
        let (indexed_sessions, index_bytes) = self.index.stats();
        let state = self.state.read();
        let total_sessions = self
            .discovered
            .read()
            .values()
            .filter(|s| s.header.origin.as_deref() != Some("subagent"))
            .count();
        EngineMetrics {
            rss_bytes: current_rss_bytes(),
            indexed_sessions,
            index_bytes,
            total_sessions,
            archived_sessions: state.archived_session_ids.len(),
            favorite_sessions: state.favorite_session_ids.len(),
            last_search_us: self.last_search_us.load(Ordering::Relaxed),
            dsh_home: self.dsh_home.display().to_string(),
            demo_mode: self.demo_mode,
            version: env!("CARGO_PKG_VERSION"),
        }
    }
}

/// Scans `<sessions_root>/<project>/<session_dir>/session*.jsonl(.zstd)` in parallel via Rayon.
fn scan_sessions_root(root: &Path) -> HashMap<String, DiscoveredSession> {
    let Ok(proj_entries) = fs::read_dir(root) else {
        return HashMap::new();
    };
    let mut candidate_files: Vec<(PathBuf, PathBuf)> = Vec::new();

    for proj in proj_entries.flatten() {
        let proj_path = proj.path();
        if !proj_path.is_dir() {
            continue;
        }
        let Ok(sess_dirs) = fs::read_dir(&proj_path) else {
            continue;
        };
        for sdir in sess_dirs.flatten() {
            let sdir_path = sdir.path();
            if !sdir_path.is_dir() {
                continue;
            }
            if let Ok(files) = fs::read_dir(&sdir_path) {
                for f in files.flatten() {
                    let fname = f.file_name();
                    if let Some(name_str) = fname.to_str() {
                        if is_session_log_filename(name_str) {
                            candidate_files.push((sdir_path.clone(), f.path()));
                            break;
                        }
                    }
                }
            }
        }
    }

    candidate_files
        .into_par_iter()
        .filter_map(|(dir_path, file_path)| {
            let meta = fs::symlink_metadata(&file_path).ok()?;
            if !meta.is_file() {
                return None;
            }
            let header = read_session_header_from_file(&file_path).ok()?;
            let updated_at_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or(header.created_at);
            let is_zstd = file_path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("zstd"));
            let title_hint = header
                .title
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| header.id.clone());
            Some((
                header.id.clone(),
                DiscoveredSession {
                    header,
                    file_path,
                    dir_path,
                    size_bytes: meta.len(),
                    updated_at_ms,
                    is_zstd,
                    title_hint,
                },
            ))
        })
        .collect()
}

fn remove_session_dir_safely(dir_path: &Path, file_path: &Path) -> Result<(), String> {
    if let Some(parent) = dir_path.parent() {
        if let Ok(st) = fs::symlink_metadata(parent) {
            if st.file_type().is_symlink() {
                return Err(format!("refusing to delete through symbolic link \"{}\"", parent.display()));
            }
        }
    }
    if let Ok(st) = fs::symlink_metadata(dir_path) {
        if st.file_type().is_symlink() {
            return Err(format!("refusing to delete through symbolic link \"{}\"", dir_path.display()));
        }
        if st.is_dir() {
            fs::remove_dir_all(dir_path).map_err(|e| format!("删除目录失败: {e}"))?;
            return Ok(());
        }
    }
    if file_path.exists() {
        fs::remove_file(file_path).map_err(|e| format!("删除会话文件失败: {e}"))?;
    }
    Ok(())
}

fn estimate_path_size(path: &Path, max_depth: usize) -> u64 {
    let Ok(st) = fs::symlink_metadata(path) else {
        return 0;
    };
    if st.file_type().is_symlink() {
        return 0;
    }
    if st.is_file() {
        return st.len();
    }
    if st.is_dir() && max_depth > 0 {
        let Ok(entries) = fs::read_dir(path) else {
            return 0;
        };
        let mut sum = 0u64;
        for entry in entries.flatten() {
            sum += estimate_path_size(&entry.path(), max_depth - 1);
        }
        return sum;
    }
    0
}

fn load_json_or_default<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

pub fn save_json_atomic<T: Serialize>(path: &Path, val: &T) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension(format!("json.{}.{}.tmp", std::process::id(), now_epoch_ms()));
    let mut data = serde_json::to_string_pretty(val)?;
    data.push('\n');
    fs::write(&tmp, data)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn now_epoch_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Reads current process Resident Set Size (RSS) in bytes from Linux `/proc/self/statm`.
pub fn current_rss_bytes() -> u64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(statm) = fs::read_to_string("/proc/self/statm") {
            let mut parts = statm.split_whitespace();
            let _size = parts.next();
            if let Some(resident_pages) = parts.next().and_then(|s| s.parse::<u64>().ok()) {
                return resident_pages * 4096;
            }
        }
        0
    }
    #[cfg(not(target_os = "linux"))]
    {
        0
    }
}

pub fn default_dsh_home() -> PathBuf {
    if let Ok(custom) = std::env::var("DSH_HOME") {
        let t = custom.trim();
        if !t.is_empty() {
            return PathBuf::from(t);
        }
    }
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        return PathBuf::from(home).join(".dsh");
    }
    PathBuf::from(".dsh")
}

fn compare_semver_simple(a: &str, b: &str) -> i32 {
    let parse = |s: &str| -> (u64, u64, u64) {
        let core = s.split('-').next().unwrap_or(s);
        let mut parts = core.split('.');
        let major = parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
        let minor = parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
        let patch = parts.next().and_then(|p| p.parse().ok()).unwrap_or(0);
        (major, minor, patch)
    };
    let pa = parse(a);
    let pb = parse(b);
    if pa > pb {
        1
    } else if pa < pb {
        -1
    } else {
        0
    }
}
