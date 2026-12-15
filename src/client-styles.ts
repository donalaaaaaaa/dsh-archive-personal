/** 插件样式单次注入器与去重样式表，避免 render 期间反复插入 <style>。 */
export function ensurePluginStyle(name: string, css: string) {
	if (typeof document === "undefined" || typeof document.querySelector !== "function") return;
	const existing = document.querySelector<HTMLStyleElement>("style[data-plugin-css=" + JSON.stringify(name) + "]");
	if (existing !== null) {
		if (existing.textContent !== css) existing.textContent = css;
		return;
	}
	const tag = document.createElement("style");
	tag.dataset.plugin = "@local/dsh-archive-personal";
	tag.dataset.pluginCss = name;
	tag.textContent = css;
	(document.head ?? document.documentElement)?.appendChild?.(tag);
}

export function removePluginStyle(name: string) {
	if (typeof document === "undefined" || typeof document.querySelector !== "function") return;
	document.querySelector("style[data-plugin-css=" + JSON.stringify(name) + "]")?.remove();
}

export const SETTINGS_NAV_ICON_MARKER = "data-dsham-nav-icon";
const ARCHIVE_ICON_MASK = 'url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2016%2016%22%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.3%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M13.5%202.5H2.5C1.94772%202.5%201.5%202.94772%201.5%203.5V4.5C1.5%205.05228%201.94772%205.5%202.5%205.5H13.5C14.0523%205.5%2014.5%205.05228%2014.5%204.5V3.5C14.5%202.94772%2014.0523%202.5%2013.5%202.5Z%22%2F%3E%3Cpath%20d%3D%22M2.5%205.5V13.5C2.5%2013.7652%202.60536%2014.0196%202.79289%2014.2071C2.98043%2014.3946%203.23478%2014.5%203.5%2014.5H12.5C12.7652%2014.5%2013.0196%2014.3946%2013.2071%2014.2071C13.3946%2014.0196%2013.5%2013.7652%2013.5%2013.5V5.5%22%2F%3E%3Cpath%20d%3D%22M6.5%209.5H9.5%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E") center / 16px 16px no-repeat';

export const ARCHIVE_NAV_ICON_CSS = `[${SETTINGS_NAV_ICON_MARKER}]>svg{display:none!important}[${SETTINGS_NAV_ICON_MARKER}]::before{content:'';flex:none;width:16px;height:16px;background-color:currentColor;-webkit-mask:${ARCHIVE_ICON_MASK};mask:${ARCHIVE_ICON_MASK}}`;

export const ROW_FAVORITE_BASE_CSS = "[data-row-key^='session:']{position:relative}.dsham_starSlot{display:none;position:absolute;left:calc(8px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(8px + var(--dsh-workspace-indent,0px));top:50%;transform:translateY(-50%);align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:20px;z-index:1;pointer-events:none}.dsham_starSlot[data-favorited='true']{display:inline-flex;pointer-events:auto}[data-row-key^='session:'][data-dsham-favorited='true']:not([data-dsham-has-status='true'])>span:first-child:not(:has([data-state])){opacity:0}[data-row-key^='session:'][data-dsham-has-status='true']>span:first-child,[data-row-key^='session:']>span:first-child:has([data-state]){opacity:1}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_starSlot,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_starSlot{width:10px;height:10px;top:auto;bottom:3px;left:calc(15px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(15px + var(--dsh-workspace-indent,0px));transform:none}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar{width:10px;height:10px}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar svg,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar svg{width:10px;height:10px;filter:drop-shadow(0 0 1px rgba(0,0,0,0.85))}.dsham_rowStar{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:16px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;flex:none;border-radius:var(--dsw-radius-xs,4px)}.dsham_starSlot[data-favorited='true'] .dsham_rowStar{color:#e8b931}.dsham_rowStar svg{display:block;width:16px;height:16px;flex:none}";

export const ROW_FAVORITE_HOVER_CSS = "[data-row-key^='session:']:hover .dsham_starSlot{display:inline-flex;pointer-events:auto}[data-row-key^='session:']:hover>span:first-child:not(:has([data-state])){opacity:0}";

