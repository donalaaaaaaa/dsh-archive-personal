/**
 * 纯浅色主题 GPU 合成工作台样式表（方案 4 · 工作区手风琴目录，深度融合 DSH 与 Claude Style 浅色视觉 Token）。
 * 零外框卡片嵌套、零深色分支冗余；虚拟列表行通过 translate3d + contain:strict 独立合成。
 */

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

export const ROW_FAVORITE_BASE_CSS = "[data-row-key^='session:']{position:relative}.dsham_starSlot{display:none;position:absolute;left:calc(8px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(8px + var(--dsh-workspace-indent,0px));top:50%;transform:translateY(-50%);align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:20px;z-index:1;pointer-events:none}.dsham_starSlot[data-favorited='true']{display:inline-flex;pointer-events:auto}[data-row-key^='session:'][data-dsham-favorited='true']:not([data-dsham-has-status='true'])>span:first-child:not(:has([data-state])){opacity:0}[data-row-key^='session:'][data-dsham-has-status='true']>span:first-child,[data-row-key^='session:']>span:first-child:has([data-state]){opacity:1}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_starSlot,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_starSlot{width:10px;height:10px;top:auto;bottom:3px;left:calc(15px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(15px + var(--dsh-workspace-indent,0px));transform:none}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar{width:10px;height:10px}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar svg,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar svg{width:10px;height:10px;filter:drop-shadow(0 0 1px rgba(0,0,0,.35))}.dsham_rowStar{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:16px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);cursor:pointer;flex:none;border-radius:4px}.dsham_starSlot[data-favorited='true'] .dsham_rowStar{color:var(--dsw-alias-state-business-primary,#d99a1e)}.dsham_rowStar svg{display:block;width:16px;height:16px;flex:none}";

export const ROW_FAVORITE_HOVER_CSS = "[data-row-key^='session:']:hover .dsham_starSlot{display:inline-flex;pointer-events:auto}[data-row-key^='session:']:hover>span:first-child:not(:has([data-state])){opacity:0}";

export const CORE_GLOBAL_CSS = [
	".dsham_sidebarCardRoot{position:fixed;inset:0;z-index:1200;pointer-events:none}.dsham_sidebarCardBackdrop{position:fixed;inset:0;pointer-events:auto;background:rgba(15,23,42,.12)}.dsham_sidebarCard{position:fixed;pointer-events:auto;box-sizing:border-box;width:min(300px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow-y:auto;padding:16px 18px 14px;border-radius:14px;background:var(--dsw-menu-surface-fill,#ffffff);border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);box-shadow:0 12px 32px rgba(15,23,42,.14);color:var(--dsw-alias-label-primary,#1f1e1c);display:flex;flex-direction:column;gap:8px}.dsham_sidebarCardTitle{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#1f1e1c)}.dsham_sidebarCardDesc{margin:0;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b6860)}.dsham_sidebarCardError{margin-top:2px;font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary,#dc2626);white-space:pre-line}.dsham_sidebarCardFooter{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:8px}.dsham_sidebarCardBtn{border:0.5px solid transparent;background:transparent;padding:6px 13px;border-radius:8px;font:inherit;font-size:13px;font-weight:500;line-height:18px;cursor:pointer;transition:background-color .14s ease}.dsham_sidebarCardBtnCancel{color:var(--dsw-alias-label-primary,#1f1e1c);border-color:var(--dsw-alias-border-l2,#e5e7eb)}.dsham_sidebarCardBtnCancel:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f4f3ef)}.dsham_sidebarCardBtnDanger{color:var(--dsw-alias-state-error-primary,#dc2626);background:#fef2f2;border-color:#fecaca}.dsham_sidebarCardBtnDanger:hover:not(:disabled){background:#fee2e2}.dsham_sidebarCardBtn:disabled{opacity:.45;cursor:default}",
	".dsham_moveSessionWrap{position:relative}.dsham_moveSubmenu{position:fixed;z-index:1100;min-width:168px;max-width:280px;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;padding:4px;display:flex;flex-direction:column;gap:0;border:0.5px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;background:var(--dsw-menu-surface-fill,#ffffff);box-shadow:0 10px 28px rgba(15,23,42,.12);color:var(--dsw-alias-label-primary,#1f1e1c);isolation:isolate;scrollbar-width:none}.dsham_moveSubmenu::before{content:'';position:absolute;top:0;bottom:0;left:-6px;width:8px}.dsham_moveSubmenu[data-dsham-side=\"left\"]::before{left:auto;right:-6px}.dsham_moveSubmenu::-webkit-scrollbar{display:none}.dsham_moveSubmenuEmpty{padding:8px 10px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b6860)}",
	".dsham_toastFallback{position:fixed;right:20px;bottom:20px;z-index:1400;padding:9px 14px;border-radius:10px;font-size:13px;font-weight:500;background:#ffffff;color:#1f1e1c;border:0.5px solid var(--dsw-alias-border-l2,#e2e4e8);box-shadow:0 10px 26px rgba(15,23,42,.12)}.dsham_toastFallback[data-tone='danger']{background:#fef2f2;color:#b91c1c;border-color:#fecaca}",
	"div:has([data-dsham-archive-icon])+div[role=\"separator\"],div:has([data-dsham-archive-icon])+div[class*=\"separator\"]{display:none!important}",
	"[data-dsham-favorites-hidden='true']{display:none!important}button[data-dsham-favorites-only='true'][data-active='true']::after{content:\"\\2713\";margin-left:auto;padding-left:12px;font-size:12px;line-height:1;color:var(--dsw-alias-state-business-primary,#2f6feb)}",
].join("");

