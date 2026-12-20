use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};

use crate::core::store::ArchiveStore;
use crate::core::types::{
    ArchiveManagerSettings, CacheDiagnosis, EngineMetrics, OrphanDiagnosis, SessionSummary,
    WorkspaceInfo,
};

const INDEX_HTML: &str = include_str!("../../assets/index.html");
const APP_CSS: &str = include_str!("../../assets/app.css");
const APP_JS: &str = include_str!("../../assets/app.js");

pub struct AppState {
    pub store: ArchiveStore,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BootstrapResponse {
    workspaces: Vec<WorkspaceInfo>,
    sessions: Vec<SessionSummary>,
    favorites: Vec<String>,
    settings: ArchiveManagerSettings,
    orphans: OrphanDiagnosis,
    cache_diagnosis: CacheDiagnosis,
    undoable_archive_count: usize,
    metrics: EngineMetrics,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchRequest {
    session_ids: Vec<String>,
    query: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreviewRequest {
    session_id: String,
    #[serde(default)]
    query: String,
    #[serde(default)]
    before_seq: Option<u64>,
    #[serde(default)]
    after_seq: Option<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FavoriteRequest {
    session_id: String,
    favorite: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchIdsRequest {
    session_ids: Vec<String>,
    #[serde(default)]
    idle_days: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MoveRequest {
    session_id: String,
    target_workspace_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CleanOrphansRequest {
    #[serde(default)]
    session_ids: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IdleQuery {
    days: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExplorerRequest {
    path: String,
}

#[derive(Deserialize)]
struct ExportQuery {
    #[serde(default)]
    download: bool,
}

pub fn build_router(state: Arc<AppState>) -> Router {
    let settings_routes = Router::new()
        .route("/api/settings", get(get_settings).post(post_settings))
        .route("/api/explorer/open", post(post_open_explorer))
        .layer(DefaultBodyLimit::max(64 * 1024));

    Router::new()
        .route("/", get(serve_index))
        .route("/assets/app.css", get(serve_css))
        .route("/assets/app.js", get(serve_js))
        .route("/api/bootstrap", get(get_bootstrap))
        .route("/api/reload", post(post_reload))
        .route("/api/metrics", get(get_metrics))
        .route("/api/search", post(post_search))
        .route("/api/preview", post(post_preview))
        .route("/api/export/{id}", get(get_export))
        .route("/api/favorites", post(post_favorite))
        .route("/api/idle-candidates", get(get_idle_candidates))
        .route("/api/batch/archive", post(post_batch_archive))
        .route("/api/batch/restore", post(post_batch_restore))
        .route("/api/batch/delete", post(post_batch_delete))
        .route("/api/batch/undo", post(post_batch_undo))
        .route("/api/session/move", post(post_move_session))
        .route("/api/orphans/diagnose", get(get_orphans))
        .route("/api/orphans/clean", post(post_clean_orphans))
        .route("/api/update/check", get(get_update_check))
        .merge(settings_routes)
        .with_state(state)
}

async fn serve_index() -> Html<&'static str> {
    Html(INDEX_HTML)
}

async fn serve_css() -> Response {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        APP_CSS,
    )
        .into_response()
}

async fn serve_js() -> Response {
    (
        [(header::CONTENT_TYPE, "application/javascript; charset=utf-8")],
        APP_JS,
    )
        .into_response()
}

async fn get_bootstrap(State(state): State<Arc<AppState>>) -> Json<BootstrapResponse> {
    let store = &state.store;
    Json(BootstrapResponse {
        workspaces: store.list_workspaces(),
        sessions: store.list_sessions(),
        favorites: store.favorites(),
        settings: store.settings(),
        orphans: store.diagnose_orphan_subagents(),
        cache_diagnosis: store.diagnose_session_caches(),
        undoable_archive_count: store.undoable_archive_count(),
        metrics: store.metrics(),
    })
}

async fn post_reload(State(state): State<Arc<AppState>>) -> Json<BootstrapResponse> {
    state.store.reload_all();
    get_bootstrap(State(state)).await
}

async fn get_metrics(State(state): State<Arc<AppState>>) -> Json<EngineMetrics> {
    Json(state.store.metrics())
}

async fn post_search(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SearchRequest>,
) -> Response {
    let q = req.query.trim();
    if q.is_empty() || q.chars().count() > 200 {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "关键词须为 1～200 个字符" })),
        )
            .into_response();
    }
    let res = state.store.search_content(&req.session_ids, q);
    Json(res).into_response()
}

async fn post_preview(
    State(state): State<Arc<AppState>>,
    Json(req): Json<PreviewRequest>,
) -> Response {
    if req.before_seq.is_some() && req.after_seq.is_some() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "预览分页不能同时指定 beforeSeq 与 afterSeq" })),
        )
            .into_response();
    }
    match state
        .store
        .preview_session(&req.session_id, &req.query, req.before_seq, req.after_seq)
    {
        Ok(res) => Json(res).into_response(),
        Err(msg) => (StatusCode::NOT_FOUND, Json(serde_json::json!({ "error": msg }))).into_response(),
    }
}