export const CORE_GLOBAL_CSS = [
	".dsham_btnDanger:not(:disabled){color:var(--dsw-alias-state-error-primary,#ef7272);border-color:var(--dsw-alias-state-error-primary,#ef7272)}",
	".dsham_iconAction{display:inline-flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;width:22px!important;min-width:22px!important;height:22px!important;padding:0!important;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px)!important;background:transparent;color:var(--dsw-alias-label-secondary)}.dsham_iconAction:not(:disabled):hover{color:var(--dsw-alias-link,#4176e6)!important;border-color:var(--dsw-alias-link,#4176e6)!important}.dsham_iconAction.dsham_iconDanger{color:var(--dsw-alias-state-error-primary,#ef7272)!important;border-color:var(--dsw-alias-state-error-primary,#ef7272)!important}.dsham_iconAction svg{width:16px!important;height:16px!important;flex:none!important}.dsham_settingsGroup .dsham_iconAction{width:30px!important;min-width:30px!important;height:30px!important;border-color:transparent;background:transparent}.dsham_settingsGroup .dsham_iconAction:not(:disabled):hover{background:var(--dsw-alias-interactive-bg-hover)}@media(pointer:coarse){.dsham_settingsGroup .dsham_iconAction{width:40px!important;min-width:40px!important;height:40px!important}}",
	".dsham_modalRoot{box-sizing:border-box;position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;border:0;background:transparent;color:inherit;padding:clamp(8px,3vw,24px)}.dsham_modalRoot[open]{display:grid;place-items:center}.dsham_modalRoot::backdrop{background:transparent}.dsham_modalMask{position:absolute;inset:0;background:var(--dsw-alias-bg-mask-1,rgb(0 0 0 / 45%));backdrop-filter:var(--dsw-mask-blur,blur(5px));-webkit-backdrop-filter:var(--dsw-mask-blur,blur(5px))}.dsham_modalDialog{position:relative;display:flex;flex-direction:column;gap:12px;box-sizing:border-box;max-width:calc(100vw - 48px);max-height:min(85vh,760px);padding:22px 24px 20px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.2));border-radius:min(var(--dsw-radius-panel,22px),22px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-surface-overlay,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 16px 40px rgb(0 0 0 / 24%))}.dsham_modalHeader{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none}.dsham_modalHeader h2,.dsham_modalDialog h2{margin:0;font-size:16px;line-height:24px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}.dsham_modalClose{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none;transition:background-color .15s ease,color .15s ease}.dsham_modalClose:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.dsham_modalClose svg{display:block;width:14px;height:14px}.dsham_modalDialog>p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}.dsham_modalBody{display:flex;flex-direction:column;gap:12px;flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain}.dsham_modalFooter{display:flex;flex:none;align-items:center;justify-content:flex-end;gap:8px}.dsham_modalWide{width:min(900px,calc(100vw - 48px))!important;max-height:min(88vh,820px)!important}.dsham_modalWide .dsham_modalBody{overflow:hidden}.dsham_modalWide .dsham_previewMessages{max-height:none;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}",
	".dsham_sidebarCardRoot{position:fixed;inset:0;z-index:1200;pointer-events:none}.dsham_sidebarCardBackdrop{position:fixed;inset:0;pointer-events:auto;background:transparent}.dsham_sidebarCard{position:fixed;pointer-events:auto;box-sizing:border-box;width:min(290px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow-y:auto;padding:16px 18px 14px;border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-menu-surface-fill);backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));border:none;box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:8px}.dsham_sidebarCardTitle{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary)}.dsham_sidebarCardDesc{margin:0;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary)}.dsham_sidebarCardError{margin-top:2px;font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary,#ef7272);white-space:pre-line}.dsham_sidebarCardFooter{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:10px}.dsham_sidebarCardBtn{border:none;background:transparent;padding:5px 12px;border-radius:var(--dsw-radius-sm,6px);font:inherit;font-size:13px;font-weight:500;line-height:18px;cursor:pointer;transition:background-color .15s ease,opacity .15s ease}.dsham_sidebarCardBtnCancel{color:var(--dsw-alias-label-primary)}.dsham_sidebarCardBtnCancel:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}.dsham_sidebarCardBtnDanger{color:var(--dsw-alias-state-error-primary,#ef7272)}.dsham_sidebarCardBtnDanger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger,#f25a5a26)}.dsham_sidebarCardBtn:disabled{opacity:.4;cursor:default}",
	".dsham_moveSessionWrap{position:relative}.dsham_moveSubmenu{position:fixed;z-index:1100;min-width:160px;max-width:280px;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;padding:4px;display:flex;flex-direction:column;gap:0;border:none;border-radius:var(--dsw-radius-lg,14px);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.45));color:var(--dsw-alias-label-primary,#ededed);isolation:isolate;scrollbar-width:none;-ms-overflow-style:none}.dsham_moveSubmenu::before{content:'';position:absolute;top:0;bottom:0;left:-6px;width:8px}.dsham_moveSubmenu[data-dsham-side=\"left\"]::before{left:auto;right:-6px}.dsham_moveSubmenu::-webkit-scrollbar{width:0;height:0;display:none}.dsham_moveSubmenuEmpty{padding:8px 10px;font-size:12px;color:var(--dsw-alias-label-tertiary,#888)}",
	"div:has([data-dsham-archive-icon])+div[role=\"separator\"],div:has([data-dsham-archive-icon])+div[class*=\"separator\"],div:has(svg[data-dsham-archive-icon])+div[role=\"separator\"],div:has(svg[data-dsham-archive-icon])+[class*=\"separator\"]{display:none!important}",
	"[data-dsham-favorites-hidden='true']{display:none!important}button[data-dsham-favorites-only='true'][data-active='true']::after{content:\"\\2713\";margin-left:auto;padding-left:12px;font-size:12px;line-height:1;color:var(--dsw-alias-state-business-primary,#3b82f6)}",
].join("");