export const WORKBENCH_CSS = `
/* DSH Personal Archive 1.0 · Scheme 4 Folder-First Native Light Workbench */
.dsham_wb{
	--wb-surface:var(--dsw-alias-bg-layer-2,#ffffff);
	--wb-subtle:color-mix(in srgb,var(--wb-ink) 4%,var(--wb-surface));
	--wb-hover:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--wb-ink) 5%,var(--wb-surface)));
	--wb-active:color-mix(in srgb,var(--wb-ink) 7%,var(--wb-surface));
	--wb-ink:var(--dsw-alias-label-primary,#1f1e1c);
	--wb-muted:var(--dsw-alias-label-secondary,#6b6860);
	--wb-faint:var(--dsw-alias-label-tertiary,#9a968e);
	--wb-line:var(--dsw-alias-border-l2,rgba(31,30,28,.09));
	--wb-line-strong:var(--dsw-alias-border-l3,rgba(31,30,28,.16));
	--wb-accent:var(--dsw-alias-state-business-primary,#d97757);
	--wb-accent-soft:color-mix(in srgb,var(--wb-accent) 10%,var(--wb-surface));
	--wb-accent-border:color-mix(in srgb,var(--wb-accent) 32%,var(--wb-line));
	--wb-bubble:var(--dsw-specific-bubble,color-mix(in srgb,var(--wb-ink) 5%,var(--wb-surface)));
	--wb-danger:var(--dsw-alias-state-error-primary,#c94136);
	--wb-danger-soft:#fef2f2;
	--wb-mark:#fde68a;
	--wb-mark-active:#facc15;
	--wb-ease:cubic-bezier(.22,1,.36,1);
	container:archive / inline-size;
	box-sizing:border-box;
	position:relative;
	display:flex;
	flex-direction:column;
	width:100%;
	min-width:0;
	height:100%;
	min-height:480px;
	color:var(--wb-ink);
	font-family:inherit;
	-webkit-font-smoothing:antialiased;
	isolation:isolate;
}
.dsham_wb *,.dsham_wb *::before,.dsham_wb *::after{box-sizing:border-box}
.dsham_wb [hidden]{display:none!important}
.dsham_wb button,.dsham_wb input,.dsham_wb select{font-family:inherit;color:inherit}
.dsham_wb :where(button,input,select,[tabindex]):focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px}
.dsham_svg{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}

/* Minimal Single-Line Header (Scheme 4: NO emblem box, NO subtitle fluff) */
.dsham_wb_head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 0 12px;flex:none}
.dsham_wb_title{margin:0;font-size:18px;font-weight:600;line-height:24px;letter-spacing:-.2px;color:var(--wb-ink);flex:none}
.dsham_wb_headRight{display:flex;align-items:center;gap:6px;min-width:0;flex:1;justify-content:flex-end}

/* Quiet Borderless Soft-Fill Search */
.dsham_wb_searchBox{position:relative;display:flex;align-items:center;width:min(240px,100%);height:32px;border:0.5px solid transparent;border-radius:9px;background:var(--wb-subtle);padding:0 8px 0 10px;gap:6px;transition:width 180ms var(--wb-ease),background-color 140ms ease,border-color 140ms ease}
.dsham_wb_searchBox:focus-within{width:min(290px,100%);background:var(--wb-surface);border-color:var(--wb-line-strong)}
.dsham_wb_searchBox .dsham_svg{color:var(--wb-faint)}
.dsham_wb_searchBox:focus-within .dsham_svg{color:var(--wb-muted)}
.dsham_wb_searchInput{flex:1;min-width:0;height:100%;border:0;background:transparent;font-size:13px;outline:none;color:var(--wb-ink)}
.dsham_wb_searchInput::placeholder{color:var(--wb-faint)}
.dsham_wb_searchInput::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
.dsham_wb_kbd{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:4px;border:0.5px solid var(--wb-line);background:var(--wb-surface);font:11px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--wb-faint);pointer-events:none}
.dsham_wb_searchBox:focus-within .dsham_wb_kbd{display:none}
.dsham_wb_clearBtn{display:inline-grid;place-items:center;width:18px;height:18px;border:0;border-radius:50%;background:transparent;color:var(--wb-muted);cursor:pointer;font-size:15px;line-height:1;padding:0}
.dsham_wb_clearBtn:hover{background:var(--wb-hover);color:var(--wb-ink)}

/* Clean Underline Tabs (3 tabs: 未归档 / 已归档 / 星标收藏) */
.dsham_wb_tabs{position:relative;display:flex;align-items:center;gap:22px;border-bottom:0.5px solid var(--wb-line);flex:none}
.dsham_wb_tab{position:relative;display:inline-flex;align-items:center;gap:6px;padding:0 0 10px;border:0;background:transparent;font-size:13.5px;font-weight:500;color:var(--wb-muted);cursor:pointer;white-space:nowrap;transition:color 140ms ease}
.dsham_wb_tab:hover{color:var(--wb-ink)}
.dsham_wb_tab[aria-selected="true"]{color:var(--wb-ink);font-weight:600}
.dsham_wb_tabCount{font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--wb-faint)}
.dsham_wb_tab[aria-selected="true"] .dsham_wb_tabCount{color:var(--wb-accent)}
.dsham_wb_tabIndicator{position:absolute;left:0;bottom:-0.5px;height:2px;border-radius:2px;background:var(--wb-ink);transform:translate3d(0,0,0);transition:transform 180ms var(--wb-ease),width 180ms var(--wb-ease);will-change:transform;pointer-events:none}

/* Buttons (Clean, Native Light, Readable Sizes) */
.dsham_btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:0.5px solid var(--wb-line-strong);background:var(--wb-surface);color:var(--wb-ink);font-size:13px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;transition:background-color 120ms ease,border-color 120ms ease,color 120ms ease}
.dsham_btn:hover:not(:disabled){background:var(--wb-hover)}
.dsham_btn:disabled{opacity:.42;cursor:default}
.dsham_btn.is-sm{height:28px;padding:0 10px;font-size:12.5px;border-radius:7px}
.dsham_btn.is-icon{width:30px;height:30px;padding:0;position:relative}
.dsham_btn.is-sm.is-icon{width:26px;height:26px;padding:0}
.dsham_btn.is-ghost{border-color:transparent;background:transparent;color:var(--wb-muted)}
.dsham_btn.is-ghost:hover:not(:disabled){background:var(--wb-hover);color:var(--wb-ink)}
.dsham_btn.is-primary{background:var(--wb-ink);border-color:var(--wb-ink);color:#ffffff}
.dsham_btn.is-primary:hover:not(:disabled){opacity:.88}
.dsham_btn.is-active{background:var(--wb-accent-soft);border-color:var(--wb-accent-border);color:var(--wb-accent)}
.dsham_btn.is-danger{color:var(--wb-danger);border-color:color-mix(in srgb,var(--wb-danger) 28%,transparent);background:var(--wb-danger-soft)}
.dsham_btn.is-danger:hover:not(:disabled){background:#fee2e2}
.dsham_dot{position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--wb-accent);pointer-events:none}

/* Main Split Grid (Settings <840px: 1-col + smooth full-width drilldown; Sidebar >=840px: hairline split) */
.dsham_wb_body{position:relative;display:grid;grid-template-columns:minmax(0,1fr);flex:1 1 auto;min-height:0;overflow:hidden}
@container archive (min-width: 840px){
	.dsham_wb_body{grid-template-columns:minmax(360px,46%) minmax(0,1fr)}
}

/* Left Column — COMPLETELY FRAMELESS (NO outer bordered box!) */
.dsham_wb_left{display:flex;flex-direction:column;min-width:0;min-height:0;background:transparent;overflow:hidden}
@container archive (min-width: 840px){
	.dsham_wb_left{border-right:0.5px solid var(--wb-line);padding-right:14px}
}

/* Filter Drawer & Active Chips */
.dsham_wb_chips{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 0 4px;flex:none}
.dsham_chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:7px;border:0.5px solid var(--wb-accent-border);background:var(--wb-accent-soft);color:var(--wb-accent);font-size:12px;font-weight:500;cursor:pointer;max-width:220px}
.dsham_chip span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_chip_clear{border:0;background:transparent;color:var(--wb-muted);font-size:12px;cursor:pointer;padding:2px 6px;border-radius:6px}
.dsham_chip_clear:hover{background:var(--wb-hover);color:var(--wb-ink)}

.dsham_wb_filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 10px;padding:10px 12px;margin:8px 0 2px;border-radius:10px;background:var(--wb-subtle);flex:none}
.dsham_field{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsham_field_label{font-size:11.5px;font-weight:500;color:var(--wb-muted)}
.dsham_select{width:100%;height:30px;padding:0 8px;border-radius:7px;border:0.5px solid var(--wb-line-strong);background:var(--wb-surface);font-size:12.5px;color:var(--wb-ink);cursor:pointer}
.dsham_seg{display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:2px;border-radius:7px;background:var(--wb-surface);border:0.5px solid var(--wb-line);height:30px}
.dsham_seg button{border:0;background:transparent;border-radius:5px;font-size:12px;font-weight:500;color:var(--wb-muted);cursor:pointer;padding:0 8px;white-space:nowrap}
.dsham_seg button.is-on{background:var(--wb-subtle);color:var(--wb-ink);font-weight:600}

/* Idle Organizer Strip — tucked cleanly INSIDE Unarchived tab ONLY */
.dsham_wb_idle{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 2px;border-bottom:0.5px solid var(--wb-line);flex:none}
.dsham_wb_idleLeft{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.dsham_pill{height:26px;padding:0 8px;border-radius:6px;border:0;background:transparent;font-size:12px;font-weight:500;color:var(--wb-muted);cursor:pointer;font-variant-numeric:tabular-nums;transition:background-color 110ms ease,color 110ms ease}
.dsham_pill:hover{background:var(--wb-hover);color:var(--wb-ink)}
.dsham_pill.is-on{background:var(--wb-subtle);color:var(--wb-ink);font-weight:600}
.dsham_daysInput{width:50px;height:26px;padding:0 6px;border-radius:6px;border:0.5px solid var(--wb-line-strong);background:var(--wb-surface);font-size:12px;font-variant-numeric:tabular-nums;text-align:center}

/* Quiet Feedback Banners */
.dsham_banner{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-top:6px;border-radius:8px;font-size:12.5px;background:var(--wb-subtle);color:var(--wb-muted);flex-wrap:wrap;flex:none}
.dsham_banner.is-warn{background:#fffbeb;color:#92400e}
.dsham_banner.is-error{background:var(--wb-danger-soft);color:#b91c1c}
.dsham_banner.is-ok{background:#f0fdf4;color:#166534}
.dsham_progressTrack{width:100%;height:3px;border-radius:99px;background:var(--wb-line);overflow:hidden;margin-top:4px}
.dsham_progressFill{height:100%;background:var(--wb-accent);transform-origin:left center;transition:transform 140ms linear;will-change:transform}

/* GPU-Composited Virtual List Viewport (Frameless, flush on DSH paper) */
.dsham_vlist{position:relative;flex:1 1 auto;min-height:220px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;contain:strict;background:transparent;padding-top:6px}
.dsham_vlist_spacer{position:relative;width:100%;pointer-events:none}
.dsham_vlist_layer{position:absolute;inset:6px 0 auto 0;width:100%;contain:layout style}
.dsham_vrow{position:absolute;top:0;left:0;right:0;contain:layout style paint;will-change:transform}

/* Scheme 4: Workspace Folder Accordion Header */
.dsham_vgroup{display:flex;align-items:center;justify-content:space-between;gap:8px;height:36px;padding:0 6px;border-radius:8px;user-select:none;transition:background-color 110ms ease}
.dsham_vgroup:hover{background:var(--wb-hover)}
.dsham_vgroup_toggle{display:inline-flex;align-items:center;gap:7px;min-width:0;flex:1;border:0;background:transparent;padding:0;cursor:pointer;text-align:left;font-size:13px;font-weight:500;color:var(--wb-ink)}
.dsham_vgroup_chev{transition:transform 140ms var(--wb-ease);color:var(--wb-faint)}
.dsham_vgroup[data-open="true"] .dsham_vgroup_chev{transform:rotate(90deg)}
.dsham_vgroup_folder{color:var(--wb-muted)}
.dsham_vgroup_title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_vgroup_cnt{font-size:12px;font-weight:400;color:var(--wb-faint);font-variant-numeric:tabular-nums;flex:none}
.dsham_vgroup_acts{display:flex;align-items:center;gap:4px;flex:none;opacity:0;transition:opacity 110ms ease}
.dsham_vgroup:hover .dsham_vgroup_acts,.dsham_vgroup:focus-within .dsham_vgroup_acts{opacity:1}
.dsham_textAct{height:24px;padding:0 7px;border:0;border-radius:6px;background:transparent;font-size:12px;font-weight:500;color:var(--wb-muted);cursor:pointer;white-space:nowrap;transition:background-color 110ms ease,color 110ms ease}
.dsham_textAct:hover{background:var(--wb-active);color:var(--wb-ink)}
.dsham_textAct.is-danger:hover{background:var(--wb-danger-soft);color:var(--wb-danger)}

/* Scheme 4: Indented Sidebar-Style Session Row */
.dsham_srow{display:flex;align-items:center;gap:9px;padding:0 10px 0 26px;border-radius:8px;background:transparent;cursor:pointer;transition:background-color 110ms ease}
.dsham_srow:hover{background:var(--wb-hover)}
.dsham_srow[data-active="true"]{background:var(--wb-active)}
.dsham_srow_chk{width:15px;height:15px;margin:0;accent-color:var(--wb-ink);cursor:pointer;flex:none;opacity:0;transition:opacity 110ms ease}
.dsham_srow:hover .dsham_srow_chk,.dsham_srow:focus-within .dsham_srow_chk,.dsham_srow[data-checked="true"] .dsham_srow_chk,.dsham_wb[data-selecting="true"] .dsham_srow_chk{opacity:1}
.dsham_srow_body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsham_srow_top{display:flex;align-items:center;gap:6px;min-width:0}
.dsham_srow_title{flex:1;min-width:0;font-size:13.5px;font-weight:450;line-height:20px;color:var(--wb-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_srow[data-active="true"] .dsham_srow_title{font-weight:550}
.dsham_srow_hit{font-size:11.5px;font-weight:500;color:var(--wb-accent);flex:none}
.dsham_srow_time{font-size:12px;color:var(--wb-faint);font-variant-numeric:tabular-nums;white-space:nowrap;flex:none}
.dsham_srow_snip{font-size:12px;line-height:16px;color:var(--wb-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_srow_snip mark,.dsham_srow_title mark{background:var(--wb-mark);color:var(--wb-ink);border-radius:3px;padding:0 2px}
.dsham_srow_starPinned{color:var(--wb-accent);display:inline-flex;align-items:center;flex:none}
.dsham_srow_acts{display:flex;align-items:center;gap:2px;flex:none;opacity:0;transition:opacity 110ms ease}
.dsham_srow:hover .dsham_srow_acts,.dsham_srow:focus-within .dsham_srow_acts,.dsham_srow[data-active="true"] .dsham_srow_acts{opacity:1}
.dsham_starBtn{display:inline-grid;place-items:center;width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:var(--wb-muted);cursor:pointer;padding:0}
.dsham_starBtn:hover{background:var(--wb-active);color:var(--wb-ink)}
.dsham_starBtn.is-fav{color:var(--wb-accent)}

/* Pure Quiet Whitespace Empty State (NO box, NO card, NO buttons) */
.dsham_empty{display:flex;align-items:center;justify-content:center;padding:72px 16px;text-align:center;font-size:13px;color:var(--wb-faint)}

/* Dedicated Full-Width Light Selection Bar (Readable 13.5px text & 32px buttons, NEVER overlaps rows) */
.dsham_selBar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 4px 2px;margin-top:4px;border-top:0.5px solid var(--wb-line);background:var(--wb-surface);flex:none;flex-wrap:wrap}
.dsham_selLeft{display:flex;align-items:center;gap:10px;min-width:0}
.dsham_checkLabel{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:13.5px;font-weight:600;color:var(--wb-ink);user-select:none}
.dsham_chk{width:15px;height:15px;margin:0;accent-color:var(--wb-ink);cursor:pointer;flex:none}
.dsham_selHint{font-size:12.5px;color:var(--wb-muted)}
.dsham_selRight{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* Reader / Preview Pane: Full-width Drill-down on <840px (Settings Modal), Persistent Split on >=840px */
.dsham_pv{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--wb-surface);overflow:hidden}
@container archive (max-width: 839px){
	.dsham_pv{position:absolute;inset:0;z-index:20;transform:translate3d(20px,0,0);opacity:0;pointer-events:none;transition:transform 180ms var(--wb-ease),opacity 150ms ease}
	.dsham_pv[data-open="true"]{transform:translate3d(0,0,0);opacity:1;pointer-events:auto}
}
@container archive (min-width: 840px){
	.dsham_pv{padding-left:16px}
	.dsham_pv_backBtn{display:none!important}
}
.dsham_pv_head{display:flex;flex-direction:column;gap:8px;padding:0 0 12px;border-bottom:0.5px solid var(--wb-line);flex:none}
.dsham_pv_titleRow{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsham_pv_titleLeft{display:flex;align-items:center;gap:6px;min-width:0;flex:1}
.dsham_pv_title{margin:0;font-size:14.5px;font-weight:600;line-height:20px;color:var(--wb-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_pv_meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dsham_pv_pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--wb-muted)}
.dsham_pv_tag{font-size:12px;color:var(--wb-muted);font-variant-numeric:tabular-nums}
.dsham_pv_tag.is-accent{color:var(--wb-accent);font-weight:500}
.dsham_pv_tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsham_pv_body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 2px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}
.dsham_pv_empty{margin:auto;text-align:center;max-width:280px;padding:24px;color:var(--wb-faint);font-size:13px;line-height:1.6}
.dsham_pv_pager{align-self:center}
.dsham_turn{display:flex;flex-direction:column;gap:5px;padding:10px 14px;border-radius:12px}
.dsham_turn.is-user{background:var(--wb-bubble)}
.dsham_turn.is-assistant{background:transparent;padding:4px 4px}
.dsham_turn_head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.dsham_turn_role{font-weight:600;color:var(--wb-muted)}
.dsham_turn.is-assistant .dsham_turn_role{color:var(--wb-accent)}
.dsham_turn_seq{color:var(--wb-faint);font-variant-numeric:tabular-nums;margin-left:6px;font-weight:400}
.dsham_turn_copy{border:0;background:transparent;color:var(--wb-faint);font-size:12px;cursor:pointer;padding:2px 6px;border-radius:5px;opacity:0;transition:opacity 110ms ease}
.dsham_turn:hover .dsham_turn_copy{opacity:1}
.dsham_turn_copy:hover{background:var(--wb-hover);color:var(--wb-ink)}
.dsham_turn_body{font-size:13.5px;line-height:1.68;color:var(--wb-ink);word-break:break-word}
.dsham_turn_body p{margin:0 0 8px}
.dsham_turn_body p:last-child{margin-bottom:0}
.dsham_turn_body h4,.dsham_turn_body h5,.dsham_turn_body h6{margin:10px 0 6px;font-size:14px;font-weight:650}
.dsham_turn_body blockquote{margin:6px 0;padding:4px 10px;border-left:2.5px solid var(--wb-line-strong);color:var(--wb-muted)}
.dsham_turn_body ul,.dsham_turn_body ol{margin:4px 0 8px;padding-left:20px}
.dsham_turn_body li{margin:2px 0}
.dsham_turn_body code{padding:1px 5px;border-radius:4px;background:var(--wb-subtle);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.dsham_turn_body mark{background:var(--wb-mark);color:var(--wb-ink);border-radius:3px;padding:0 2px}
.dsham_turn_body mark.is-current{background:var(--wb-mark-active);box-shadow:0 0 0 1.5px var(--wb-accent)}
.dsham_codeBlock{margin:8px 0;border:0.5px solid var(--wb-line);border-radius:9px;overflow:hidden;background:var(--wb-subtle)}
.dsham_codeHead{display:flex;align-items:center;justify-content:space-between;padding:4px 10px;border-bottom:0.5px solid var(--wb-line);font-size:11.5px;color:var(--wb-muted)}
.dsham_codeCopy{border:0;background:transparent;color:var(--wb-muted);font-size:11.5px;cursor:pointer;padding:2px 6px;border-radius:4px}
.dsham_codeCopy:hover{background:var(--wb-hover);color:var(--wb-ink)}
.dsham_codeBlock pre{margin:0;padding:10px 12px;overflow-x:auto;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--wb-ink);background:transparent}
.dsham_rawPre{margin:0;white-space:pre-wrap;word-break:break-word;font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--wb-ink)}
.dsham_pv_foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 0 0;border-top:0.5px solid var(--wb-line);flex:none}

/* Date Picker Popover */
.dsham_dpWrap{position:relative;display:inline-flex}
.dsham_dpPop{position:absolute;top:calc(100% + 6px);right:0;z-index:80;width:276px;padding:10px;border-radius:12px;background:var(--wb-surface);border:0.5px solid var(--wb-line-strong);box-shadow:0 12px 32px rgba(15,23,42,.12);display:flex;flex-direction:column;gap:8px}
.dsham_dpPresets{display:flex;flex-wrap:wrap;gap:4px}
.dsham_dpNav{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:600;color:var(--wb-ink)}
.dsham_dpGrid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
.dsham_dpWd{font-size:11px;color:var(--wb-faint);padding:3px 0}
.dsham_dpDay{height:28px;border:0;border-radius:6px;background:transparent;font-size:12px;font-variant-numeric:tabular-nums;color:var(--wb-ink);cursor:pointer}
.dsham_dpDay:hover{background:var(--wb-hover)}
.dsham_dpDay.is-out{color:var(--wb-faint)}
.dsham_dpDay.is-in{background:var(--wb-accent-soft);color:var(--wb-accent);border-radius:0}
.dsham_dpDay.is-edge{background:var(--wb-ink);color:#ffffff;font-weight:600;border-radius:6px}
.dsham_dpFoot{display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:6px;border-top:0.5px solid var(--wb-line);font-size:11.5px;color:var(--wb-muted)}

/* Confirm / Maintenance Modal Dialog */
.dsham_dlgOverlay{position:fixed;inset:0;z-index:1300;background:rgba(15,23,42,.22);display:grid;place-items:center;padding:16px}
.dsham_dlg{width:min(440px,100%);max-height:82vh;display:flex;flex-direction:column;gap:12px;padding:18px 20px;border-radius:14px;background:var(--wb-surface);border:0.5px solid var(--wb-line-strong);box-shadow:0 20px 50px rgba(15,23,42,.16);color:var(--wb-ink)}
.dsham_dlgHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsham_dlgHead h3{margin:0;font-size:15px;font-weight:600;color:var(--wb-ink)}
.dsham_dlgDesc{margin:0;font-size:13px;line-height:1.55;color:var(--wb-muted)}
.dsham_dlgBody{overflow-y:auto;max-height:46vh;display:flex;flex-direction:column;gap:8px}
.dsham_dlgFoot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:4px}
.dsham_candList{display:flex;flex-direction:column;gap:2px;max-height:260px;overflow-y:auto;padding:4px 0}
.dsham_candItem{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:7px;cursor:pointer;font-size:13px}
.dsham_candItem:hover{background:var(--wb-hover)}
.dsham_candTitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_maintCard{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:10px;background:var(--wb-subtle)}
.dsham_maintCard h4{margin:0;font-size:13.5px;font-weight:600}
.dsham_maintCard p{margin:0;font-size:12.5px;line-height:1.55;color:var(--wb-muted)}
`;
