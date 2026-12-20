// Modified for DSH Personal Archive. See NOTICE.
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ClientContext, RegistryCalls, RemoteResult } from "./client-compat.js";
import type { ArchiveProps, BatchTarget, Translate } from "./client-types.js";
import type { FavoriteStarMode } from "./plugin-settings.js";
import { coreWorkspaceInvocations, errorMessage } from "./contracts.js";
import { copySessionText, discoveryInvocations } from "./archive-discovery.js";
import { cacheRebuildInvocations } from "./cache-rebuild-contract.js";
import { allowArchivedNavigation, ArchiveNavigationError, currentSessionId, toggleRangeSelection } from "./archive-experience.js";
import { ArchiveBundleConfigCard, ArchiveBundleConfigCardWrapper, setupSidebarEntry } from "./sidebar-entry.js";
import { resolveApiUrl } from "./api-base.js";
import { createSessionOrganizer, favoriteInvocations } from "./archive-organizer.js";
import { createArchivePanel } from "./archive-panel.js";
import { zh, en } from "./i18n.js";
import {
	ARCHIVE_NAV_ICON_CSS, CORE_GLOBAL_CSS, ensurePluginStyle, PANEL_CSS, removePluginStyle,
	ROW_FAVORITE_BASE_CSS, ROW_FAVORITE_HOVER_CSS, SETTINGS_NAV_ICON_MARKER,
} from "./client-styles.js";
import {
	activeArchiveFromMessage, activeSessionActivity, activeSessionRefusal, archivedDeleteFeedback,
	archivedSessionIdsInGroups, archiveSessionsViaOfficial, bindObservable, computeSubmenuPosition,
	createFavoriteRowStore, createUnarchiveSession, deriveArchivedBatchIds, deriveArchivedGroups,
	displayTitle, favoriteGroupPredicate, favoritesOnlyVisibility, findRowMenuButton, FOLLOW_GLOBAL_TEXTS,
	forkWithFeedback, formatBatchFailures, formatDeleteError, hasNativeContextMenuService, isRowMenuButton,
	isUnknownSessionError, isWorkspaceDeleteMenuItem, isWorkspaceTaskCandidate, mergeSubmenuMeasurement,
	movableWorkspaces, mutationTouches, ONLY_ARCHIVED_TEXTS, pruneArchivedSelection, resolveRowHasStatus,
	setupSidebarRowContextMenu, sortArchivedGroups, STAR_PATH, starSvg, toggleArchivedSelection,
	unarchivedSessionIds, unarchiveSessionsViaOfficial, workspaceMenuTriggerFrom,
} from "./client-helpers.js";
import type { FavoriteRowStore } from "./client-helpers.js";

type HostRequire = Parameters<Window["__ModuleLoader__"]["load"]>[0]["factory"] extends (require: infer Require) => unknown ? Require : never;

function createSignalStore<T>(initial: T) {
	let value = initial;
	const listeners = new Set<() => void>();
	return { get: () => value, set(next: T) { value = next; for (const fn of listeners) fn(); }, subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; } };
}