export const PANEL_CSS = [
	`/* Shared by the settings section and the workspace panel. */
.dsham_settings{
	--archive-accent:var(--dsw-alias-state-business-primary,#4176e6);
	--archive-ink:var(--dsw-alias-label-primary,CanvasText);
	--archive-muted:var(--dsw-alias-label-secondary,GrayText);
	--archive-line:var(--dsw-alias-border-l2);
	--archive-paper:var(--dsw-alias-bg-layer-2,Canvas);
	--archive-tint:color-mix(in srgb,var(--archive-accent) 9%,var(--archive-paper));
	--archive-soft:color-mix(in srgb,var(--archive-ink) 3.5%,var(--archive-paper));
	--archive-blue:color-mix(in srgb,var(--archive-accent) 77%,var(--archive-ink));
	--archive-gold:color-mix(in srgb,#eea520 78%,var(--archive-ink));
	--archive-ease:cubic-bezier(.2,.75,.18,1);
	container:archive / inline-size;min-width:0;box-sizing:border-box;width:100%;padding:0 0 32px;color:var(--archive-ink);
}
.dsham_settings:focus{outline:none}
.dsham_settings :where(button,input,[role=button]){font-family:inherit}
.dsham_settings :where(button,input[type=checkbox],[role=button],summary):focus-visible{outline:2px solid var(--archive-accent);outline-offset:2px}
.dsham_settingsHeader,.dsham_archiveHeading,.dsham_tabLabel,.dsham_toolbarQuickActions,.dsham_activeChips,.dsham_favoriteFilter,.dsham_resultSummary{display:flex;align-items:center;gap:8px}
.dsham_settingsHeader{justify-content:space-between;gap:16px;margin:0 0 22px}
.dsham_archiveHeading{gap:12px;min-width:0}
.dsham_archiveEmblem,.dsham_emptyIcon{display:grid;place-items:center;flex:none;color:var(--archive-blue);background:var(--archive-tint);border-radius:12px;width:40px;height:40px}
.dsham_archiveHeading h2{color:var(--archive-ink);margin:0;font-size:23px;font-weight:650;line-height:30px;letter-spacing:-.5px;overflow-wrap:anywhere}
.dsham_settingsHeader>div:last-child{flex:0 1 300px;min-width:0}
.dsham_archiveTabsLocked{opacity:.55}
.dsham_settings .dsham_archiveTabs{--segmented-tabs-inset:2px;position:relative;display:grid;box-sizing:border-box;height:38px;padding:2px;border:0;border-radius:12px;box-shadow:none;background:var(--archive-soft)}
.dsham_archiveTabs>span[aria-hidden=true]{position:absolute;inset:2px auto 2px 2px;width:calc((100% - 4px)/2)!important;border-radius:9px;border:0;background:var(--archive-paper);box-shadow:0 1px 4px rgb(0 0 0 / .09),0 0 0 1px var(--archive-line);transition:transform 260ms var(--archive-ease)}
.dsham_archiveTabs [role=tab]{display:inline-flex;position:relative;align-items:center;justify-content:center;height:34px;min-width:0;padding:0 6px;border-radius:9px;font-size:13px;color:var(--archive-muted);transition:color .16s}
.dsham_archiveTabs [role=tab]:hover,.dsham_archiveTabs [role=tab][aria-selected=true]{color:var(--archive-ink);background:transparent;font-weight:600}
.dsham_tabLabel{gap:6px;line-height:20px;white-space:nowrap}
.dsham_tabCount,.dsham_filterCount,.dsham_hitBadge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;padding:0 6px;box-sizing:border-box;line-height:18px;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;border-radius:6px;color:var(--archive-blue);background:var(--archive-tint)}

.dsham_settingsToolbar{display:grid;gap:12px;margin-bottom:8px;min-width:0}
.dsham_settingsSearch{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px}
.dsham_searchFieldWrap{position:relative;display:flex;align-items:center;min-width:0}
.dsham_settingsSearch .dsham_searchField{width:100%;height:42px;min-width:0;box-sizing:border-box;padding:0 40px 0 14px;gap:8px;border-radius:12px;background:var(--archive-paper);border:1px solid var(--dsw-alias-border-l3,var(--archive-line));transition:box-shadow .18s,border-color .18s}
.dsham_searchField input::placeholder{color:var(--archive-muted);opacity:.9}
.dsham_searchField input::-webkit-search-cancel-button{display:none}
.dsham_settingsSearch .dsham_searchField:focus-within{border-color:var(--archive-accent);box-shadow:0 0 0 3px var(--archive-tint)}
.dsham_searchField:focus-within svg{color:var(--archive-accent)}
.dsham_searchKbd,.dsham_clearQuery{position:absolute;inset-inline-end:10px;display:grid;place-items:center;width:22px;height:22px;box-sizing:border-box;background:var(--archive-soft);color:var(--archive-muted);border-radius:6px}
.dsham_searchKbd{pointer-events:none;font:12px ui-monospace,monospace;border:1px solid var(--archive-line);transition:opacity .16s}
.dsham_searchFieldWrap:focus-within .dsham_searchKbd{opacity:0}
.dsham_clearQuery{border:0;cursor:pointer;font-size:18px;line-height:1;border-radius:50%}
.dsham_clearQuery:hover{color:var(--archive-ink);background:var(--dsw-alias-interactive-bg-hover)}
.dsham_toolbarQuickActions>button{min-height:42px;gap:7px;min-width:42px;padding-inline:13px;border:1px solid var(--archive-line);border-radius:12px;box-shadow:none;font-size:13px;white-space:nowrap}
.dsham_toolbarQuickActions .dsham_filterToggle[aria-expanded=true],.dsham_toolbarQuickActions .dsham_filterToggle:has(.dsham_filterCount){background:var(--archive-tint);border-color:transparent;color:var(--archive-blue)}
.dsham_toolbarQuickActions .dsham_quickPill.is-active{background:color-mix(in srgb,var(--archive-gold) 12%,var(--archive-paper));border-color:transparent}
.dsham_quickPill.is-active svg,.dsham_settingsGroup button.dsham_favoriteOn,.dsham_settingsGroup button.dsham_favoriteOn:hover{color:var(--archive-gold)!important}
.dsham_activeChips{flex-wrap:wrap;min-width:0;gap:6px}
.dsham_activeChip,.dsham_activeChipReset{display:inline-flex;align-items:center;gap:7px;border:0;border-radius:7px;background:var(--archive-tint);color:var(--archive-blue);height:28px;max-width:min(260px,100%);padding:0 10px;font:inherit;font-size:12px;cursor:pointer}
.dsham_activeChip>span:first-child,.dsham_groupToggle>span:last-child,.dsham_selectLabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_activeChipClose{font-size:15px}
.dsham_activeChipReset{background:transparent;color:var(--archive-muted)}
.dsham_activeChips button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--archive-ink)}
.dsham_filterPanel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;padding:16px;background:var(--archive-soft);border-radius:14px}
.dsham_filterPanel[hidden]{display:none}
.dsham_filterField{display:grid;gap:6px;min-width:0;grid-template-columns:minmax(0,1fr)}
.dsham_fieldLabel{color:var(--archive-muted);font-size:12px;line-height:16px}
.dsham_filterActions{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;min-height:26px}
.dsham_favoriteFilter{cursor:pointer;font-size:13px}
.dsham_settingsFilter,.dsham_settingsFilter>span{width:100%;min-width:0}
.dsham_filterField :is(.dsham_menuSelectBtn,.dsham_dateTrigger){display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;min-width:0;height:36px;padding:0 10px;background:var(--archive-paper);box-shadow:none;border:1px solid var(--archive-line);font-size:13px}
.dsham_selectLabel{text-align:left}
.dsham_selectChevron{flex:none;transition:transform .2s var(--archive-ease)}
.dsham_menuSelectBtn.is-open .dsham_selectChevron{transform:rotate(180deg)}
.dsham_filterField .dsham_datePopover{right:0;left:auto;box-sizing:border-box;z-index:10}

.dsham_settingsSelection{position:relative;margin:0 0 8px;padding:6px 12px;box-sizing:border-box;border-radius:10px;transition:background-color .18s,box-shadow .18s}
.dsham_settingsSelection[data-selecting=true]{position:sticky;top:6px;z-index:3;background:var(--archive-tint);box-shadow:0 1px 2px var(--archive-line)}
.dsham_settingsSelectionMain,.dsham_settingsSelectionSummary,.dsham_settingsSelectionToggle,.dsham_settingsSelectionActions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.dsham_settingsSelectionMain{min-height:32px;justify-content:space-between}
.dsham_settingsSelectionSummary{min-width:0}
.dsham_settingsSelectionToggle{color:var(--archive-muted);font-size:13px;line-height:20px;cursor:pointer;gap:12px;padding-left:3px}
.dsham_settingsSelection[data-selecting=true] .dsham_settingsSelectionToggle{color:var(--archive-blue);font-weight:600}
.dsham_settingsSelectionActions,.dsham_resultSummary{margin-inline-start:auto}
.dsham_resultSummary,.dsham_settingsSelectionScope{color:var(--archive-muted);font-size:12px;font-variant-numeric:tabular-nums}
.dsham_resultSummary .dsham_groupControl{color:inherit;gap:5px;padding-inline:6px}
.dsham_resultSummary .dsham_groupControl:hover{color:var(--archive-blue)}
.dsham_settingsSelectionScope{margin:6px 0 0;overflow-wrap:anywhere}
.dsham_checkbox{display:block;flex:none;box-sizing:border-box;width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.dsham_settings .dsham_checkbox{accent-color:var(--archive-accent)}
.dsham_checkbox:disabled{opacity:.5;cursor:default}

.dsham_settingsGroup{margin:0 0 18px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--archive-paper);overflow:hidden}
.dsham_settingsGroupHeading{display:flex;align-items:center;justify-content:space-between;min-height:38px;padding:4px 12px 4px 15px;gap:8px;background:var(--archive-soft);user-select:none}
.dsham_settingsGroupTitle{display:flex;flex:1;min-width:0;margin:0;font-size:14px;font-weight:600}
.dsham_groupToggle{display:flex;align-items:center;gap:10px;width:100%;min-width:0;min-height:36px;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dsham_groupToggle>svg{flex:none;width:18px;height:18px;color:var(--archive-blue)}
.dsham_groupArrow{flex:none;display:grid;place-items:center;width:16px;height:16px;color:var(--archive-muted);transition:transform .23s var(--archive-ease)}
.dsham_groupToggle[aria-expanded=true] .dsham_groupArrow{transform:rotate(90deg)}
.dsham_settingsGroupMeta,.dsham_settingsActions,.dsham_settingsMeta{display:flex;align-items:center;gap:8px;flex:none}
.dsham_settingsCount,.dsham_settingsMeta{font-size:12px;color:var(--archive-muted);font-variant-numeric:tabular-nums;line-height:18px}
.dsham_settingsList{display:grid;grid-template-columns:minmax(0,1fr);border-top:1px solid var(--dsw-alias-border-l2)}
.dsham_settingsList[hidden]{display:none!important;border:0!important}
.dsham_rowBlock{display:grid;min-width:0}
.dsham_settingsRow{position:relative;display:grid;grid-template-columns:24px minmax(0,1fr) auto;align-items:center;gap:10px;min-height:46px;padding:4px 10px;box-sizing:content-box;transition:background-color .16s}
.dsham_settingsRow:not(:last-child),.dsham_rowBlock:not(:last-child)>.dsham_settingsRow:last-child{border-bottom:1px solid color-mix(in srgb,var(--archive-ink) 7%,transparent)}
.dsham_settingsRow:hover,.dsham_settingsRow:focus-within{background:var(--archive-soft)}
.dsham_settingsRow[data-selected=true]{background:var(--archive-tint)}
.dsham_settingsRow::before{position:absolute;inset:10px auto 10px 0;width:3px;border-radius:0 3px 3px 0;content:"";background:var(--archive-accent);transform:scaleY(0);transition:transform .2s var(--archive-ease)}
.dsham_settingsRow[data-selected=true]::before{transform:scaleY(1)}
.dsham_rowCheck{display:grid;place-items:center;align-self:stretch;cursor:pointer}
.dsham_settingsContent{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) auto;gap:0 14px;min-width:0}
.dsham_settingsTitleLink{width:100%;min-width:0;padding:8px 0;border:0;background:transparent;color:var(--archive-ink);font:inherit;font-size:14px;font-weight:500;line-height:20px;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;transition:color .16s}
.dsham_settingsTitleLink:hover:not(:disabled),.dsham_groupToggle:hover{color:var(--archive-blue)}
.dsham_settingsTitleLink:disabled{cursor:default;opacity:.6}
.dsham_settingsMeta{justify-content:flex-end;flex-wrap:wrap;gap:4px 8px}
.dsham_hitBadge{order:-1}
.dsham_settingsActions{gap:4px}
.dsham_settingsGroup .dsham_iconAction{box-shadow:none;border-color:transparent!important;color:var(--archive-muted)}
.dsham_settingsGroup .dsham_rowAction{min-height:30px;white-space:nowrap;padding-inline:11px;border-radius:8px;box-shadow:none;border:0;color:var(--archive-blue);background:transparent;font-size:13px;font-weight:500}
.dsham_settingsGroup .dsham_rowAction:hover:not(:disabled){background:var(--archive-tint)}
.dsham_settingsEmpty{display:grid;justify-items:center;gap:14px;padding:56px 12px;color:var(--archive-muted);text-align:center}
.dsham_settingsEmpty:empty{display:none}
.dsham_emptyIcon{width:56px;height:56px;border-radius:18px}
.dsham_emptyText{margin:0;font-size:14px;line-height:22px}
.dsham_settingsError,.dsham_settingsStatus{margin:8px 0 12px;padding:10px 14px;border-radius:10px;font-size:13px;white-space:pre-line;overflow-wrap:anywhere}
.dsham_settingsError{color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-interactive-bg-hover-danger,#f25a5a16)}
.dsham_settingsStatus{background:var(--archive-tint);color:var(--archive-blue)}
.dsham_toastFallback{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:1300;padding:8px 16px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2,Canvas);color:var(--dsw-alias-label-primary);font-size:13px;box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.28))}
.dsham_toastFallback[data-tone=danger]{color:var(--dsw-alias-state-error-primary)}
`,
	".dsham_maintenance{margin-block:14px 4px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);overflow:hidden}.dsham_maintenance>summary{cursor:pointer;padding:10px 14px;font-size:13px;font-weight:600;line-height:1.4;overflow-wrap:anywhere;user-select:none}.dsham_maintenance>summary:hover{background:var(--dsw-alias-interactive-bg-hover)}.dsham_maintenance>summary::marker{color:var(--dsw-alias-label-secondary)}.dsham_maintenance>summary:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px;border-radius:8px}.dsham_maintenance>summary>span{display:inline-flex;align-items:center;margin-inline-start:10px;padding:1px 8px;border-radius:999px;background:var(--dsw-alias-state-warn-tertiary,var(--dsw-alias-interactive-bg-hover));font-size:11px;font-weight:500;color:var(--dsw-alias-label-primary)}.dsham_organizer{display:grid;gap:8px;padding:12px 14px;border-top:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-variant-numeric:tabular-nums}.dsham_batchFeedback{display:grid;gap:8px;margin:0 0 12px;padding:10px 14px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:var(--dsw-radius-md,10px);font-size:13px;font-variant-numeric:tabular-nums}.dsham_resultLine{display:flex;align-items:baseline;flex-wrap:wrap;column-gap:10px;row-gap:4px}.dsham_organizerControls{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px}.dsham_idlePresets{display:inline-flex;align-items:center;gap:4px}.dsham_idleChip{height:26px;padding:0 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;font-variant-numeric:tabular-nums;cursor:pointer}.dsham_idleChip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.dsham_idleChip[data-active=true]{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary);font-weight:600}.dsham_idleChip:disabled{opacity:.45;cursor:default}.dsham_organizer label{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--dsw-alias-label-primary)}.dsham_number{width:84px;height:32px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-variant-numeric:tabular-nums}.dsham_disclosure{display:inline-flex;align-items:center;gap:6px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}.dsham_foldChevron{transition:transform 150ms ease}.dsham_foldChevron.is-open{transform:rotate(180deg)}.dsham_organizer p,.dsham_batchFeedback p{margin:0;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}.dsham_batchFeedback progress,.dsham_progressBar{width:100%;height:4px;appearance:none;-webkit-appearance:none;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.16))}.dsham_batchFeedback progress::-webkit-progress-value,.dsham_progressBar::-webkit-progress-value{background:var(--dsw-alias-state-business-primary);border-radius:999px}.dsham_batchFeedback progress::-moz-progress-bar,.dsham_progressBar::-moz-progress-bar{background:var(--dsw-alias-state-business-primary);border-radius:999px}.dsham_archivePreview{max-height:260px;overflow:auto;display:grid;gap:6px;padding:8px 0}.dsham_archivePreview label{display:flex;gap:8px;align-items:center;padding:4px 8px;border-radius:var(--dsw-radius-xs,6px);overflow-wrap:anywhere;cursor:pointer}.dsham_archivePreview label:hover{background:var(--dsw-alias-interactive-bg-hover)}",
	".dsham_dateFilter{display:flex;align-items:center;gap:8px;min-width:0;position:relative}.dsham_dateAlert{position:absolute;top:calc(100% + 4px);right:0;margin:0;width:max-content;max-width:240px;padding:4px 8px;background:var(--dsw-alias-bg-layer-2);border:0.5px solid var(--dsw-alias-state-error-primary);border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.25);z-index:1100;font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary);pointer-events:none}.dsham_dateRange{position:relative;display:inline-flex;align-items:center;flex:1 1 auto;min-width:0;box-sizing:border-box}.dsham_dateTrigger{display:inline-flex;align-items:center;gap:6px;width:100%;height:32px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;cursor:pointer;box-sizing:border-box;font-variant-numeric:tabular-nums}.dsham_dateTrigger:hover{border-color:var(--dsw-alias-border-l3)}.dsham_dateTrigger.is-open{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary)}.dsham_dateIcon,.dsham_dateChevron{flex:none;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center}.dsham_dateText{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;color:var(--dsw-alias-label-primary)}.dsham_dateText.placeholder{color:var(--dsw-alias-label-secondary)}.dsham_dateClearBtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);border-radius:50%;cursor:pointer;font-size:13px;line-height:1}.dsham_dateClearBtn:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}.dsham_dateInputSrOnly{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.dsham_datePopover{position:absolute;top:calc(100% + 4px);right:0;left:auto;z-index:1000;display:flex;gap:10px;padding:10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.16));box-sizing:border-box}.dsham_datePresets{width:88px;border-right:0.5px solid var(--dsw-alias-border-l2);padding-right:8px;display:flex;flex-direction:column;gap:3px;flex:none}.dsham_datePresetBtn{border:0;background:transparent;padding:5px 6px;text-align:left;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);border-radius:6px;cursor:pointer;white-space:nowrap}.dsham_datePresetBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.dsham_dateCalendar{width:224px;display:flex;flex-direction:column;gap:6px;flex:none}.dsham_dateCalHeader{display:flex;justify-content:space-between;align-items:center;padding:0 2px}.dsham_dateMonthTitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}.dsham_dateNavBtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;line-height:1}.dsham_dateNavBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.dsham_dateGrid{display:grid;grid-template-columns:repeat(7,1fr);row-gap:2px}.dsham_dateWeekday{font-size:11px;color:var(--dsw-alias-label-tertiary);text-align:center;padding:3px 0;font-weight:500}.dsham_dateDay{position:relative;height:26px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer;font-variant-numeric:tabular-nums}.dsham_dateDay.is-outside{color:var(--dsw-alias-label-quaternary)}.dsham_dateDay:not(.is-outside):hover{background:var(--dsw-alias-interactive-bg-hover);border-radius:4px}.dsham_dateDay.is-start{background:var(--dsw-alias-state-business-primary)!important;color:#fff!important;border-top-left-radius:6px;border-bottom-left-radius:6px}.dsham_dateDay.is-end{background:var(--dsw-alias-state-business-primary)!important;color:#fff!important;border-top-right-radius:6px;border-bottom-right-radius:6px}.dsham_dateDay.is-start.is-end{border-radius:6px!important}.dsham_dateDay.is-in-range{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-state-business-primary)}.dsham_dateDay.is-today::after{content:'';position:absolute;bottom:2px;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}.dsham_dateDay.is-start.is-today::after,.dsham_dateDay.is-end.is-today::after{background:#fff}",
	`
.dsham_discoveryStatus{display:grid;gap:6px;padding:4px 2px;margin:0 0 8px;font-size:12px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.dsham_discoveryStatus p{margin:0;color:var(--archive-muted)}
.dsham_discoveryStatusRow,.dsham_previewModalFooterBar,.dsham_previewToolbar,.dsham_previewErrorBox{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
.dsham_discoveryErrorText,.dsham_previewErrorBox{color:var(--dsw-alias-state-error-primary)!important}
.dsham_settingsSnippet{grid-column:1/-1;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;width:100%;padding:0 10px;margin:0 0 8px;border:0;border-inline-start:2px solid var(--archive-line);background:transparent;color:var(--archive-muted);font:inherit;font-size:13px;line-height:1.6;text-align:start;overflow:hidden;overflow-wrap:anywhere;cursor:pointer}
.dsham_settingsSnippet:hover:not(:disabled){color:var(--archive-ink);border-color:var(--archive-accent)}
.dsham_settings mark{background:var(--dsw-alias-state-warn-tertiary,#eabb4b4d);color:inherit;border-radius:3px;box-shadow:0 0 0 1px var(--dsw-alias-state-warn-tertiary,#eabb4b4d)}
.dsham_settings mark[data-active-match=true]{outline:2px solid var(--archive-accent);outline-offset:1px}
.dsham_settings .dsham_modalDialog{container:archive-dialog / inline-size;gap:16px}
.dsham_settings .dsham_modalWide{height:min(88dvh,820px);padding-block:18px}
.dsham_modalWide .dsham_modalHeader h2{font-size:18px;line-height:26px}
.dsham_previewModalFooterBar{width:100%}
.dsham_previewSessionNav,.dsham_previewModalPrimaryBtns,.dsham_previewToolbarMeta,.dsham_previewToolbarActions,.dsham_previewPager,.dsham_previewRole{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
.dsham_previewModalPrimaryBtns{margin-inline-start:auto}
.dsham_previewSessionPos,.dsham_previewCountText,.dsham_previewHint,.dsham_previewMessage small,.dsham_previewSeq{color:var(--archive-muted);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dsham_previewSessionNav button{min-width:32px;font-size:16px}
.dsham_previewMessages{overflow:auto;overflow-wrap:anywhere;overscroll-behavior:contain;scrollbar-gutter:stable;padding-inline-end:6px}
.dsham_previewToolbar{position:sticky;top:0;z-index:2;padding:4px 0 12px;border-bottom:1px solid var(--archive-line);background:var(--archive-paper);color:var(--archive-muted);font-size:12px}
.dsham_previewBadge,.dsham_matchStepper{display:inline-flex;align-items:center;border-radius:7px;font-size:12px;line-height:20px;font-weight:500}
.dsham_previewBadge{padding:2px 8px;background:var(--archive-tint);color:var(--archive-blue)}
.dsham_matchStepper{gap:4px;padding:2px 3px 2px 9px;background:var(--archive-soft);color:var(--archive-ink);font-variant-numeric:tabular-nums}
.dsham_matchStepBtn,.dsham_msgCopyBtn{padding:4px 8px;border:0;border-radius:6px;background:transparent;color:var(--archive-muted);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.dsham_matchStepBtn{width:26px;font-size:15px}
.dsham_matchStepBtn:hover,.dsham_msgCopyBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--archive-blue)}
.dsham_previewPager{justify-content:center;padding:14px 0 8px}
.dsham_previewMessage{font-size:14px;line-height:1.75;max-width:100%;box-sizing:border-box;margin:14px 0;padding:6px 18px 10px}
.dsham_previewMessage[data-role=user]{padding-block:14px;border-radius:14px;background:var(--archive-soft)}
.dsham_previewRole{margin-bottom:9px;font-size:13px}
.dsham_previewAvatar{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;background:var(--archive-accent);color:white;font-size:11px;font-weight:600}
.dsham_previewRole[data-role=user]>.dsham_previewAvatar{background:var(--dsw-alias-interactive-bg-hover);color:var(--archive-ink)}
.dsham_msgCopyBtn{margin-inline-start:auto}
.dsham_msgCopyBtn[data-copied=true]{background:var(--archive-tint);color:var(--archive-blue)}
.dsham_previewRaw{margin:0;white-space:pre-wrap;font:inherit;overflow-wrap:anywhere}
.dsham_previewMessage pre:not(.dsham_previewRaw){white-space:pre;overflow-x:auto;max-width:100%;padding:12px;border-radius:10px;background:var(--archive-soft);box-sizing:border-box}
.dsham_previewMessage table{display:block;max-width:100%;overflow-x:auto}
.dsham_previewMessage img{max-width:100%}
.dsham_previewMessage p{font-size:14px;line-height:1.75;margin:0 0 8px}
.dsham_previewMessage p:last-child{margin-bottom:0}
.dsham_previewStateText{padding:24px 8px;text-align:center;color:var(--archive-muted);font-size:13px}
.dsham_previewErrorBox{padding:12px;border-radius:10px;border:1px solid currentColor;font-size:13px}

@container archive (min-width:840px){
	.dsham_filterPanel{grid-template-columns:1fr 1.35fr 1fr 1fr}
	.dsham_filterField .dsham_datePopover{right:auto;left:0}
}
@container archive (max-width:690px){
	.dsham_settingsContent{grid-template-columns:minmax(0,1fr);gap:2px}
	.dsham_settingsTitleLink{padding:0}
	.dsham_settingsMeta{justify-content:flex-start;font-size:11px;line-height:16px}
	.dsham_hitBadge{order:0}
	.dsham_settingsSnippet{margin-top:4px}
	.dsham_toolbarQuickActions .dsham_quickPill{padding:0 8px}
	.dsham_quickPill>span{display:none}
}
@container archive (max-width:530px){
	.dsham_settingsHeader{align-items:stretch;flex-direction:column;margin-bottom:14px;gap:14px}
	.dsham_settingsHeader>div:last-child{flex:auto}
	.dsham_settingsSearch,.dsham_toolbarQuickActions{gap:6px}
	.dsham_settingsSearch .dsham_searchField{padding-inline:9px 32px;gap:5px}
	.dsham_toolbarQuickActions>button{padding-inline:10px}
	.dsham_settingsRow{gap:5px;grid-template-columns:20px minmax(0,1fr) auto;padding-inline:8px}
	.dsham_settingsActions,.dsham_settingsGroupMeta{gap:1px}
	.dsham_settingsGroupHeading{padding-inline:10px 8px}
	.dsham_settingsGroup .dsham_rowAction{padding-inline:6px}
	.dsham_settingsSelection{padding:4px 6px}
	.dsham_settingsSelectionToggle{padding-left:4px;gap:8px}
	.dsham_settingsGroup{border-radius:12px;margin-bottom:12px}
	.dsham_resultSummary{gap:4px}
	.dsham_settingsSelectionMain{gap:6px}
	.dsham_filterPanel{grid-template-columns:minmax(0,1fr);padding:12px}
	.dsham_filterField .dsham_datePopover{max-width:100%;width:100%;min-width:0;flex-direction:column}
	.dsham_filterField .dsham_datePresets{width:100%;flex-direction:row;flex-wrap:wrap;border:0;padding:0}
	.dsham_filterField .dsham_dateCalendar{width:100%}
}
@container archive (max-width:390px){
	.dsham_filterToggle>svg,.dsham_tabLabel>svg,.dsham_searchKbd,.dsham_resultSummary>span:has(+button){display:none}
	.dsham_settingsSearch .dsham_searchField:has(input:placeholder-shown){padding-inline-end:5px}
	.dsham_settingsRow{grid-template-columns:20px minmax(0,1fr);gap:4px 8px;padding:9px 8px 5px}
	.dsham_rowCheck{align-self:start;padding-block:2px}
	.dsham_settingsActions{grid-column:2;justify-content:flex-end;gap:4px}
	.dsham_settingsContent{display:block}
	.dsham_settingsTitleLink{display:block;white-space:normal;overflow-wrap:anywhere}
	.dsham_settingsMeta{margin-top:3px}
	.dsham_settingsGroupHeading{gap:3px}
	.dsham_groupToggle{gap:6px}
}
@media (max-width:620px){
	.dsham_settings .dsham_modalDialog{padding:16px;max-width:calc(100vw - 24px);gap:10px}
	.dsham_settings .dsham_modalWide{width:100%!important;max-height:calc(100dvh - 28px)!important;height:100%}
}
@container archive-dialog (max-width:560px){
	.dsham_previewMessages{padding:0;scrollbar-gutter:auto}
	.dsham_previewToolbarActions{gap:6px}
	.dsham_previewToolbarActions>button{padding-inline:7px}
	.dsham_previewPager .dsham_previewHint{display:none}
	.dsham_previewMessage{padding-inline:10px;margin-block:9px}
	.dsham_previewModalFooterBar{justify-content:center}
	.dsham_previewModalPrimaryBtns{margin:0;justify-content:center}
	.dsham_previewModalPrimaryBtns button{font-size:13px;padding-inline:10px}
}
@media (max-height:520px){
	.dsham_settings .dsham_modalDialog{max-height:calc(100dvh - 24px)!important;padding-block:10px;gap:8px}
	.dsham_previewToolbar{position:static}
	.dsham_previewModalFooterBar{gap:4px}
}
@media(pointer:coarse){
	.dsham_settings .dsham_rowAction,.dsham_settings .dsham_msgCopyBtn,.dsham_settings .dsham_matchStepBtn{min-height:40px}
	.dsham_settings .dsham_matchStepBtn{width:34px}
}

/* Animate the surface once. Virtualized rows must not replay animations on scroll. */
@keyframes dsham-enter{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
@keyframes dsham-dialog{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
@keyframes dsham-fade{from{opacity:0}to{opacity:1}}
@keyframes dsham-star{0%{transform:scale(.82) rotate(-12deg)}55%{transform:scale(1.23) rotate(5deg)}100%{transform:none}}
@keyframes dsham-scan{from{transform:translateX(-100%)}to{transform:translateX(300%)}}
@media(prefers-reduced-motion:no-preference){
	.dsham_settingsHeader,.dsham_results,.dsham_previewMessages{animation:dsham-enter .24s var(--archive-ease)}
	.dsham_filterPanel:not([hidden]),.dsham_activeChip,.dsham_settingsSelectionActions,.dsham_maintenance[open]>.dsham_organizer,.dsham_batchFeedback,.dsham_settingsStatus,.dsham_datePopover{animation:dsham-enter .18s var(--archive-ease)}
	.dsham_settingsList:not([hidden]),.dsham_modalMask,.dsham_emptyIcon,.dsham_settingsError,.dsham_tabCount{animation:dsham-fade .18s ease-out}
	.dsham_modalRoot[open] .dsham_modalDialog,.dsham_sidebarCard{animation:dsham-dialog .24s cubic-bezier(.2,.8,.2,1)}
	.dsham_settings :is(.dsham_toolbarQuickActions button,.dsham_rowAction,.dsham_iconAction,.dsham_modalFooter button,.dsham_idleChip,.dsham_activeChip,.dsham_msgCopyBtn,.dsham_modalClose),.dsham_sidebarCardBtn{transition:background-color .16s,color .16s,box-shadow .16s,scale .16s}
	.dsham_settings button:not(:disabled):active,.dsham_sidebarCardBtn:not(:disabled):active{scale:.965}
	.dsham_settingsActions button[aria-pressed=true]:focus svg,.dsham_quickPill.is-active svg,.dsham_starSlot[data-favorited=true] .dsham_rowStar:focus svg{animation:dsham-star .32s ease-out}
	.dsham_settingsRow[aria-busy=true]{opacity:.55}
	.dsham_searchFieldWrap[data-searching=true]::after{content:"";position:absolute;inset:auto auto 0 0;height:2px;width:33.333%;background:linear-gradient(90deg,transparent,var(--archive-accent),transparent);animation:dsham-scan 1s ease-in-out .15s infinite both}
	.dsham_searchFieldWrap[data-searching=true]{clip-path:inset(-4px 0 -4px round 10px)}
	.dsham_previewMessages mark[data-active-match=true]{animation:dsham-fade .2s ease-out}
}
@media(prefers-reduced-motion:reduce){
	.dsham_settings *,.dsham_settings *::before,.dsham_settings *::after,.dsham_sidebarCard,.dsham_sidebarCardBtn,.dsham_rowStar svg{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
`,
].join("");