async fn get_export(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(q): Query<ExportQuery>,
) -> Response {
    match state.store.export_markdown(&id) {
        Ok(res) => {
            if q.download {
                let disp = format!("attachment; filename=\"{}\"", res.filename.replace('"', "_"));
                (
                    [
                        (header::CONTENT_TYPE, "text/markdown; charset=utf-8".to_string()),
                        (header::CONTENT_DISPOSITION, disp),
                    ],
                    res.markdown,
                )
                    .into_response()
            } else {
                Json(res).into_response()
            }
        }
        Err(msg) => (StatusCode::NOT_FOUND, Json(serde_json::json!({ "error": msg }))).into_response(),
    }
}

async fn post_favorite(
    State(state): State<Arc<AppState>>,
    Json(req): Json<FavoriteRequest>,
) -> Response {
    match state.store.set_favorite(&req.session_id, req.favorite) {
        Ok(favorite_session_ids) => {
            Json(serde_json::json!({ "favoriteSessionIds": favorite_session_ids })).into_response()
        }
        Err(msg) => (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": msg }))).into_response(),
    }
}

async fn get_idle_candidates(
    State(state): State<Arc<AppState>>,
    Query(q): Query<IdleQuery>,
) -> Json<serde_json::Value> {
    let ids = state.store.idle_candidates(q.days);
    Json(serde_json::json!({ "days": q.days, "sessionIds": ids, "count": ids.len() }))
}

async fn post_batch_archive(
    State(state): State<Arc<AppState>>,
    Json(req): Json<BatchIdsRequest>,
) -> Json<serde_json::Value> {
    let res = state.store.batch_archive(&req.session_ids, req.idle_days);
    let undoable = state.store.undoable_archive_count();
    Json(serde_json::json!({ "result": res, "undoableArchiveCount": undoable }))
}

async fn post_batch_restore(
    State(state): State<Arc<AppState>>,
    Json(req): Json<BatchIdsRequest>,
) -> Json<serde_json::Value> {
    let res = state.store.batch_restore(&req.session_ids);
    let undoable = state.store.undoable_archive_count();
    Json(serde_json::json!({ "result": res, "undoableArchiveCount": undoable }))
}

async fn post_batch_delete(
    State(state): State<Arc<AppState>>,
    Json(req): Json<BatchIdsRequest>,
) -> Json<serde_json::Value> {
    let res = state.store.batch_delete(&req.session_ids);
    let undoable = state.store.undoable_archive_count();
    Json(serde_json::json!({ "result": res, "undoableArchiveCount": undoable }))
}

async fn post_batch_undo(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    let res = state.store.undo_last_archive();
    let undoable = state.store.undoable_archive_count();
    Json(serde_json::json!({ "result": res, "undoableArchiveCount": undoable }))
}

async fn post_move_session(
    State(state): State<Arc<AppState>>,
    Json(req): Json<MoveRequest>,
) -> Response {
    match state
        .store
        .move_session_to_workspace(&req.session_id, &req.target_workspace_id)
    {
        Ok(res) => Json(res).into_response(),
        Err(msg) => (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": msg }))).into_response(),
    }
}

async fn get_orphans(State(state): State<Arc<AppState>>) -> Json<OrphanDiagnosis> {
    Json(state.store.diagnose_orphan_subagents())
}

async fn post_clean_orphans(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CleanOrphansRequest>,
) -> Json<serde_json::Value> {
    let res = state.store.clean_orphan_subagents(req.session_ids.as_deref());
    let remaining = state.store.diagnose_orphan_subagents();
    Json(serde_json::json!({ "result": res, "orphans": remaining }))
}

async fn get_update_check(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    let store = Arc::clone(&state);
    let status = tokio::task::spawn_blocking(move || store.store.check_plugin_update())
        .await
        .unwrap_or_else(|e| crate::core::types::PluginUpdateStatus {
            current_version: env!("CARGO_PKG_VERSION").to_string(),
            latest_version: None,
            has_update: false,
            repo: "donalaaaaaaa/dsh-archive-personal".to_string(),
            release_url: "https://github.com/donalaaaaaaa/dsh-archive-personal/releases".to_string(),
            asset_name: None,
            asset_url: None,
            error: Some(e.to_string()),
        });
    Json(serde_json::to_value(status).unwrap())
}

async fn get_settings(State(state): State<Arc<AppState>>) -> Json<ArchiveManagerSettings> {
    Json(state.store.settings())
}

async fn post_settings(
    State(state): State<Arc<AppState>>,
    Json(next): Json<ArchiveManagerSettings>,
) -> Response {
    match state.store.update_settings(next) {
        Ok(saved) => Json(saved).into_response(),
        Err(msg) => (StatusCode::INTERNAL_SERVER_ERROR, Json(serde_json::json!({ "error": msg }))).into_response(),
    }
}

async fn post_open_explorer(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ExplorerRequest>,
) -> Response {
    match state.store.open_in_explorer(&req.path) {
        Ok(via) => Json(serde_json::json!({ "ok": true, "opened": true, "via": via })).into_response(),
        Err(msg) => (StatusCode::FORBIDDEN, Json(serde_json::json!({ "ok": false, "error": msg }))).into_response(),
    }
}