export function startArchiveClient(require: HostRequire) {
	const module: { exports: Record<string, unknown> } = { exports: {} };
	const exports = module.exports;
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

	const react = require("react");
	const h = react.createElement;
	const ui = require("@deepseek-ai/dsh-client-ui-primitives");
	const NS = "archive-manager-workspace";
	const FAVORITES_ONLY_STORAGE_KEY = "dsh-archive-manager:workspace-favorites-only";
	const FAVORITES_HIDDEN_ATTR = "data-dsham-favorites-hidden";
	const FAVORITES_ONLY_MARKER = "data-dsham-favorites-only";
	const ROW_STAR_CLASS = "dsham_rowStar";
	const ROW_STAR_SLOT_CLASS = "dsham_starSlot";

	ensurePluginStyle("dsh-archive-manager/Core.css", CORE_GLOBAL_CSS);
	ensurePluginStyle("dsh-archive-manager/Panel.css", PANEL_CSS);
	ensurePluginStyle("dsh-archive-manager/RowFavorite.css", ROW_FAVORITE_BASE_CSS);

	const { ArchiveSelectionToolbar, ArchivedSessionsSection } = createArchivePanel(react, ui);
	const hasMoveMenuPrimitives = () => Boolean((ui as { MenuSurface?: unknown; MenuItemButton?: unknown })?.MenuSurface && (ui as { MenuItemButton?: unknown })?.MenuItemButton);

	const StarIcon = (filled: boolean, size = 16, gold = false) => h("svg", {
		viewBox: "0 0 16 16", width: size, height: size, fill: filled ? (gold ? "#e8b931" : "currentColor") : "none",
		stroke: filled && gold ? "#e8b931" : "currentColor", strokeWidth: 1.4, strokeLinejoin: "round", "aria-hidden": true, style: { display: "block" },
	}, h("path", { d: STAR_PATH }));

	const ArchiveBoxIcon = ({ size = 16, mark = false }: { size?: number; mark?: boolean }) => h("svg", {
		...(mark ? { "data-dsham-archive-icon": "true" } : {}), viewBox: "0 0 16 16", width: size, height: size,
		fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round",
	},
		h("path", { d: "M13.5 2.5H2.5C1.94772 2.5 1.5 2.94772 1.5 3.5V4.5C1.5 5.05228 1.94772 5.5 2.5 5.5H13.5C14.0523 5.5 14.5 5.05228 14.5 4.5V3.5C14.5 2.94772 14.0523 2.5 13.5 2.5Z" }),
		h("path", { d: "M2.5 5.5V13.5C2.5 13.7652 2.60536 14.0196 2.79289 14.2071C2.98043 14.3946 3.23478 14.5 3.5 14.5H12.5C12.7652 14.5 13.0196 14.3946 13.2071 14.2071C13.3946 14.0196 13.5 13.7652 13.5 13.5V5.5" }),
		h("path", { d: "M6.5 9.5H9.5" }),
	);

	const FolderArrowIcon = (size = 14) => h("svg", {
		viewBox: "0 0 16 16", width: size, height: size, fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
	}, h("path", { d: "M2 3.5C2 2.67157 2.67157 2 3.5 2H6.5L8 4H12.5C13.3284 4 14 4.67157 14 5.5V12.5C14 13.3284 13.3284 14 12.5 14H3.5C2.67157 14 2 13.3284 2 12.5V3.5Z" }), h("path", { d: "M8 7.5L10.5 10L8 12.5" }), h("path", { d: "M5.5 10H10.5" }));

	const ARCHIVE_MANAGER_REMOTE = {
		package: "@local/dsh-archive-personal",
		descriptors: [...favoriteInvocations(), ...discoveryInvocations(), ...cacheRebuildInvocations(), ...coreWorkspaceInvocations()],
	};

	/** 侧栏星标与「只看收藏」：带 mutating 防护锁消除 MutationObserver 自激反馈环。 */
	function setupWorkspaceFavoritesOnly(ctx: ClientContext, favoriteRow: FavoriteRowStore, translate: () => Translate, getStarMode?: () => FavoriteStarMode | boolean) {
		const noop = { dispose: () => {}, setFavoriteStarEnabled: (_: boolean) => {}, isFavoriteStarEnabled: () => true, setFavoriteStarMode: (_: FavoriteStarMode) => {}, getFavoriteStarMode: () => "all" as FavoriteStarMode };
		if (typeof document === "undefined" || typeof document.addEventListener !== "function" || typeof MutationObserver === "undefined") return noop;

		let enabled = (() => { try { return window.localStorage.getItem(FAVORITES_ONLY_STORAGE_KEY) === "1"; } catch { return false; } })();
		const resolveMode = (v: unknown): FavoriteStarMode => (v === "all" || v === "favorites" || v === "none") ? v : (v === false ? "none" : "all");
		let starMode: FavoriteStarMode = typeof getStarMode === "function" ? resolveMode(getStarMode()) : "all";
		let disposed = false; let passQueued = false; let mutating = false;
		let expansionClicks = 0; let lastExpansion: { key: string; rows: number } | null = null;
		const stalledGroups = new Set<string>();
		let passTimer: ReturnType<typeof setTimeout> | null = null; let passRaf: number | null = null;
		let retryTimer: ReturnType<typeof setTimeout> | null = null; let retriesLeft = 20;

		const updateStarStyle = () => {
			if (starMode === "all") ensurePluginStyle("dsh-archive-manager/RowFavorite.css", ROW_FAVORITE_BASE_CSS + ROW_FAVORITE_HOVER_CSS);
			else if (starMode === "favorites") ensurePluginStyle("dsh-archive-manager/RowFavorite.css", ROW_FAVORITE_BASE_CSS);
			else removePluginStyle("dsh-archive-manager/RowFavorite.css");
		};
		updateStarStyle();

		const findChild = (row: HTMLElement, pred: (el: HTMLElement) => boolean) => (Array.from(row.children ?? []) as HTMLElement[]).find(pred) ?? null;
		const clearRowStar = (row: HTMLElement, holder: HTMLElement | null) => { holder?.remove(); row.removeAttribute("data-dsham-favorited"); row.removeAttribute("data-dsham-has-status"); };

		const ensureRowStars = (rows: readonly HTMLElement[]) => {
			const snap = favoriteRow.getSnapshot();
			for (const row of rows) {
				const key = row.getAttribute("data-row-key") ?? "";
				if (!key.startsWith("session:")) continue;
				const holder = findChild(row, (c) => c.classList.contains(ROW_STAR_SLOT_CLASS));
				if (starMode === "none" || !snap.ready) { clearRowStar(row, holder); continue; }
				const cell = findChild(row, (c) => c.tagName === "SPAN" && (c.classList.contains("slot") || Array.from(c.classList).some((n) => n.endsWith("_slot"))));
				const sid = key.slice(8);
				const fav = snap.ids.has(sid);
				if (!cell || (starMode === "favorites" && !fav)) { clearRowStar(row, holder); continue; }

				let slot = holder;
				if (slot && (slot.parentElement !== row || slot.nextElementSibling !== null)) row.appendChild(slot);
				if (!slot) { slot = document.createElement("span"); slot.className = ROW_STAR_SLOT_CLASS; row.appendChild(slot); }
				slot.dataset.sessionId = sid;
				if (resolveRowHasStatus(cell)) row.setAttribute("data-dsham-has-status", "true"); else row.removeAttribute("data-dsham-has-status");

				let star = slot.querySelector<HTMLButtonElement>("." + ROW_STAR_CLASS);
				if (!star) {
					star = document.createElement("button"); star.type = "button"; star.className = ROW_STAR_CLASS;
					const slotRef = slot;
					star.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); void favoriteRow.toggle(slotRef.dataset.sessionId ?? ""); });
					slot.appendChild(star);
				}
				if (fav) row.setAttribute("data-dsham-favorited", "true"); else row.removeAttribute("data-dsham-favorited");
				if (slot.dataset.favorited === String(fav)) continue;
				const label = translate()(fav ? "organizer.unfavorite" : "organizer.favorite");
				slot.dataset.favorited = String(fav); star.setAttribute("aria-pressed", String(fav)); star.setAttribute("aria-label", label); star.title = label; star.innerHTML = starSvg(fav);
			}
		};

		const applyVisibility = (rows: readonly HTMLElement[]) => {
			const snap = favoriteRow.getSnapshot();
			if (!enabled || !snap.ready) {
				for (const r of rows) if (r.hasAttribute(FAVORITES_HIDDEN_ATTR)) r.removeAttribute(FAVORITES_HIDDEN_ATTR);
				expansionClicks = 0; lastExpansion = null; stalledGroups.clear(); return;
			}
			const keys = rows.map((r) => r.getAttribute("data-row-key") ?? "");
			const groupHasFav = favoriteGroupPredicate(snap.ids, ctx.workspaces.list?.getSnapshot?.()?.items ?? []);
			const visible = favoritesOnlyVisibility(keys, { favorites: snap.ids, sessions: ctx.sessions.list?.getSnapshot?.()?.byId, groupHasFavorite: groupHasFav });
			if (lastExpansion !== null) { if (rows.length <= lastExpansion.rows) stalledGroups.add(lastExpansion.key); lastExpansion = null; }
			let expanding = false;
			if (expansionClicks < 200) {
				for (let i = 0; i < rows.length; i++) {
					const k = keys[i];
					if (!k.startsWith("overflow:") || rows[i].getAttribute("aria-expanded") !== "false") continue;
					const gk = k.slice(9);
					if (stalledGroups.has(gk) || !groupHasFav(gk)) continue;
					try { (rows[i] as HTMLButtonElement).click(); expansionClicks++; lastExpansion = { key: gk, rows: rows.length }; expanding = true; }
					catch (r) { console.warn("archive-manager: favorites-only expand failed", r); }
					break;
				}
			}
			for (let i = 0; i < rows.length; i++) {
				if (visible[i]) { if (rows[i].hasAttribute(FAVORITES_HIDDEN_ATTR)) rows[i].removeAttribute(FAVORITES_HIDDEN_ATTR); }
				else rows[i].setAttribute(FAVORITES_HIDDEN_ATTR, "true");
			}
			if (expanding) schedulePass();
		};

		const isContextOrSubmenu = (m: HTMLElement) =>
			Boolean(m.matches?.("[data-context-menu], [data-contextual]") || m.hasAttribute("data-context-menu") || m.hasAttribute("data-contextual") || m.hasAttribute("data-submenu-layout") || m.closest?.("[data-context-menu], [data-contextual]") || m.style?.getPropertyValue?.("--dsh-submenu-parent") || /(?:^|\s|_)submenu(?:$|\s|_)/i.test(m.className) || m.parentElement?.closest?.('[role="menu"]') || m.querySelector?.("button[data-menu-back]") || Array.from(m.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).some((b) => FOLLOW_GLOBAL_TEXTS.some((t) => (b.textContent ?? "").includes(t))));

		const injectMenuRows = () => {
			if (disposed) return;
			for (const b of document.querySelectorAll<HTMLButtonElement>(`button[${FAVORITES_ONLY_MARKER}]`)) { b.dataset.active = String(enabled); b.setAttribute("aria-checked", String(enabled)); }
			for (const menu of document.querySelectorAll<HTMLElement>('[role="menu"]')) {
				if (isContextOrSubmenu(menu) || menu.querySelector(`[${FAVORITES_ONLY_MARKER}]`) !== null) continue;
				const anchor = Array.from(menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).find((i) => i.closest?.('[role="menu"]') === menu && ONLY_ARCHIVED_TEXTS.some((t) => (i.textContent ?? "").includes(t)));
				const wrap = anchor?.parentElement;
				if (!anchor || !wrap || wrap === menu || wrap.getAttribute("role") === "menu" || wrap.getAttribute("role") === "menubar" || !wrap.parentElement || (menu.contains && !menu.contains(wrap.parentElement))) continue;
				const clone = wrap.cloneNode(true) as HTMLDivElement;
				const btn = clone.querySelector<HTMLButtonElement>('button[role="menuitem"]');
				if (!btn) continue;
				const spans = Array.from(btn.querySelectorAll<HTMLElement>("span"));
				if (spans[0]) spans[0].innerHTML = starSvg(false);
				if (spans.at(-1)) spans.at(-1)!.textContent = translate()("organizer.favoritesOnly");
				for (const svg of Array.from(btn.querySelectorAll("svg"))) if (!svg.closest("span")) svg.remove();
				btn.setAttribute(FAVORITES_ONLY_MARKER, "true"); btn.setAttribute("role", "menuitemcheckbox");
				btn.dataset.active = String(enabled); btn.setAttribute("aria-checked", String(enabled)); btn.setAttribute("aria-label", translate()("organizer.favoritesOnly"));
				btn.onclick = (ev: MouseEvent) => {
					ev.preventDefault(); ev.stopPropagation();
					enabled = !enabled; retriesLeft = 20; expansionClicks = 0; lastExpansion = null; stalledGroups.clear();
					try { window.localStorage.setItem(FAVORITES_ONLY_STORAGE_KEY, enabled ? "1" : "0"); } catch {}
					schedulePass();
					document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
				};
				wrap.parentElement.insertBefore(clone, wrap.nextSibling);
			}
		};

		const observer = new MutationObserver((records) => { if (!mutating && mutationTouches(records, '[data-row-key], [role="menu"]')) schedulePass(); });
		const schedulePass = () => {
			if (passQueued || disposed) return;
			passQueued = true;
			const run = () => {
				passQueued = false; passTimer = null; passRaf = null;
				if (disposed || typeof document === "undefined") return;
				mutating = true;
				try {
					const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-row-key]"));
					injectMenuRows(); ensureRowStars(rows); applyVisibility(rows);
					if (!favoriteRow.getSnapshot().ready && retryTimer === null && retriesLeft > 0) {
						retriesLeft--; retryTimer = setTimeout(() => { retryTimer = null; void favoriteRow.ensure(); schedulePass(); }, 600);
					}
				} finally { observer.takeRecords?.(); mutating = false; }
			};
			if (typeof requestAnimationFrame === "function") passRaf = requestAnimationFrame(run); else passTimer = setTimeout(run, 16);
		};

		const onStarToggle = (ev: Event) => {
			const d = (ev as CustomEvent<{ mode?: FavoriteStarMode; enabled?: boolean }>)?.detail;
			if (d?.mode === "all" || d?.mode === "favorites" || d?.mode === "none") starMode = d.mode;
			else if (typeof d?.enabled === "boolean") starMode = d.enabled ? "all" : "none";
			else if (typeof getStarMode === "function") starMode = resolveMode(getStarMode());
			updateStarStyle(); schedulePass();
		};
		if (typeof window !== "undefined") window.addEventListener?.("dsham-favorite-star-toggle", onStarToggle);
		observer.observe(document.body, { childList: true, subtree: true });
		favoriteRow.ensure().catch(() => {});
		const unsubs = [favoriteRow.subscribe(schedulePass), ctx.sessions.list?.subscribe?.(schedulePass), ctx.workspaces.list?.subscribe?.(schedulePass)].filter((fn): fn is () => void => typeof fn === "function");
		schedulePass();

		return {
			dispose() {
				disposed = true;
				if (typeof window !== "undefined") window.removeEventListener?.("dsham-favorite-star-toggle", onStarToggle);
				observer.disconnect();
				for (const fn of unsubs) fn();
				for (const attr of [FAVORITES_HIDDEN_ATTR, "data-dsham-favorited", "data-dsham-has-status"]) {
					for (const el of document.querySelectorAll<HTMLElement>(`[${attr}]`)) el.removeAttribute(attr);
				}
				for (const b of document.querySelectorAll<HTMLElement>(`[${FAVORITES_ONLY_MARKER}]`)) b.parentElement?.remove();
				for (const s of document.querySelectorAll<HTMLElement>(`.${ROW_STAR_SLOT_CLASS}`)) s.remove();
				if (passTimer !== null) clearTimeout(passTimer);
				if (passRaf !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(passRaf);
				if (retryTimer !== null) clearTimeout(retryTimer);
			},
			setFavoriteStarEnabled(next: boolean) { starMode = next ? "all" : "none"; updateStarStyle(); schedulePass(); },
			isFavoriteStarEnabled: () => starMode !== "none",
			setFavoriteStarMode(next: FavoriteStarMode) { starMode = next; updateStarStyle(); schedulePass(); },
			getFavoriteStarMode: () => starMode,
		};
	}

	function applySettingsNavIcon(button: HTMLElement, label: string): boolean {
		const isOwn = String(label ?? "").trim().length > 0 && String(button.textContent ?? "").trim() === String(label ?? "").trim();
		if (isOwn) {
			const hasSlotIcon = Array.from(button.children).some((c) => c.tagName === "SPAN" && (c.className.includes("navIcon") || c.getAttribute("aria-hidden") === "true")) || Boolean(button.querySelector?.('[class*="navIcon"]'));
			if (hasSlotIcon) { if (button.hasAttribute(SETTINGS_NAV_ICON_MARKER)) { button.removeAttribute(SETTINGS_NAV_ICON_MARKER); return true; } return false; }
			if (button.getAttribute(SETTINGS_NAV_ICON_MARKER) === "") return false;
			button.setAttribute(SETTINGS_NAV_ICON_MARKER, ""); return true;
		}
		if (button.hasAttribute(SETTINGS_NAV_ICON_MARKER)) { button.removeAttribute(SETTINGS_NAV_ICON_MARKER); return true; }
		return false;
	}

	const restoreSettingsNavIcon = (b: HTMLElement) => b.hasAttribute(SETTINGS_NAV_ICON_MARKER) ? (b.removeAttribute(SETTINGS_NAV_ICON_MARKER), true) : false;

	function installSettingsNavIcon(ctx: ClientContext) {
		if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
		ctx.effect(() => {
			const styleId = "dsham-nav-icon-style";
			let style = document.getElementById(styleId) as HTMLStyleElement | null;
			if (!style) { style = document.createElement("style"); style.id = styleId; style.textContent = ARCHIVE_NAV_ICON_CSS; (document.head ?? document.documentElement).append(style); }
			else if (style.textContent !== ARCHIVE_NAV_ICON_CSS) style.textContent = ARCHIVE_NAV_ICON_CSS;
			let disposed = false; let scheduled = false;
			const sync = () => {
				scheduled = false; if (disposed) return;
				const rows = document.querySelectorAll<HTMLElement>('[role="dialog"] nav button');
				if (!rows.length) return;
				const label = ctx.locale.bind(NS)("archives.title");
				for (const r of rows) applySettingsNavIcon(r, label);
			};
			const schedule = () => { if (!scheduled && !disposed) { scheduled = true; if (typeof requestAnimationFrame === "function") requestAnimationFrame(sync); else setTimeout(sync, 16); } };
			sync();
			const observer = new MutationObserver((records) => { if (mutationTouches(records, '[role="dialog"] nav')) schedule(); });
			observer.observe(document.body, { childList: true, subtree: true });
			return () => { disposed = true; observer.disconnect(); for (const r of document.querySelectorAll<HTMLElement>(`[${SETTINGS_NAV_ICON_MARKER}]`)) restoreSettingsNavIcon(r); style?.remove(); };
		}, "archive-manager: settings nav icon");
	}

	function MoveSubmenu({ surfaceRef, submenuId, pos, workspaces, moving, t, onSelect, onEnter, onLeave }: {
		surfaceRef: { current: HTMLDivElement | null }; submenuId: string;
		pos: { top: number; left: number; maxHeight: number; side: "right" | "left" };
		workspaces: readonly { workspaceId: string; title?: string | null; path?: string | null }[];
		moving: boolean; t: Translate; onSelect(workspaceId: string, title: string): void; onEnter(): void; onLeave(): void;
	}) {
		if (!hasMoveMenuPrimitives()) return null;
		const rows = workspaces.length === 0 ? h("div", { className: "dsham_moveSubmenuEmpty" }, t("moveSession.noOtherWorkspaces"))
			: workspaces.map((ws) => {
				const title = ws.title || ws.path || ws.workspaceId;
				return h(ui.MenuItemButton, {
					key: ws.workspaceId, icon: h(ui.IconFolderCloseMedium, { size: 14 }), disabled: moving, onSelect: () => onSelect(ws.workspaceId, title),
					children: h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 } }, title),
				});
			});
		return h(ui.MenuSurface, {
			ref: surfaceRef, id: submenuId, className: "dsham_moveSubmenu", role: "menu", "aria-label": t("menu.moveSession"),
			"data-dsham-move-submenu": "true", "data-dsham-side": pos.side,
			onPointerDown: (e: { stopPropagation(): void }) => e.stopPropagation(), onMouseDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
			onMouseEnter: onEnter, onMouseLeave: onLeave, style: { top: pos.top, left: pos.left, maxHeight: pos.maxHeight },
		} as Parameters<typeof ui.MenuSurface>[0], rows);
	}

	type SidebarConfirmRequest =
		| { kind: "delete-session"; sessionId: string; title: string }
		| { kind: "archive-workspace"; workspaceId: string; title: string; count: number };

	function focusSidebarRow(rowKey: string) {
		try {
			const row = document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(rowKey)}"]`);
			if (!row) return false;
			if (!row.hasAttribute("tabindex")) { row.setAttribute("tabindex", "-1"); row.addEventListener("blur", () => row.removeAttribute("tabindex"), { once: true }); }
			if (typeof ui.focusWithoutRing === "function") ui.focusWithoutRing(row); else row.focus();
			return true;
		} catch { return false; }
	}

	function applyWorkspaceBrowser(ctx: ClientContext) {
		ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-archive-manager: dictionaries");
		const archiveViewState = {};
		let archiveNavigation: ReturnType<typeof allowArchivedNavigation> | undefined;
		ctx.effect(() => {
			archiveNavigation = allowArchivedNavigation(ctx.get("uiWorkspace"), ctx.sessions, ctx.workspaces, {
				onOpened: () => ctx.get("layout")?.selectPanel(null), beginNavigation: () => ctx.get("layout")?.beginNavigation?.(),
			});
			return () => archiveNavigation?.dispose();
		}, "archive-manager: explicit archived navigation");

		const openConversation = (id: string) => { if (!archiveNavigation) throw new ArchiveNavigationError("navigationUnavailable"); return archiveNavigation.open(id); };
		const focusSessionWorkspace = async () => { ctx.get("layout")?.beginNavigation?.(); };

		const refreshCacheLists = async () => {
			if (typeof ctx.sessions.refresh !== "function") throw new Error("Official session list refresh is unavailable");
			const outcome = await ctx.sessions.refresh();
			const s = ctx.sessions as unknown as { manager?: { listState?: string; listError?: unknown }; listState?: string; listError?: unknown; list?: { getSnapshot?: () => { state?: string; error?: unknown } } };
			if (s.manager?.listState === "error" && s.manager.listError) throw new Error(errorMessage(s.manager.listError));
			if (s.listState === "error" && s.listError) throw new Error(errorMessage(s.listError));
			const snap = s.list?.getSnapshot?.();
			if (snap?.state === "error" && snap.error) throw new Error(errorMessage(snap.error));
			if (outcome && typeof outcome === "object" && "ok" in outcome && (outcome as { ok: boolean }).ok === false) {
				throw new Error(errorMessage((outcome as { error?: unknown }).error ?? "Session list refresh failed"));
			}
		};
		const refreshSessionList = async () => {
			if (typeof ctx.sessions.refresh !== "function") return null;
			try { await refreshCacheLists(); return null; }
			catch (err) { console.warn("archive-manager: restored archived sessions but session list refresh failed:", err); return errorMessage(err); }
		};

		const registryCall = async <K extends keyof RegistryCalls>(method: K, ...args: Parameters<RegistryCalls[K]>): Promise<Awaited<ReturnType<RegistryCalls[K]>>> => {
			const registry = ctx.get("remote.workspaceRegistry");
			if (!registry || typeof registry[method] !== "function") throw new Error(ctx.locale.bind(NS)("service.unavailable"));
			const call = registry[method] as (...input: Parameters<RegistryCalls[K]>) => Promise<RemoteResult<Awaited<ReturnType<RegistryCalls[K]>>>>;
			const result = await call.apply(registry, args);
			if (!result.ok) throw new Error(result.error?.message || "request failed");
			return result.value;
		};

		const unarchiveOne = createUnarchiveSession(ctx.workspaces);
		const favoriteSessions = () => registryCall("favoriteSessions");
		const setSessionFavorite: RegistryCalls["setSessionFavorite"] = (input) => registryCall("setSessionFavorite", input);
		const favoriteRowStore = createFavoriteRowStore();
		favoriteRowStore.bind({ favoriteSessions, setSessionFavorite });

		let sidebarController: ReturnType<typeof setupSidebarEntry> | undefined;
		const favoritesOnly = setupWorkspaceFavoritesOnly(ctx, favoriteRowStore, () => ctx.locale.bind(NS), () => sidebarController?.getSidebarFavoriteStarMode?.() ?? true);
		ctx.effect(() => () => favoritesOnly.dispose(), "archive-manager: favorites only filter");

		const deleteSession = async (id: string) => { await registryCall("deleteSession", id); await refreshSessionList(); };
		const moveSession = async (sessionId: string, targetWorkspaceId: string) => { const v = await registryCall("moveSessionToWorkspace", { sessionId, targetWorkspaceId }); await refreshSessionList(); return v; };
		const deleteArchivedSessions = async (target: BatchTarget) => ({ ...(await registryCall("deleteArchivedSessions", target)), refreshError: await refreshSessionList() });
		const archivedSessionMetadata = () => registryCall("archivedSessionMetadata");
		const unarchiveSession = async (id: string) => { await unarchiveOne(id); await refreshSessionList(); };
		const archiveSessions = (ids: string[]) => archiveSessionsViaOfficial(ctx.workspaces, ids, refreshSessionList);
		const unarchiveSessions = (target: BatchTarget) => {
			const snap = ctx.workspaces.list?.getSnapshot?.() ?? { archivedSessionIds: [], items: [] };
			return unarchiveSessionsViaOfficial(ctx.workspaces, deriveArchivedBatchIds(snap.archivedSessionIds, snap.items, target), refreshSessionList, unarchiveOne);
		};
		const organizeBatch = createSessionOrganizer({
			workspaces: ctx.workspaces.list, sessions: ctx.sessions.list,
			archive: (id) => ctx.workspaces.archiveSession(id), restore: async (id) => { await unarchiveOne(id); return undefined; },
			deleteOne: (id) => registryCall("deleteSession", id), getFavorites: favoriteSessions, refresh: () => ctx.sessions.refresh?.(), currentSessionId,
		});

		const confirmStore = createSignalStore<SidebarConfirmRequest | null>(null);
		const toastStore = createSignalStore<{ text: string; tone?: "success" | "danger"; seq: number } | null>(null);
		const showToast = (text: string, tone: "success" | "danger" = "success") => toastStore.set({ text, tone, seq: Date.now() });

		function GlobalToastOverlay() {
			const toast = react.useSyncExternalStore(toastStore.subscribe, toastStore.get, toastStore.get);
			if (!toast) return null;
			const Toast = (ui as Record<string, unknown>).Toast as React.ComponentType<{ text: ReactNode; tone?: "success" | "danger"; holdMs?: number; onDone?: () => void }> | undefined;
			return typeof Toast === "function"
				? h(Toast, { key: toast.seq, text: toast.text, tone: toast.tone, holdMs: 3000, onDone: () => { if (toastStore.get()?.seq === toast.seq) toastStore.set(null); } })
				: h("div", { key: toast.seq, className: "dsham_toastFallback", "data-tone": toast.tone, role: toast.tone === "danger" ? "alert" : "status" }, toast.text);
		}

		function SidebarConfirmPopover({ t }: { t: Translate }) {
			const request = react.useSyncExternalStore(confirmStore.subscribe, confirmStore.get, confirmStore.get);
			const [submitting, setSubmitting] = react.useState(false);
			const [errMsg, setErrMsg] = react.useState<string | null>(null);
			const cardRef = react.useRef<HTMLDivElement>(null);
			const [pos, setPos] = react.useState({ top: 120, left: 260 });
			const rowKey = request ? (request.kind === "delete-session" ? `session:${request.sessionId}` : `workspace:${request.workspaceId}`) : null;
			const close = () => { if (submitting) return; const k = rowKey; confirmStore.set(null); setErrMsg(null); if (k) setTimeout(() => focusSidebarRow(k), 0); };

			react.useLayoutEffect(() => {
				if (!request || !rowKey || typeof window === "undefined") return;
				const place = () => {
					const row = document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(rowKey)}"]`);
					const cardH = cardRef.current?.offsetHeight || 160;
					let left = 260; let top = Math.max(16, Math.round((window.innerHeight - cardH) / 2));
					if (row) {
						const r = row.getBoundingClientRect();
						left = r.right + 10 > window.innerWidth - 306 ? Math.max(16, r.left - 300) : r.right + 10;
						top = Math.min(Math.max(16, r.top - 8), Math.max(16, window.innerHeight - cardH - 16));
					}
					setPos({ top, left });
				};
				place(); window.addEventListener("resize", place); return () => window.removeEventListener("resize", place);
			}, [request, rowKey]);

			react.useEffect(() => {
				if (!request) return;
				setErrMsg(null); cardRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
				const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
				window.addEventListener("keydown", onKey, true); return () => window.removeEventListener("keydown", onKey, true);
			}, [request]);

			if (!request) return null;
			const isDel = request.kind === "delete-session";
			const onConfirm = async () => {
				if (submitting) return;
				setSubmitting(true); setErrMsg(null);
				try {
					if (isDel) await deleteSession(request.sessionId);
					else {
						const snap = ctx.workspaces.list?.getSnapshot?.();
						const ws = snap?.items.find((w) => w.workspaceId === request.workspaceId);
						const archived = new Set(snap?.archivedSessionIds ?? []);
						const ids = ws ? ws.sessionIds.filter((id) => isWorkspaceTaskCandidate(id, ctx.sessions.list?.getSnapshot?.()?.byId ?? {}, archived)) : [];
						if (ids.length) { const res = await archiveSessions(ids); if (res.failures?.length) throw new Error(formatBatchFailures(res.failures, t)); }
					}
					confirmStore.set(null);
				} catch (r) { setErrMsg(isDel ? formatDeleteError(r, t) : errorMessage(r)); }
				finally { setSubmitting(false); }
			};

			return createPortal(
				h("div", { className: "dsham_sidebarCardRoot" },
					h("div", { className: "dsham_sidebarCardBackdrop", onClick: close }),
					h("div", { ref: cardRef, className: "dsham_sidebarCard", role: "alertdialog", "aria-modal": true, style: { top: pos.top, left: pos.left } },
						h("h3", { className: "dsham_sidebarCardTitle" }, isDel ? t("deleteSession.confirmTitle") : t("archiveWorkspace.title", { n: request.count })),
						h("p", { className: "dsham_sidebarCardDesc" }, isDel ? t("deleteSession.desc", { name: request.title }) : t("archiveWorkspace.desc", { name: request.title })),
						errMsg ? h("div", { className: "dsham_sidebarCardError", role: "alert" }, errMsg) : null,
						h("div", { className: "dsham_sidebarCardFooter" },
							h("button", { type: "button", className: "dsham_sidebarCardBtn dsham_sidebarCardBtnCancel", disabled: submitting, onClick: close }, t("cancel")),
							h("button", { type: "button", className: "dsham_sidebarCardBtn dsham_sidebarCardBtnDanger", disabled: submitting, onClick: () => void onConfirm() }, submitting ? t(isDel ? "deleteSession.pending" : "archiveWorkspace.pending") : t(isDel ? "deleteSession.title" : "archiveWorkspace.confirm")),
						),
					),
				), document.body,
			);
		}

		function MoveSessionMenuItem({ sessionId, useMenuOpenState, t }: { sessionId: string; useMenuOpenState: () => readonly [boolean, (open: boolean) => void]; t: Translate }) {
			const [, setMenuOpen] = useMenuOpenState();
			const submenuId = react.useId();
			const [subOpen, setSubOpen] = react.useState(false);
			const [subPos, setSubPos] = react.useState<{ top: number; left: number; maxHeight: number; side: "right" | "left" } | null>(null);
			const [moving, setMoving] = react.useState(false);
			const rowRef = react.useRef<HTMLDivElement>(null);
			const subMenuRef = react.useRef<HTMLDivElement>(null);
			const leaveTimer = react.useRef<ReturnType<typeof setTimeout> | null>(null);
			const measured = react.useRef<{ height?: number; width?: number }>({});
			const workspaces = movableWorkspaces(ctx.workspaces.list?.getSnapshot?.()?.items ?? [], sessionId);

			react.useEffect(() => {
				const trigger = rowRef.current?.querySelector<HTMLButtonElement>(':scope > div > button[role="menuitem"], :scope > button[role="menuitem"]');
				if (!trigger) return;
				trigger.setAttribute("aria-haspopup", "menu"); trigger.setAttribute("aria-expanded", String(subOpen));
				if (subOpen) trigger.setAttribute("aria-controls", submenuId); else trigger.removeAttribute("aria-controls");
			}, [subOpen, submenuId]);

			const updatePos = (mh?: number, mw?: number) => {
				if (!rowRef.current) return;
				measured.current = mergeSubmenuMeasurement(measured.current, mh, mw);
				const next = computeSubmenuPosition({ triggerRect: rowRef.current.getBoundingClientRect(), viewport: { width: typeof window !== "undefined" ? window.innerWidth : 1024, height: typeof window !== "undefined" ? window.innerHeight : 768 }, itemCount: workspaces.length, measuredHeight: measured.current.height, measuredWidth: measured.current.width });
				setSubPos((p) => (p && p.top === next.top && p.left === next.left && p.maxHeight === next.maxHeight && p.side === next.side) ? p : next);
			};

			const handleEnter = () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); updatePos(); setSubOpen(true); };
			const handleLeave = () => { leaveTimer.current = setTimeout(() => setSubOpen(false), 180); };
			react.useLayoutEffect(() => { if (subOpen && subMenuRef.current && subMenuRef.current.offsetHeight > 0) updatePos(subMenuRef.current.offsetHeight, subMenuRef.current.offsetWidth); }, [subOpen, workspaces.length]);
			react.useEffect(() => {
				if (!subOpen || typeof window === "undefined") return;
				const rep = () => updatePos();
				window.addEventListener("resize", rep); window.addEventListener("scroll", rep, true);
				return () => { window.removeEventListener("resize", rep); window.removeEventListener("scroll", rep, true); };
			}, [subOpen, workspaces.length]);
			react.useEffect(() => () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); }, []);

			if (!hasMoveMenuPrimitives()) return null;
			return h("div", { ref: rowRef, className: "dsham_moveSessionWrap", onMouseEnter: handleEnter, onMouseLeave: handleLeave },
				h(ui.MenuItemButton, {
					icon: FolderArrowIcon(14), onSelect: handleEnter,
					children: h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 8 } },
						h("span", null, t("menu.moveSession")),
						h("svg", { viewBox: "0 0 16 16", width: 12, height: 12, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, style: { marginLeft: "auto", opacity: 0.65 } }, h("path", { d: "M6 3.5L10.5 8L6 12.5" })),
					),
				}),
				subOpen && subPos ? h(MoveSubmenu, {
					surfaceRef: subMenuRef, submenuId, pos: subPos, workspaces, moving, t, onEnter: handleEnter, onLeave: handleLeave,
					onSelect: async (wsId, wsTitle) => {
						if (moving) return;
						setMoving(true); setSubOpen(false); setMenuOpen(false);
						try { await moveSession(sessionId, wsId); showToast(t("moveSession.success", { name: wsTitle }), "success"); }
						catch (err) { console.warn("archive-manager: move session failed", err); showToast(errorMessage(err), "danger"); }
						finally { setMoving(false); }
					},
				}) : null,
			);
		}

		const callSettingsApi = async (path: "/sidebar-entry" | "/sidebar-favorite-star" | "/open-in-explorer" | "/plugin-update", options?: RequestInit) => {
			const res = await fetch(resolveApiUrl(`/api/local/dsh-archive-personal${path}`), { ...options, headers: { "content-type": "application/json", "x-local-archive-settings": "1", ...options?.headers } });
			const data = await res.json();
			if (!res.ok || !data || data.ok === false) throw new Error((typeof data?.error === "string" && data.error) || `HTTP ${res.status}`);
			return data;
		};

		let isNativeSessionMenuMounted = false;
		const sessionMenuSlot = "sidebar.workspaces.session.menu.item";
		const shouldYieldToNative = () => isNativeSessionMenuMounted && hasNativeContextMenuService((name) => { try { return ctx.get?.(name); } catch { return undefined; } });
		const slotFallbackItem = (kind: "delete" | "favorite") => function FallbackItem({ sessionId, displayTitle: title, useMenuOpenState, t }: { sessionId: string; displayTitle?: string; useMenuOpenState: () => readonly [boolean, (open: boolean) => void]; t: Translate }) {
			if (shouldYieldToNative()) return null;
			const [, setMenuOpen] = useMenuOpenState();
			const fav = kind === "favorite" && (() => { const s = react.useSyncExternalStore(favoriteRowStore.subscribe, favoriteRowStore.getSnapshot); return s.ready && s.ids.has(sessionId); })();
			const label = kind === "delete" ? t("menu.deleteSession") : t(fav ? "organizer.unfavorite" : "organizer.favorite");
			const icon = kind === "delete" ? h(ui.IconTrashOutlineRegular, { size: 14 }) : StarIcon(fav, 16);
			const onSelect = () => { setMenuOpen(false); if (kind === "delete") confirmStore.set({ kind: "delete-session", sessionId, title: title || sessionId }); else void favoriteRowStore.toggle(sessionId); };
			return typeof ui.MenuItemButton === "function" ? h(ui.MenuItemButton, { danger: kind === "delete", icon, onSelect, children: label }) : h("button", { type: "button", role: "menuitem", onClick: onSelect }, label);
		};

		const hostSidebarDeclaresSessionMenu = () => {
			if (typeof ctx.slots.entries !== "function") return false;
			if (ctx.slots.entries("sidebar.workspaces").some((e) => e.children?.[sessionMenuSlot] !== undefined) || ctx.slots.entries("contextMenu.content").some((e) => e.children?.[sessionMenuSlot] !== undefined)) return true;
			try { return ctx.get("contextMenus") !== undefined && ctx.slots.entries("contextMenu.content").length > 0; } catch { return false; }
		};

		const sidebarDisposers: (() => void)[] = [];
		let sidebarMounted = false;
		const reconcileSidebar = () => {
			if (sidebarMounted || !hostSidebarDeclaresSessionMenu()) return;
			sidebarMounted = true;
			sidebarDisposers.push(
				ctx.slots.inject(sessionMenuSlot, () => ctx.slots.register({ name: sessionMenuSlot, id: "archive-manager.delete-session", order: 9999, locale: NS, inject: () => ({}) }, slotFallbackItem("delete"))),
				ctx.slots.inject(sessionMenuSlot, () => ctx.slots.register({ name: sessionMenuSlot, id: "archive-manager.favorite", order: 1, locale: NS, inject: () => ({}) }, slotFallbackItem("favorite"))),
				...(hasMoveMenuPrimitives() ? [ctx.slots.inject(sessionMenuSlot, () => ctx.slots.register({ name: sessionMenuSlot, id: "archive-manager.move-session", order: 480, locale: NS, inject: () => ({}) }, MoveSessionMenuItem))] : []),
				ctx.slots.inject("shell.overlay", () => ctx.slots.register({ name: "shell.overlay", id: "archive-manager.confirm-popover", locale: NS, inject: () => ({ t: ctx.locale.bind(NS) }) }, SidebarConfirmPopover)),
				ctx.slots.inject("shell.overlay", () => ctx.slots.register({ name: "shell.overlay", id: "archive-manager.toast", locale: NS, inject: () => ({}) }, GlobalToastOverlay)),
			);
		};
		reconcileSidebar();

		let disposeNativeMenus: (() => void) | undefined;
		let mountedContextMenuService: unknown;
		const getT = () => { try { return typeof ctx.locale?.bind === "function" ? ctx.locale.bind(NS) : ((k: string) => k); } catch { return (k: string) => k; } };

		const reconcileNativeContextMenu = () => {
			try {
				const svc = ctx.get?.("contextMenus") ?? (ctx as unknown as { contextMenus?: { register?: (d: unknown) => () => void } }).contextMenus;
				if (!svc || typeof svc.register !== "function") { disposeNativeMenus?.(); disposeNativeMenus = undefined; mountedContextMenuService = undefined; isNativeSessionMenuMounted = false; return; }
				if (mountedContextMenuService === svc && disposeNativeMenus) return;
				disposeNativeMenus?.(); disposeNativeMenus = undefined;

				const reg = ctx.slots.register as unknown as (spec: object, comp: unknown) => () => void;
				const cleanups: (() => void)[] = [];
				try {
					cleanups.push(
						reg({ name: "contextMenu.icon", key: "archive-manager.explorer" }, () => FolderArrowIcon(14)),
						reg({ name: "contextMenu.icon", key: "archive-manager.star-fill" }, () => StarIcon(true, 14, true)),
						reg({ name: "contextMenu.icon", key: "archive-manager.star-outline" }, () => StarIcon(false, 14)),
						reg({ name: "contextMenu.icon", key: "archive-manager.workspace-archive" }, () => ArchiveBoxIcon({ size: 14, mark: true })),
					);
				} catch {}
				cleanups.push(
					svc.register({
						id: "archive-manager.session-favorite", target: "session", order: 1, observe: () => [favoriteRowStore, ctx.locale],
						resolve: ({ sessionId }: { sessionId: string }) => {
							const fav = favoriteRowStore.getSnapshot().ready && favoriteRowStore.getSnapshot().ids.has(sessionId);
							return [{ id: "favorite", label: getT()(fav ? "organizer.unfavorite" : "organizer.favorite"), icon: { key: fav ? "archive-manager.star-fill" : "archive-manager.star-outline" }, run: () => { void favoriteRowStore.toggle(sessionId); } }];
						},
					}),
					svc.register({
						id: "archive-manager.session-delete", target: "session", order: 9999, observe: () => [ctx.locale],
						resolve: ({ sessionId, displayTitle: title }: { sessionId: string; displayTitle?: string }) => [{ id: "delete-session", label: getT()("menu.deleteSession"), icon: { key: "workspace.delete" }, danger: true, afterContent: true, run: () => confirmStore.set({ kind: "delete-session", sessionId, title: title || sessionId }) }],
					}),
					svc.register({
						id: "archive-manager.workspace-actions", target: "workspace", order: 250, observe: () => [ctx.workspaces.list, ctx.sessions.list, ctx.locale],
						resolve: ({ workspaceId, path, displayTitle: title }: { workspaceId: string; path?: string; displayTitle?: string }) => {
							const snap = ctx.workspaces.list?.getSnapshot?.();
							const ws = snap?.items.find((w) => w.workspaceId === workspaceId);
							const archived = new Set(snap?.archivedSessionIds ?? []);
							const count = ws ? ws.sessionIds.filter((id) => isWorkspaceTaskCandidate(id, ctx.sessions.list?.getSnapshot?.()?.byId ?? {}, archived)).length : 0;
							const t = getT();
							const wsPath = path ?? ws?.path ?? ws?.cwd;
							const items = wsPath ? [
								{ id: "copy-workspace-path", label: t("menu.copyWorkspacePath"), icon: { key: "workspace.copy" }, run: () => { void copySessionText(wsPath).catch(() => {}); } },
								{ id: "open-in-explorer", label: t("menu.openInExplorer"), icon: { key: "archive-manager.explorer" }, run: () => { void fetch(resolveApiUrl("/open-in-app/open"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: "explorer", path: wsPath }) }).catch(() => null).then((r) => { if (!r?.ok) return callSettingsApi("/open-in-explorer", { method: "POST", body: JSON.stringify({ path: wsPath, workspaceId }) }).catch((e) => console.warn("archive-manager: open in explorer failed", e)); }); } },
							] : [];
							items.push({ id: "archive-workspace", label: t("menu.archiveWorkspace"), icon: { key: "archive-manager.workspace-archive" }, disabled: count === 0, separatorBefore: true, run: () => { if (count > 0) confirmStore.set({ kind: "archive-workspace", workspaceId, title: title || workspaceId, count }); } } as never);
							return items;
						},
					}),
				);
				isNativeSessionMenuMounted = true; mountedContextMenuService = svc;
				disposeNativeMenus = () => { isNativeSessionMenuMounted = false; for (const fn of cleanups.reverse()) try { fn(); } catch {} };
			} catch (err) { console.warn("archive-manager: reconcile native context menu failed", err); }
		};

		reconcileNativeContextMenu();
		void Promise.resolve().then(reconcileNativeContextMenu);
		ctx.effect(() => setupSidebarRowContextMenu(), "archive-manager: sidebar row contextmenu trigger");
		installSettingsNavIcon(ctx);

		const unsubSlots = ctx.on?.("slots/changed", (key: string) => { if (key === "sidebar.workspaces" || key === "contextMenu.content" || key === "contextMenu") { reconcileSidebar(); reconcileNativeContextMenu(); } });
		ctx.effect(() => () => { unsubSlots?.(); disposeNativeMenus?.(); disposeNativeMenus = undefined; mountedContextMenuService = undefined; for (const fn of sidebarDisposers) try { fn(); } catch {} }, "archive-manager: sidebar mode");

		const buildArchivedSectionProps = (): ArchiveProps => ({
			archiveSessions, archiveSession: (id, options) => ctx.workspaces.archiveSession(id, options),
			sessionStore: bindObservable(ctx.sessions.list), workspaceStore: bindObservable(ctx.workspaces.list),
			unarchiveSession, deleteSession, unarchiveSessions, deleteArchivedSessions, archivedSessionMetadata,
			openConversation, focusSessionWorkspace, viewState: archiveViewState, favoriteSessions, setSessionFavorite,
			favoriteSync: favoriteRowStore, organizeBatch, refreshCacheLists, t: ctx.locale.bind(NS),
			diagnoseOrphanSubagents: () => registryCall("diagnoseOrphanSubagents"),
			cleanOrphanSubagents: (input = {}) => registryCall("cleanOrphanSubagents", input ?? {}),
			diagnoseSessionCaches: () => registryCall("diagnoseSessionCaches"),
			rebuildSessionCaches: (input) => registryCall("rebuildSessionCaches", input),
			searchSessionContent: (input) => registryCall("searchSessionContent", input),
			searchArchivedContent: (input) => registryCall("searchArchivedContent", input),
			previewArchivedSession: (input) => registryCall("previewArchivedSession", input),
			previewSession: (input) => registryCall("previewSession", input),
			exportSessionMarkdown: (input) => registryCall("exportSessionMarkdown", input),
		});

		let offSettings: (() => void) | null = null; let offSettingsIcon: (() => void) | null = null; let settingsSupported = false;
		const unmountSettings = () => { try { offSettingsIcon?.(); } catch {} try { offSettings?.(); } catch {} offSettingsIcon = null; offSettings = null; };
		const mountSettings = () => {
			if (!settingsSupported || offSettings || (sidebarController && !sidebarController.isSettingsSectionEnabled())) return;
			try { const r = (ctx.slots.register as unknown as (s: object, c: unknown) => () => void)({ name: "settings.section.icon", id: "archive-manager", locale: NS }, ArchiveBoxIcon); offSettingsIcon = typeof r === "function" ? r : null; } catch { offSettingsIcon = null; }
			try { const u = ctx.slots.register({ name: "settings.section", id: "archive-manager", order: 45, label: () => ctx.locale.bind(NS)("archives.title"), icon: "archive", locale: NS, inject: buildArchivedSectionProps }, ArchivedSessionsSection); offSettings = typeof u === "function" ? (u as () => void) : () => {}; }
			catch (r) { console.warn("archive-manager: register settings.section failed:", r); offSettings = null; }
		};

		sidebarController = setupSidebarEntry(ctx, {
			callApi: callSettingsApi, ns: NS,
			renderPanel: (ownerProps) => h(ArchivedSessionsSection, Object.assign({}, buildArchivedSectionProps(), ownerProps, { fromSidebar: true })),
			injectProps: () => buildArchivedSectionProps() as unknown as Record<string, unknown>,
			onSidebarFavoriteStarModeChange: (mode) => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dsham-favorite-star-toggle", { detail: { mode, enabled: mode !== "none" } })); },
			onSidebarFavoriteStarChange: (enabled) => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dsham-favorite-star-toggle", { detail: { enabled } })); },
			onLocationChange: () => { if (sidebarController?.isSettingsSectionEnabled?.() ?? true) mountSettings(); else unmountSettings(); },
		});
		ctx.effect(() => () => { sidebarController?.destroy(); unmountSettings(); }, "archive-manager: sidebar entry");
		ctx.slots.inject("settings.section", () => { settingsSupported = true; mountSettings(); return () => { settingsSupported = false; unmountSettings(); }; });
	}

	async function apply(ctx: ClientContext) {
		const remote = ctx.get("remote");
		const disposeRemote = remote ? await remote.$mount(ARCHIVE_MANAGER_REMOTE) : () => {};
		try {
			applyWorkspaceBrowser(ctx);
		} catch (error) {
			await disposeRemote();
			throw error;
		}
		return async () => { await disposeRemote(); };
	}

	exports.__test = {
		computeSubmenuPosition, mergeSubmenuMeasurement, movableWorkspaces, MoveSubmenu, forkWithFeedback,
		hasNativeContextMenuService, favoritesOnlyVisibility, favoriteGroupPredicate, createFavoriteRowStore,
		ONLY_ARCHIVED_TEXTS, FOLLOW_GLOBAL_TEXTS, unarchivedSessionIds, ArchiveSelectionToolbar, ArchivedSessionsSection,
		zh, en, displayTitle, isUnknownSessionError, deriveArchivedGroups, sortArchivedGroups,
		deriveArchivedBatchIds, archivedSessionIdsInGroups, pruneArchivedSelection, toggleArchivedSelection,
		toggleRangeSelection, archivedDeleteFeedback, isWorkspaceTaskCandidate, isWorkspaceDeleteMenuItem,
		workspaceMenuTriggerFrom, findRowMenuButton, isRowMenuButton, setupSidebarRowContextMenu,
		applySettingsNavIcon, restoreSettingsNavIcon, installSettingsNavIcon, mutationTouches, resolveRowHasStatus,
		activeSessionActivity, activeSessionRefusal, activeArchiveFromMessage, archiveSessionsViaOfficial,
		unarchiveSessionsViaOfficial, createUnarchiveSession, bindObservable, ARCHIVE_MANAGER_REMOTE, currentSessionId,
		setupSidebarEntry, ArchiveBundleConfigCard, ArchiveBundleConfigCardWrapper, setupWorkspaceFavoritesOnly,
	};
	exports.apply = apply;
	exports.inject = ["slots", "sessions", "workspaces", "locale", "remote", "typert"];
	return module.exports;
}
