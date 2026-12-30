/**
 * 纯浅色主题 GPU 合成工作台样式表（跟随 DSH 宿主浅色视觉 Token，零深色分支冗余）。
 * 所有虚拟列表行通过 translate3d + contain:strict 升至独立 GPU 合成层，实现零回流平滑滚动。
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

export const ROW_FAVORITE_BASE_CSS = "[data-row-key^='session:']{position:relative}.dsham_starSlot{display:none;position:absolute;left:calc(8px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(8px + var(--dsh-workspace-indent,0px));top:50%;transform:translateY(-50%);align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:20px;z-index:1;pointer-events:none}.dsham_starSlot[data-favorited='true']{display:inline-flex;pointer-events:auto}[data-row-key^='session:'][data-dsham-favorited='true']:not([data-dsham-has-status='true'])>span:first-child:not(:has([data-state])){opacity:0}[data-row-key^='session:'][data-dsham-has-status='true']>span:first-child,[data-row-key^='session:']>span:first-child:has([data-state]){opacity:1}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_starSlot,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_starSlot{width:10px;height:10px;top:auto;bottom:3px;left:calc(15px + var(--dsh-workspace-indent,0px));inset-inline-start:calc(15px + var(--dsh-workspace-indent,0px));transform:none}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar{width:10px;height:10px}[data-row-key^='session:'][data-dsham-has-status='true'] .dsham_rowStar svg,[data-row-key^='session:']:has(>span:first-child [data-state]) .dsham_rowStar svg{width:10px;height:10px;filter:drop-shadow(0 0 1px rgba(0,0,0,.35))}.dsham_rowStar{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:16px;height:16px;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);cursor:pointer;flex:none;border-radius:4px}.dsham_starSlot[data-favorited='true'] .dsham_rowStar{color:#d99a1e}.dsham_rowStar svg{display:block;width:16px;height:16px;flex:none}";

export const ROW_FAVORITE_HOVER_CSS = "[data-row-key^='session:']:hover .dsham_starSlot{display:inline-flex;pointer-events:auto}[data-row-key^='session:']:hover>span:first-child:not(:has([data-state])){opacity:0}";

export const CORE_GLOBAL_CSS = [
	".dsham_sidebarCardRoot{position:fixed;inset:0;z-index:1200;pointer-events:none}.dsham_sidebarCardBackdrop{position:fixed;inset:0;pointer-events:auto;background:rgba(15,23,42,.12)}.dsham_sidebarCard{position:fixed;pointer-events:auto;box-sizing:border-box;width:min(300px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow-y:auto;padding:16px 18px 14px;border-radius:14px;background:var(--dsw-menu-surface-fill,#ffffff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);box-shadow:0 12px 32px rgba(15,23,42,.14);color:var(--dsw-alias-label-primary,#16181d);display:flex;flex-direction:column;gap:8px}.dsham_sidebarCardTitle{margin:0;font-size:14px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#16181d)}.dsham_sidebarCardDesc{margin:0;font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary,#5c6475)}.dsham_sidebarCardError{margin-top:2px;font-size:12px;line-height:16px;color:#dc2626;white-space:pre-line}.dsham_sidebarCardFooter{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:8px}.dsham_sidebarCardBtn{border:1px solid transparent;background:transparent;padding:5px 12px;border-radius:8px;font:inherit;font-size:13px;font-weight:500;line-height:18px;cursor:pointer;transition:background-color .14s ease}.dsham_sidebarCardBtnCancel{color:var(--dsw-alias-label-primary,#16181d);border-color:var(--dsw-alias-border-l2,#e5e7eb)}.dsham_sidebarCardBtnCancel:hover:not(:disabled){background:#f3f4f6}.dsham_sidebarCardBtnDanger{color:#dc2626;background:#fef2f2;border-color:#fecaca}.dsham_sidebarCardBtnDanger:hover:not(:disabled){background:#fee2e2}.dsham_sidebarCardBtn:disabled{opacity:.45;cursor:default}",
	".dsham_moveSessionWrap{position:relative}.dsham_moveSubmenu{position:fixed;z-index:1100;min-width:168px;max-width:280px;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;padding:4px;display:flex;flex-direction:column;gap:0;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;background:var(--dsw-menu-surface-fill,#ffffff);box-shadow:0 10px 28px rgba(15,23,42,.12);color:var(--dsw-alias-label-primary,#16181d);isolation:isolate;scrollbar-width:none}.dsham_moveSubmenu::before{content:'';position:absolute;top:0;bottom:0;left:-6px;width:8px}.dsham_moveSubmenu[data-dsham-side=\"left\"]::before{left:auto;right:-6px}.dsham_moveSubmenu::-webkit-scrollbar{display:none}.dsham_moveSubmenuEmpty{padding:8px 10px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280)}",
	".dsham_toastFallback{position:fixed;right:20px;bottom:20px;z-index:1400;padding:9px 14px;border-radius:10px;font-size:13px;font-weight:500;background:#ffffff;color:#16181d;border:1px solid #e2e8f0;box-shadow:0 10px 26px rgba(15,23,42,.12)}.dsham_toastFallback[data-tone='danger']{background:#fef2f2;color:#b91c1c;border-color:#fecaca}",
	"div:has([data-dsham-archive-icon])+div[role=\"separator\"],div:has([data-dsham-archive-icon])+div[class*=\"separator\"]{display:none!important}",
	"[data-dsham-favorites-hidden='true']{display:none!important}button[data-dsham-favorites-only='true'][data-active='true']::after{content:\"\\2713\";margin-left:auto;padding-left:12px;font-size:12px;line-height:1;color:var(--dsw-alias-state-business-primary,#2f6feb)}",
].join("");

export const WORKBENCH_CSS = `
/* DSH Personal Archive 1.0 · Pure Light GPU-Composited Split Workbench */
.dsham_wb{
	--wb-bg:var(--dsw-alias-bg-layer-1,#f8f9fb);
	--wb-surface:var(--dsw-alias-bg-layer-2,#ffffff);
	--wb-subtle:color-mix(in srgb,var(--wb-ink) 3%,var(--wb-surface));
	--wb-hover:var(--dsw-alias-interactive-bg-hover,#f1f4f9);
	--wb-ink:var(--dsw-alias-label-primary,#16181d);
	--wb-muted:var(--dsw-alias-label-secondary,#5c6475);
	--wb-faint:var(--dsw-alias-label-tertiary,#8b93a6);
	--wb-line:var(--dsw-alias-border-l2,#e4e7ee);
	--wb-line-strong:var(--dsw-alias-border-l3,#d4d9e3);
	--wb-accent:var(--dsw-alias-state-business-primary,#2f6feb);
	--wb-accent-soft:color-mix(in srgb,var(--wb-accent) 9%,var(--wb-surface));
	--wb-accent-border:color-mix(in srgb,var(--wb-accent) 32%,var(--wb-line));
	--wb-gold:#cf8a13;
	--wb-gold-soft:#fef9ec;
	--wb-danger:#dc2626;
	--wb-danger-soft:#fef2f2;
	--wb-mark:#fef08a;
	--wb-mark-active:#facc15;
	--wb-radius:10px;
	--wb-ease:cubic-bezier(.2,.78,.2,1);
	container:archive / inline-size;
	box-sizing:border-box;
	position:relative;
	display:flex;
	flex-direction:column;
	width:100%;
	min-width:0;
	height:100%;
	min-height:560px;
	color:var(--wb-ink);
	font-family:inherit;
	-webkit-font-smoothing:antialiased;
	isolation:isolate;
}
.dsham_wb *,.dsham_wb *::before,.dsham_wb *::after{box-sizing:border-box}
.dsham_wb button,.dsham_wb input,.dsham_wb select{font-family:inherit;color:inherit}
.dsham_wb :where(button,input,select,[tabindex]):focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px}
.dsham_svg{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}

/* Top header */
.dsham_wb_head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:0 0 14px;border-bottom:1px solid var(--wb-line)}
.dsham_wb_brand{display:flex;align-items:center;gap:10px;min-width:0}
.dsham_wb_emblem{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;background:var(--wb-accent-soft);color:var(--wb-accent);border:1px solid var(--wb-accent-border);flex:none}
.dsham_wb_titleWrap{min-width:0}
.dsham_wb_title{margin:0;font-size:17px;font-weight:650;line-height:22px;letter-spacing:-.25px;color:var(--wb-ink)}
.dsham_wb_sub{margin:1px 0 0;font-size:12px;line-height:16px;color:var(--wb-muted)}
.dsham_wb_headRight{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* Segmented tabs */
.dsham_wb_tabs{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;padding:2px;border-radius:9px;background:var(--wb-subtle);border:1px solid var(--wb-line);height:34px}
.dsham_wb_tabIndicator{position:absolute;top:2px;bottom:2px;left:2px;width:calc(50% - 2px);border-radius:7px;background:var(--wb-surface);box-shadow:0 1px 3px rgba(15,23,42,.08),0 0 0 1px rgba(15,23,42,.05);transform:translate3d(0,0,0);transition:transform 180ms var(--wb-ease);will-change:transform;pointer-events:none}
.dsham_wb_tabs[data-tab="unarchived"] .dsham_wb_tabIndicator{transform:translate3d(100%,0,0)}
.dsham_wb_tab{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;border:0;background:transparent;font-size:12.5px;font-weight:500;color:var(--wb-muted);cursor:pointer;white-space:nowrap;border-radius:7px;transition:color .14s ease}
.dsham_wb_tab[aria-selected="true"]{color:var(--wb-ink);font-weight:600}
.dsham_wb_badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;background:var(--wb-accent-soft);color:var(--wb-accent)}
.dsham_wb_tab[aria-selected="false"] .dsham_wb_badge{background:rgba(15,23,42,.06);color:var(--wb-muted)}

/* Buttons */
.dsham_btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--wb-line);background:var(--wb-surface);color:var(--wb-ink);font-size:12.5px;font-weight:500;line-height:1;cursor:pointer;white-space:nowrap;transition:background-color .13s ease,border-color .13s ease,color .13s ease}
.dsham_btn:hover:not(:disabled){background:var(--wb-hover);border-color:var(--wb-line-strong)}
.dsham_btn:disabled{opacity:.45;cursor:default}
.dsham_btn.is-sm{height:27px;padding:0 8px;font-size:12px;border-radius:7px}
.dsham_btn.is-icon{width:28px;height:28px;padding:0}
.dsham_btn.is-ghost{border-color:transparent;background:transparent;color:var(--wb-muted)}
.dsham_btn.is-ghost:hover:not(:disabled){background:var(--wb-hover);color:var(--wb-ink)}
.dsham_btn.is-primary{background:var(--wb-accent);border-color:var(--wb-accent);color:#ffffff}
.dsham_btn.is-primary:hover:not(:disabled){filter:brightness(.94)}
.dsham_btn.is-active{background:var(--wb-accent-soft);border-color:var(--wb-accent-border);color:var(--wb-accent)}
.dsham_btn.is-star-on{background:var(--wb-gold-soft);border-color:#f3d28e;color:var(--wb-gold)}
.dsham_btn.is-danger{color:var(--wb-danger);border-color:#fecaca;background:var(--wb-danger-soft)}
.dsham_btn.is-danger:hover:not(:disabled){background:#fee2e2;border-color:#fca5a5}
.dsham_dot{width:7px;height:7px;border-radius:50%;background:var(--wb-gold);display:inline-block;flex:none}

/* Main split grid */
.dsham_wb_body{position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;flex:1 1 auto;min-height:0;padding-top:12px}
@container archive (min-width: 840px){
	.dsham_wb_body{grid-template-columns:minmax(340px,46%) minmax(0,1fr)}
}

/* Left list column */
.dsham_wb_left{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--wb-surface);border:1px solid var(--wb-line);border-radius:12px;overflow:hidden}
.dsham_wb_controls{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-bottom:1px solid var(--wb-line);background:var(--wb-surface)}
.dsham_wb_searchRow{display:flex;align-items:center;gap:6px;min-width:0}
.dsham_wb_searchBox{position:relative;display:flex;align-items:center;flex:1;min-width:0;height:34px;border:1px solid var(--wb-line-strong);border-radius:9px;background:var(--wb-surface);padding:0 8px 0 10px;gap:7px;transition:border-color .14s ease,box-shadow .14s ease}
.dsham_wb_searchBox:focus-within{border-color:var(--wb-accent);box-shadow:0 0 0 3px var(--wb-accent-soft)}
.dsham_wb_searchBox .dsham_svg{color:var(--wb-faint)}
.dsham_wb_searchBox:focus-within .dsham_svg{color:var(--wb-accent)}
.dsham_wb_searchInput{flex:1;min-width:0;height:100%;border:0;background:transparent;font-size:13px;outline:none;color:var(--wb-ink)}
.dsham_wb_searchInput::placeholder{color:var(--wb-faint)}
.dsham_wb_kbd{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:5px;border:1px solid var(--wb-line);background:var(--wb-subtle);font:11px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--wb-muted);pointer-events:none}
.dsham_wb_searchBox:focus-within .dsham_wb_kbd{opacity:0}
.dsham_wb_clearBtn{display:inline-grid;place-items:center;width:20px;height:20px;border:0;border-radius:50%;background:transparent;color:var(--wb-muted);cursor:pointer;font-size:15px;line-height:1}
.dsham_wb_clearBtn:hover{background:var(--wb-hover);color:var(--wb-ink)}

/* Filter drawer & chips */
.dsham_wb_chips{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.dsham_chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:6px;border:1px solid var(--wb-accent-border);background:var(--wb-accent-soft);color:var(--wb-accent);font-size:11.5px;font-weight:500;cursor:pointer;max-width:220px}
.dsham_chip span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_chip:hover{filter:brightness(.96)}
.dsham_chip_clear{border:0;background:transparent;color:var(--wb-muted);font-size:11.5px;cursor:pointer;padding:2px 6px;border-radius:6px}
.dsham_chip_clear:hover{background:var(--wb-hover);color:var(--wb-ink)}

.dsham_wb_filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 10px;padding:10px;border-radius:9px;background:var(--wb-bg);border:1px solid var(--wb-line)}
.dsham_wb_filters[hidden]{display:none}
.dsham_field{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsham_field_label{font-size:11px;font-weight:600;color:var(--wb-muted)}
.dsham_select{width:100%;height:30px;padding:0 8px;border-radius:7px;border:1px solid var(--wb-line-strong);background:var(--wb-surface);font-size:12px;color:var(--wb-ink);cursor:pointer}
.dsham_seg{display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:2px;border-radius:7px;background:var(--wb-surface);border:1px solid var(--wb-line);height:30px}
.dsham_seg button{border:0;background:transparent;border-radius:5px;font-size:11.5px;font-weight:500;color:var(--wb-muted);cursor:pointer;padding:0 8px;white-space:nowrap}
.dsham_seg button.is-on{background:var(--wb-accent-soft);color:var(--wb-accent);font-weight:600}

/* Idle organizer bar (unarchived tab) */
.dsham_wb_idle{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;padding:7px 10px;border-radius:8px;background:var(--wb-bg);border:1px solid var(--wb-line)}
.dsham_wb_idle[hidden]{display:none}
.dsham_wb_idleLeft{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.dsham_pill{height:24px;padding:0 7px;border-radius:6px;border:1px solid var(--wb-line);background:var(--wb-surface);font-size:11.5px;font-weight:500;color:var(--wb-muted);cursor:pointer;font-variant-numeric:tabular-nums}
.dsham_pill.is-on{border-color:var(--wb-accent-border);background:var(--wb-accent-soft);color:var(--wb-accent);font-weight:600}
.dsham_daysInput{width:54px;height:24px;padding:0 6px;border-radius:6px;border:1px solid var(--wb-line-strong);background:var(--wb-surface);font-size:12px;font-variant-numeric:tabular-nums;text-align:center}

/* Search & batch feedback banners */
.dsham_banner{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 12px;font-size:12px;border-bottom:1px solid var(--wb-line);background:var(--wb-bg);color:var(--wb-muted);flex-wrap:wrap}
.dsham_banner[hidden]{display:none}
.dsham_banner.is-warn{background:#fffbeb;color:#92400e;border-bottom-color:#fde68a}
.dsham_banner.is-error{background:var(--wb-danger-soft);color:#b91c1c;border-bottom-color:#fecaca}
.dsham_banner.is-ok{background:#f0fdf4;color:#166534;border-bottom-color:#bbf7d0}
.dsham_progressTrack{width:100%;height:4px;border-radius:99px;background:rgba(15,23,42,.08);overflow:hidden;margin-top:4px}
.dsham_progressFill{height:100%;background:var(--wb-accent);transform-origin:left center;transition:transform 140ms linear;will-change:transform}

/* Selection bar */
.dsham_selBar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;border-bottom:1px solid var(--wb-line);background:var(--wb-surface);font-size:12px;min-height:38px;flex-wrap:wrap}
.dsham_selBar[data-selecting="true"]{background:var(--wb-accent-soft);border-bottom-color:var(--wb-accent-border)}
.dsham_selLeft{display:flex;align-items:center;gap:8px;min-width:0}
.dsham_selRight{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsham_checkLabel{display:inline-flex;align-items:center;gap:7px;cursor:pointer;color:var(--wb-muted);font-weight:500;user-select:none}
.dsham_selBar[data-selecting="true"] .dsham_checkLabel{color:var(--wb-accent);font-weight:600}
.dsham_chk{width:15px;height:15px;margin:0;accent-color:var(--wb-accent);cursor:pointer;flex:none}
.dsham_countMeta{font-size:11.5px;color:var(--wb-muted);font-variant-numeric:tabular-nums}

/* GPU-Composited Virtual List Viewport */
.dsham_vlist{position:relative;flex:1 1 auto;min-height:280px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;contain:strict;background:var(--wb-surface)}
.dsham_vlist_spacer{position:relative;width:100%;pointer-events:none}
.dsham_vlist_layer{position:absolute;inset:0 0 auto 0;width:100%;contain:layout style}
.dsham_vrow{position:absolute;top:0;left:0;right:0;contain:layout style paint;will-change:transform}

/* Virtual Group Header */
.dsham_vgroup{display:flex;align-items:center;justify-content:space-between;gap:8px;height:36px;padding:0 12px;background:var(--wb-bg);border-bottom:1px solid var(--wb-line);user-select:none}
.dsham_vgroup_toggle{display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1;border:0;background:transparent;padding:0;cursor:pointer;text-align:left;font-size:12px;font-weight:650;color:var(--wb-ink)}
.dsham_vgroup_chev{transition:transform 140ms var(--wb-ease);color:var(--wb-muted)}
.dsham_vgroup[data-open="true"] .dsham_vgroup_chev{transform:rotate(90deg)}
.dsham_vgroup_title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_vgroup_cnt{font-size:11px;font-weight:600;color:var(--wb-muted);font-variant-numeric:tabular-nums;padding:1px 6px;border-radius:99px;background:rgba(15,23,42,.05);flex:none}
.dsham_vgroup_acts{display:flex;align-items:center;gap:4px;flex:none}

/* Virtual Session Row */
.dsham_srow{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--wb-line);background:var(--wb-surface);cursor:pointer;transition:background-color .11s ease}
.dsham_srow:hover{background:var(--wb-hover)}
.dsham_srow[data-active="true"]{background:var(--wb-accent-soft);box-shadow:inset 3px 0 0 var(--wb-accent)}
.dsham_srow_body{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.dsham_srow_top{display:flex;align-items:center;gap:6px;min-width:0}
.dsham_srow_title{flex:1;min-width:0;font-size:13px;font-weight:550;line-height:18px;color:var(--wb-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_srow_time{font-size:11px;color:var(--wb-faint);font-variant-numeric:tabular-nums;flex:none;white-space:nowrap}
.dsham_srow_hit{font-size:10.5px;font-weight:600;color:var(--wb-accent);background:var(--wb-accent-soft);padding:1px 5px;border-radius:5px;flex:none;font-variant-numeric:tabular-nums}
.dsham_srow_snip{font-size:11.5px;line-height:16px;color:var(--wb-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_srow_acts{display:flex;align-items:center;gap:2px;flex:none;opacity:.72;transition:opacity .12s ease}
.dsham_srow:hover .dsham_srow_acts,.dsham_srow[data-active="true"] .dsham_srow_acts,.dsham_srow[data-fav="true"] .dsham_srow_acts{opacity:1}
.dsham_starBtn{display:inline-grid;place-items:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--wb-faint);cursor:pointer}
.dsham_starBtn:hover{background:var(--wb-hover);color:var(--wb-ink)}
.dsham_starBtn.is-fav{color:var(--wb-gold)}
.dsham_empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:48px 20px;text-align:center;color:var(--wb-muted);font-size:13px}
.dsham_emptyIcon{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--wb-accent-soft);color:var(--wb-accent)}

/* Right Live Preview Pane (Desktop split / Mobile slide-over drawer) */
.dsham_pv{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--wb-surface);border:1px solid var(--wb-line);border-radius:12px;overflow:hidden;contain:layout style}
@container archive (max-width: 839px){
	.dsham_pv{position:absolute;inset:12px 0 0 0;z-index:25;box-shadow:0 14px 36px rgba(15,23,42,.16);transform:translate3d(104%,0,0);opacity:0;pointer-events:none;transition:transform 200ms var(--wb-ease),opacity 160ms ease;will-change:transform}
	.dsham_pv[data-open="true"]{transform:translate3d(0,0,0);opacity:1;pointer-events:auto}
}
.dsham_pv_head{display:flex;flex-direction:column;gap:8px;padding:10px 14px;border-bottom:1px solid var(--wb-line);background:var(--wb-surface);flex:none}
.dsham_pv_titleRow{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.dsham_pv_title{margin:0;font-size:14px;font-weight:650;line-height:20px;color:var(--wb-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.dsham_pv_meta{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dsham_pv_pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsham_pv_tag{display:inline-flex;align-items:center;height:22px;padding:0 7px;border-radius:6px;font-size:11px;font-weight:600;background:var(--wb-bg);color:var(--wb-muted);border:1px solid var(--wb-line);font-variant-numeric:tabular-nums}
.dsham_pv_tag.is-accent{background:var(--wb-accent-soft);color:var(--wb-accent);border-color:var(--wb-accent-border)}
.dsham_pv_tools{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.dsham_pv_body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--wb-bg)}
.dsham_pv_idle{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:36px 24px;color:var(--wb-muted)}
.dsham_pv_idle h3{margin:0;font-size:14px;font-weight:600;color:var(--wb-ink)}
.dsham_pv_idle p{margin:0;max-width:340px;font-size:12.5px;line-height:19px}
.dsham_pv_hint{margin:0;font-size:11.5px;line-height:17px;color:var(--wb-muted);padding:7px 10px;border-radius:8px;background:var(--wb-surface);border:1px solid var(--wb-line)}
.dsham_pv_foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px;border-top:1px solid var(--wb-line);background:var(--wb-surface);flex:none}

/* Message turn card */
.dsham_turn{display:flex;flex-direction:column;gap:6px;padding:10px 12px;border-radius:10px;background:var(--wb-surface);border:1px solid var(--wb-line);content-visibility:auto;contain-intrinsic-size:auto 96px}
.dsham_turn[data-role="user"]{background:#f4f8ff;border-color:#dbe7fe}
.dsham_turn_head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsham_turn_role{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:650;color:var(--wb-ink)}
.dsham_turn_seq{font-size:11px;font-weight:500;color:var(--wb-faint);font-variant-numeric:tabular-nums}
.dsham_turn_text{font-size:13px;line-height:1.62;color:var(--wb-ink);overflow-wrap:anywhere;word-break:break-word}
.dsham_turn_raw{margin:0;white-space:pre-wrap;font-family:inherit}
.dsham_turn_trunc{font-size:11px;color:var(--wb-muted);font-style:italic}

/* Light Markdown formatting inside preview */
.dsham_md p{margin:0 0 8px}.dsham_md p:last-child{margin-bottom:0}
.dsham_md h1,.dsham_md h2,.dsham_md h3,.dsham_md h4{margin:10px 0 6px;font-weight:650;line-height:1.35;color:var(--wb-ink)}
.dsham_md h1{font-size:15px}.dsham_md h2{font-size:14px}.dsham_md h3,.dsham_md h4{font-size:13px}
.dsham_md ul,.dsham_md ol{margin:4px 0 8px;padding-left:20px}
.dsham_md li{margin:2px 0}
.dsham_md blockquote{margin:6px 0;padding:4px 10px;border-left:3px solid var(--wb-accent-border);background:var(--wb-bg);color:var(--wb-muted);border-radius:0 6px 6px 0}
.dsham_md code{padding:1px 5px;border-radius:4px;background:#eef2f7;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#1e293b}
.dsham_md a{color:var(--wb-accent);text-decoration:none}.dsham_md a:hover{text-decoration:underline}
.dsham_codeBlock{margin:6px 0;border:1px solid var(--wb-line);border-radius:8px;background:#f8fafc;overflow:hidden}
.dsham_codeHead{display:flex;align-items:center;justify-content:space-between;padding:4px 9px;border-bottom:1px solid var(--wb-line);background:#f1f5f9;font-size:11px;color:var(--wb-muted)}
.dsham_codePre{margin:0;padding:9px 10px;overflow-x:auto;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#0f172a}
.dsham_mark{background:var(--wb-mark);color:inherit;border-radius:3px;padding:0 2px}
.dsham_mark.is-active{background:var(--wb-mark-active);box-shadow:0 0 0 2px rgba(234,179,8,.45)}

/* Date popover */
.dsham_dateWrap{position:relative}
.dsham_datePop{position:absolute;top:calc(100% + 6px);right:0;z-index:40;width:272px;padding:10px;border-radius:11px;background:var(--wb-surface);border:1px solid var(--wb-line-strong);box-shadow:0 12px 28px rgba(15,23,42,.12);display:flex;flex-direction:column;gap:8px}
.dsham_datePop[hidden]{display:none}
.dsham_datePresets{display:flex;flex-wrap:wrap;gap:4px}
.dsham_calHead{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:600}
.dsham_calGrid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
.dsham_calDow{font-size:10.5px;color:var(--wb-faint);padding:2px 0}
.dsham_calDay{height:26px;border:0;border-radius:6px;background:transparent;font-size:11.5px;font-variant-numeric:tabular-nums;cursor:pointer;color:var(--wb-ink)}
.dsham_calDay:hover{background:var(--wb-hover)}
.dsham_calDay.is-out{color:var(--wb-faint)}
.dsham_calDay.is-in{background:var(--wb-accent-soft);color:var(--wb-accent)}
.dsham_calDay.is-edge{background:var(--wb-accent);color:#ffffff;font-weight:600}
.dsham_dateInputs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.dsham_dateInputs input{width:100%;height:26px;padding:0 6px;border:1px solid var(--wb-line-strong);border-radius:6px;font-size:11.5px;font-variant-numeric:tabular-nums}

/* Light Modal Dialog */
.dsham_dlgOverlay{position:fixed;inset:0;z-index:1300;display:grid;place-items:center;padding:16px;background:rgba(15,23,42,.28);backdrop-filter:blur(3px)}
.dsham_dlgOverlay[hidden]{display:none}
.dsham_dlg{width:min(500px,calc(100vw - 32px));max-height:min(82vh,640px);display:flex;flex-direction:column;gap:12px;padding:18px 20px;border-radius:14px;background:var(--wb-surface);border:1px solid var(--wb-line-strong);box-shadow:0 20px 48px rgba(15,23,42,.18);color:var(--wb-ink);overflow:hidden}
.dsham_dlgHead{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsham_dlgHead h3{margin:0;font-size:15px;font-weight:650;line-height:22px}
.dsham_dlgDesc{margin:0;font-size:12.5px;line-height:19px;color:var(--wb-muted)}
.dsham_dlgBody{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
.dsham_dlgFoot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:4px}
.dsham_candList{display:flex;flex-direction:column;gap:4px;max-height:280px;overflow-y:auto;padding:6px;border-radius:9px;background:var(--wb-bg);border:1px solid var(--wb-line)}
.dsham_candItem{display:flex;align-items:center;gap:8px;padding:5px 7px;border-radius:6px;font-size:12.5px;cursor:pointer}
.dsham_candItem:hover{background:var(--wb-surface)}
.dsham_candTitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsham_maintCard{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:10px;background:var(--wb-bg);border:1px solid var(--wb-line)}
.dsham_maintCard h4{margin:0;font-size:13.5px;font-weight:650}
.dsham_maintCard p{margin:0;font-size:12px;line-height:18px;color:var(--wb-muted)}
@media (prefers-reduced-motion: reduce){
	.dsham_wb_tabIndicator,.dsham_pv,.dsham_vgroup_chev,.dsham_progressFill{transition:none!important}
}
`;
