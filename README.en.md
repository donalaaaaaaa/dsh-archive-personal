# DSH Personal Archive (`@local/dsh-archive-personal`)

> **v1.0.0** · A 100% embedded session archive workbench built specifically for **DeepSeek Harness 0.4+**: zero-framework GPU-composited light split-pane UI, multi-term full-text search, paginated read-only preview, Markdown export, safe cross-workspace migration, and 4 safe archive Agent tools.

[简体中文](README.md) · [Changelog](CHANGELOG.md) · [Upstream Archive Manager 1.12.3](https://github.com/MichengAI/dsh-archive-manager/tree/63036e3) · [NOTICE](NOTICE) · [Apache-2.0](LICENSE)

---

## Highlights

- **Zero-Framework GPU-Composited Light Folder-Accordion Workbench**: Replaces the legacy monolithic React panel with a minimal slot bridge + fine-grained native DOM and GPU-composited rendering (`translate3d` sliding tab indicator + virtualized list). Zero React re-renders while typing, scrolling, or selecting. Pure light styling aligned with DSH host tokens.
  - **Workspace Folder Accordion & 3 Clean Tabs**: `Active` / `Archived` / `Starred` underline tabs with idle organizer folded into `Active`, quiet whitespace empty states, and a readable full-width light bottom bar for bulk actions.
  - **Adaptive Reader Layout**: Settings modal and compact panes (`< 840px`) use a single-column folder list with a full-width drill-down reader (`← Back`), while wide sidebar workspaces (`≥ 840px`) automatically expand into a split list + persistent live preview pane.
- **Multi-Term Full-Text Search & Cold Session Index**: Maintains a fingerprinted in-memory cold conversation index (`4096` sessions / `48M` code units) with fast JSONL scanning and 32-way bounded concurrency. Press `/` to search exact phrases or 2–6 keywords across turns with hit-count badges and highlighted snippets.
- **Paginated Read-Only Preview & PKM Markdown Export**: Load earlier/later messages (preserving scroll anchor), jump between matches (`1 / N ↑ ↓`), toggle formatted vs. source view, copy individual `#seq` turns, switch sessions via `Alt+↑/↓`, and copy or export `.md` files with YAML Frontmatter.
- **Favorites, Idle Batch Organizing & Safe Cross-Workspace Move**: Sidebar favorite stars (`Show all` / `Favorites only` / `Hide all`), `Shift+Click` range selection, `7d / 14d / 30d / 90d` idle archive previews with in-session Undo, orphan subagent cleanup, and atomic cross-workspace migration adapted for DSH 0.4 single-ownership (`WORKSPACE_SESSION_OWNED`) and `environments.mainDirectory`.
- **4 Safe Archive Agent Tools (Toggleable)**: Synced from upstream `1.12.3`, mounting `archive_list`, `archive_sessions`, `archive_history`, and `archive_restore` into eligible chat and automation sessions with full DSH permission checks, 24h restore cooldowns, and audit journaling (no force-stop or permanent deletion).
- **DSH 0.4 Native Config & Built-in Update Checker**: Uses native DSH `Config` / `configForms` for entry placement, sidebar stars, archive tools toggle, and update check preferences, with one-click GitHub Releases checking and installation.

---

## Architecture

```mermaid
flowchart LR
  subgraph DSH["DeepSeek Harness 0.4+ (Electron + Cordis)"]
    subgraph Host["src/host/ · Node.js 24 Host"]
      Index["host/index.ts\nConfig + Loopback Routes"]
      WS["host/workspace.ts\nCold Index / Batch Delete / Orphans"]
      Move["host/session-move.ts\n0.4 Single-Owner Atomic Move"]
      Tools["host/archive-tools.ts\n4 Safe Agent Tools + Journal"]
    end
    subgraph Client["src/client/ + src/ui/ · Embedded Browser"]
      Bridge["client/mount-bridge.ts\nMinimal Slot Bridge"]
      WB["ui/workbench.ts\nZero-Framework Folder Accordion + Light UI"]
      PV["ui/preview-pane.ts\nDrill-Down / Split Preview + MD Export"]
      Menus["client/index.ts\nNative contextMenus + Stars + Settings Card"]
    end
  end

  Host <-->|Typert RPC & Host Stores| Client
  WB <--> PV
```

---

## Installation

- **Host Requirement**: DeepSeek Harness **`0.4.0-rc.1` – `0.4.x`** (`engines.dsh: ">=0.4.0-rc.1 <0.5.0-0"`). Users on DSH `0.2.x / 0.3.x` should stay on `v0.7.0`.
- Disable upstream `@michengai/dsh-archive-manager` if installed in the same profile. Existing archive flags and `archive_manager_favorites` data carry over seamlessly.

Run from the directory containing the `.tgz` package (replace `desktop` with `web` for Web profile), then restart DSH:

```powershell
$dshCli = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
& $dshCli plugin --profile desktop add (Resolve-Path '.\local-dsh-archive-personal-1.0.0.tgz').Path
```

---

## Build & Verify

Requires **Node.js 24** and **pnpm 11.22.0**:

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm verify
pnpm bench:search
pnpm pack
```

`pnpm verify` runs TypeScript checks, layered builds, package integrity verification, unit/integration suites, the isolated DSH `0.4.0-rc.1` / `0.4.0-rc.2` host compatibility matrix, pack dry-run, and generated-artifact boundary checks.
