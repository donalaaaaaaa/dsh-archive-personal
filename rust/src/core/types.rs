use serde::{Deserialize, Serialize};

pub const SEARCH_BATCH_LIMIT: usize = 200;
pub const PREVIEW_WINDOW_SIZE: usize = 8;
pub const PREVIEW_MSG_MAX_CHARS: usize = 2000;
pub const MAX_EXPORT_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MessageRole {
    User,
    Assistant,
}

impl MessageRole {
    #[inline]
    pub fn as_str(self) -> &'static str {
        match self {
            MessageRole::User => "user",
            MessageRole::Assistant => "assistant",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TextMessage {
    pub seq: u64,
    pub role: MessageRole,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionHeader {
    #[serde(rename = "type", default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub version: Option<u32>,
    pub id: String,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub origin: Option<String>,
    #[serde(default)]
    pub parent_session: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub origin: Option<String>,
    #[serde(default)]
    pub parent_session: Option<String>,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub archived_order: Option<usize>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub message_count: Option<usize>,
    #[serde(default)]
    pub size_bytes: u64,
    #[serde(default)]
    pub format: String,
    #[serde(default)]
    pub running: bool,
    #[serde(default)]
    pub running_subagent_count: u32,
    #[serde(default)]
    pub pending_interaction: bool,
    #[serde(default)]
    pub main_view_retained: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub id: String,
    pub title: String,
    pub path: String,
    pub session_ids: Vec<String>,
    #[serde(default)]
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub session_id: String,
    pub seq: u64,
    pub snippet: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hit_count: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionFailure {
    pub session_id: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub items: Vec<SearchHit>,
    pub failures: Vec<SessionFailure>,
    pub elapsed_us: u64,
    pub scanned_sessions: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewMessage {
    pub seq: u64,
    pub role: MessageRole,
    pub text: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchivePreviewResult {
    pub session_id: String,
    pub has_earlier: bool,
    pub has_later: bool,
    pub total_messages: usize,
    pub messages: Vec<PreviewMessage>,
    pub elapsed_us: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportMarkdownResult {
    pub session_id: String,
    pub title: String,
    pub filename: String,
    pub markdown: String,
    pub message_count: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EntryLocation {
    Both,
    Sidebar,
    Settings,
}

impl Default for EntryLocation {
    fn default() -> Self {
        EntryLocation::Settings
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FavoriteStarMode {
    All,
    Favorites,
    None,
}

impl Default for FavoriteStarMode {
    fn default() -> Self {
        FavoriteStarMode::All
    }
}

fn default_true() -> bool {
    true
}

fn default_update_channel() -> String {
    "stable".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveManagerSettings {
    #[serde(default)]
    pub entry_location: EntryLocation,
    #[serde(default)]
    pub sidebar_entry: bool,
    #[serde(default)]
    pub sidebar_favorite_star: FavoriteStarMode,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_update_channel")]
    pub update_channel: String,
}

impl Default for ArchiveManagerSettings {
    fn default() -> Self {
        Self {
            entry_location: EntryLocation::Settings,
            sidebar_entry: false,
            sidebar_favorite_star: FavoriteStarMode::All,
            auto_check_updates: true,
            update_channel: "stable".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginUpdateStatus {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub has_update: bool,
    pub repo: String,
    pub release_url: String,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrphanItem {
    pub session_id: String,
    pub parent_session_id: String,
    pub created_at: i64,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrphanDiagnosis {
    pub count: usize,
    pub items: Vec<OrphanItem>,
    pub total_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrphanCleanResult {
    pub cleaned_session_ids: Vec<String>,
    pub skipped_session_ids: Vec<String>,
    pub failures: Vec<SessionFailure>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchResult {
    pub requested: Vec<String>,
    pub succeeded: Vec<String>,
    pub skipped: Vec<String>,
    pub failures: Vec<SessionFailure>,
    pub remaining: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionMoveResult {
    pub ok: bool,
    pub moved: bool,
    pub already_cwd: bool,
    pub session_id: String,
    pub to_workspace_id: String,
    pub to_workspace_title: String,
    pub to_workspace_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDiagnosisItem {
    pub session_id: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDiagnosis {
    pub count: usize,
    pub items: Vec<CacheDiagnosisItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineMetrics {
    pub rss_bytes: u64,
    pub indexed_sessions: usize,
    pub index_bytes: usize,
    pub total_sessions: usize,
    pub archived_sessions: usize,
    pub favorite_sessions: usize,
    pub last_search_us: u64,
    pub dsh_home: String,
    pub demo_mode: bool,
    pub version: &'static str,
}
