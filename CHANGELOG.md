# Changelog

## [1.0.0] - 2026-12-30

### Milestone Rewrite: 100% Embedded High-Performance Workbench for DSH 0.4+

- **Full DSH 0.4+ Adaptation (Dropping 0.2/0.3 Legacy)**:
  - Tightened `engines.dsh` and all DSH peer dependencies to `>=0.4.0-rc.1 <0.5.0-0` with baseline pinned to `0.4.0-rc.2` (Cordis `4.3.0`, Schemastery `3.21.0`). Removed obsolete `0.2.2 / 0.3.x` shims, `cache-rebuild`, and unsafe `persistence.prepare()` cold deletion paths (#142).
  - Adopted native DSH 0.4 `Config` (`schemastery` volatile) + `dsh-settings` + `configForms` for entry placement, sidebar favorite stars, archive Agent tools toggle, and update check preferences.
  - Updated workspace directory resolution to `environments.mainDirectory(defaultEnvironmentId)`, synced upstream `1.12.3` single-owner (`WORKSPACE_SESSION_OWNED`) transfer/rollback and `session-lifecycle` release/reattach for cross-workspace moves, and added `DeferredSessionCleanup` batch bookkeeping buffering.
- **4 Built-in Safe Archive Agent Tools**:
  - Synced upstream `1.12.3` `archive_list`, `archive_sessions`, `archive_history`, and `archive_restore` tools with DSH permission presets, audit journal, 24h restore cooldown, and live enable/disable toggle in plugin settings.
- **Zero-Framework GPU-Composited Pure-Light Folder-Accordion Workbench**:
  - Replaced the monolithic React `archive-panel.tsx` with a minimal slot mount bridge (`src/client/mount-bridge.ts`) + fine-grained native DOM + GPU-composited animations and virtual list (zero React re-renders during typing, scrolling, selection, or preview).
  - Pure light theme aligned with DSH host settings modal and sidebar rhythm: workspace folder accordion with 3 underline tabs (`Active` / `Archived` / `Starred`), idle organizer folded into `Active`, quiet whitespace empty states, and a full-width light bottom bar for bulk actions; compact panes (`< 840px`) open a full-width drill-down reader (`← Back`), while wide panes (`≥ 840px`) automatically expand into a split list + live preview workbench.
- **Repository & Documentation Cleanup**:
  - Removed standalone `rust/` directory to focus strictly on a single cross-platform embedded DSH plugin package; reorganized `src/` cleanly into `shared/`, `host/`, `ui/`, and `client/`.
  - Consolidated documentation into modern bilingual `README.md` (Chinese) + `README.en.md` (English), removing 6 stale localized READMEs.

## Previous Releases

- `0.7.0` (2026-12-20): Added GitHub Releases update checker/installer and experimental `rust/` engine (consolidated back into pure embedded DSH plugin in `1.0.0`).
- `0.6.0` (2026-12-15): DSH `0.3.0-rc.2` adaptation and preview scroll anchor improvements.
- `0.5.0` (2026-12-12): DSH `0.3.0-rc.1` support.
- `0.4.1` (2026-12-10): Module split, bilingual single-source i18n table, and perf benchmark scripts.
- `0.4.0` (2026-11-21): Multi-term full-text search, cold session cache, paginated preview, and Markdown export.
- [Upstream Archive Manager Changelog](https://github.com/MichengAI/dsh-archive-manager/blob/63036e3/CHANGELOG.md)
