import { record, errorMessage } from "../shared/contracts.js";
import type { ArchiveState, Translate } from "../shared/contracts.js";
import type { ArchivedGroup, BatchTarget, ClientSession, ClientWorkspace, DeletedBatch, Observable } from "./types.js";
import type { Workspaces } from "./compat.js";
import { runSessionBatch } from "../shared/organizer.js";
import { STAR_PATH } from "../ui/icons.js";

export { STAR_PATH };
export const ARCHIVE_UNGROUPED_KEY = "__ungrouped__";
export const ONLY_ARCHIVED_TEXTS = ["仅显示已归档", "Archived only"];
export const FOLLOW_GLOBAL_TEXTS = ["跟随全局", "Follow global"];
export const WORKSPACE_DELETE_TEXTS = ["删除工作区", "delete workspace"];
const sharedCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export const starSvg = (filled: boolean) => filled
	? `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`
	: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;

export const resolveRowHasStatus = (cell: Element | null) => Boolean(cell?.querySelector("[data-state]"));
export const displayTitle = (node: { blank?: boolean; title?: string; displayTitle?: string }, t: Translate) => node.blank ? t("session.new") : node.title ?? node.displayTitle ?? "";

export function archiveTimeLabel(updatedAt: number, t: Translate) {
	const d = new Date(updatedAt);
	return t("archives.timestamp", { date: t("date.ymd", { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` });
}

export const isUnknownSessionError = (reason: unknown) => { const m = errorMessage(reason); return m.includes("UNKNOWN_SESSION") || m.includes("no such session"); };
export const formatDeleteError = (r: unknown, t: Translate) => isUnknownSessionError(r) ? t("deleteSession.unknown") : t("deleteSession.failed", { detail: errorMessage(r) });
export const formatUnarchiveError = (r: unknown, t: Translate) => isUnknownSessionError(r) ? t("archives.unarchiveUnknown") : t("archives.unarchiveFailed", { detail: errorMessage(r) });
export const formatArchiveError = (r: unknown, t: Translate) => isUnknownSessionError(r) ? t("archives.archiveUnknown") : t("archives.archiveFailed", { detail: errorMessage(r) });
export const formatBatchFailures = (failures: { sessionId: string; message: string }[], t: Translate, fmt = formatArchiveError) =>
	failures.map((f) => f.sessionId + t("common.separator") + fmt(new Error(f.message), t)).join("\n");

export function activeSessionActivity(reason: unknown): string[] | undefined {
	if (!reason || typeof reason !== "object") return;
	const err = record(reason);
	const rpc = err.rpcError && typeof err.rpcError === "object" ? record(err.rpcError) : undefined;
	const details = rpc?.details;
	const direct = err.name === "WorkspaceActiveSessionError" ? err.activity : undefined;
	const wrapped = err.name === "WorkspaceArchiveError" && rpc?.code === "workspace/session-active" && details && typeof details === "object" ? record(details).activity : undefined;
	const activity = Array.isArray(direct) ? direct : Array.isArray(wrapped) ? wrapped : undefined;
	if (!activity) return;
	const kinds = activity.flatMap((item) => {
		if (!item || typeof item !== "object") return [];
		const k = record(item).kind;
		return typeof k === "string" && k ? [k] : [];
	});
	return kinds.length ? kinds : undefined;
}

export function activeSessionRefusal(reason: unknown) {
	const kinds = activeSessionActivity(reason);
	if (!kinds || !reason || typeof reason !== "object") return;
	const err = record(reason);
	const details = err.rpcError && typeof err.rpcError === "object" ? record(err.rpcError).details : undefined;
	const wrappedId = details && typeof details === "object" ? record(details).sessionId : undefined;
	const sessionId = typeof err.sessionId === "string" ? err.sessionId : typeof wrappedId === "string" ? wrappedId : undefined;
	return sessionId ? { sessionId, kinds } : undefined;
}

export function activeArchiveFromMessage(sessionId: string, message: string) {
	const m = /^cannot archive session '(?:[^'\\]|\\')*': the session is active \((.*)\)$/.exec(message);
	const kinds = m ? m[1].split(", ").filter(Boolean) : [];
	return kinds.length ? { sessionId, kinds } : undefined;
}

export function isWorkspaceTaskCandidate(id: string, sessionMap: Record<string, { origin?: string; blank?: boolean }> | undefined, archived: Set<string>): boolean {
	if (!id || archived.has(id)) return false;
	const s = sessionMap?.[id];
	return s !== undefined && s.origin !== "subagent" && !s.blank;
}

export function workspaceMenuTriggerFrom(target: Element | null): { workspaceId: string; title: string } | null {
	const row = target?.closest<HTMLElement>("[data-row-key]") ?? null;
	const key = row?.getAttribute("data-row-key") ?? "";
	if (!row || !key.startsWith("workspace:")) return null;
	const workspaceId = key.slice(10);
	if (!workspaceId) return null;
	return { workspaceId, title: row.querySelector<HTMLElement>(".title, [class*='title']")?.textContent?.trim() || workspaceId };
}

const MENU_BTN_RE = /action|操作|more|更多|选项|options|menu|más opciones|opções|weitere|другие|その他|plus|действ|aktion|acción|ação|アクション/i;
export function findRowMenuButton(row: HTMLElement): HTMLButtonElement | null {
	const box = row.querySelector<HTMLElement>('[class*="rowActions"]');
	if (!box) return null;
	for (const btn of box.querySelectorAll<HTMLButtonElement>("button")) {
		const cls = btn.getAttribute("class") ?? "";
		if (cls.includes("dsham_rowStar") || btn.closest?.(".dsham_starSlot")) continue;
		if (btn.getAttribute("aria-haspopup") === "menu") return btn;
		const label = (btn.getAttribute("aria-label") ?? btn.getAttribute("title") ?? "").toLowerCase();
		if (/new|create|新建|add|\+/.test(label)) continue;
		if (MENU_BTN_RE.test(label)) return btn;
	}
	return null;
}

export const isRowMenuButton = (button: HTMLButtonElement, row: HTMLElement) =>
	findRowMenuButton(row) === button || MENU_BTN_RE.test(button.getAttribute("aria-label") ?? button.getAttribute("title") ?? "");

export function setupSidebarRowContextMenu(): () => void {
	if (typeof document === "undefined" || typeof document.addEventListener !== "function") return () => {};
	const onContextMenu = (event: MouseEvent) => {
		const target = event.target as Element | null;
		if (!target || target.closest("input, textarea, [contenteditable='true']")) return;
		const row = target.closest<HTMLElement>('[data-row-key^="workspace:"], [data-row-key^="session:"]');
		if (!row) return;
		const clicked = target.closest<HTMLButtonElement>("button");
		if (clicked && !isRowMenuButton(clicked, row)) return;
		const btn = findRowMenuButton(row);
		if (!btn) return;
		event.preventDefault(); event.stopPropagation(); btn.click();
	};
	document.addEventListener("contextmenu", onContextMenu, true);
	return () => document.removeEventListener("contextmenu", onContextMenu, true);
}

export function isWorkspaceDeleteMenuItem(item: { textContent: string | null; className: string }, allowDangerFallback = true): boolean {
	const text = (item.textContent ?? "").toLowerCase();
	return WORKSPACE_DELETE_TEXTS.some((kw) => text.includes(kw.toLowerCase())) || (allowDangerFallback && /(?:^|[_\s-])danger(?:$|[_\s-])/i.test(item.className));
}

export const archivedBatchTargetForGroup = (key: string): BatchTarget =>
	key === ARCHIVE_UNGROUPED_KEY ? { scope: "ungrouped" } : { scope: "workspace", workspaceId: key };

export function deriveArchivedBatchIds(archivedSessionIds: readonly string[], items: readonly ClientWorkspace[], target: BatchTarget) {
	const ids = [...new Set(archivedSessionIds ?? [])];
	if (target.scope === "all") return ids;
	if (target.scope === "sessions") { const sel = new Set(target.sessionIds ?? []); return ids.filter((id) => sel.has(id)); }
	if (target.scope === "workspace") { const acc = new Set(items.find((w) => w.workspaceId === target.workspaceId)?.sessionIds ?? []); return ids.filter((id) => acc.has(id)); }
	const acc = new Set(items.flatMap((w) => w.sessionIds));
	return ids.filter((id) => !acc.has(id));
}

export const archivedSessionIdsInGroups = (groups: readonly ArchivedGroup[]) => [...new Set(groups.flatMap((g) => g.sessions.map((s) => s.id)))];
export const pruneArchivedSelection = (sel: readonly string[], archived: readonly string[]) => { const s = new Set(archived); return [...new Set(sel)].filter((id) => s.has(id)); };
export const toggleArchivedSelection = (sel: readonly string[], ids: readonly string[], checked: boolean) => { const s = new Set(sel); for (const id of ids) checked ? s.add(id) : s.delete(id); return [...s]; };

export function archivedDeleteFeedback(result: DeletedBatch, t: Translate) {
	const deleted = result.deletedSessionIds.length; const skipped = result.skippedSessionIds.length;
	if (result.failures.length > 0) return { kind: "error", message: t("archives.deletePartial", { deleted, skipped, failed: result.failures.length, detail: result.failures[0].message }) };
	if (skipped > 0 && deleted > 0) return { kind: "notice", message: t("archives.deleteSuccessWithSkipped", { deleted, skipped }) };
	if (skipped > 0) return { kind: "notice", message: t("archives.deleteSkipped", { n: skipped }) };
	return { kind: "notice", message: t("archives.deleteSuccess", { n: deleted }) };
}

export function unarchivedSessionIds(byId: Record<string, ClientSession>, archivedIds: readonly string[]) {
	const archived = new Set(archivedIds);
	return Object.values(byId).filter((s) => s.origin !== "subagent" && !s.blank && !archived.has(s.id)).map((s) => s.id);
}

export function deriveArchivedGroups(byId: Record<string, ClientSession>, items: readonly ClientWorkspace[], archivedIds: readonly string[], ungroupedLabel: string): ArchivedGroup[] {
	const sessionToGroup = new Map<string, ArchivedGroup>();
	const byWorkspace: ArchivedGroup[] = items.map((ws) => {
		const group: ArchivedGroup = { key: ws.workspaceId, title: ws.title, sessions: [] };
		for (const sid of ws.sessionIds) if (!sessionToGroup.has(sid)) sessionToGroup.set(sid, group);
		return group;
	});
	const ungrouped: ClientSession[] = [];
	for (const id of archivedIds) {
		const session = byId[id];
		if (!session || session.origin === "subagent") continue;
		(sessionToGroup.get(id)?.sessions ?? ungrouped).push(session);
	}
	const result = byWorkspace.filter((g) => g.sessions.length > 0);
	if (ungrouped.length > 0) result.push({ key: ARCHIVE_UNGROUPED_KEY, title: ungroupedLabel, sessions: ungrouped });
	return result;
}

export function sortArchivedGroups(groups: readonly ArchivedGroup[], sortBy: string, createdAtById: Record<string, number>, t: Translate, archivedIds: readonly string[] = []) {
	const cmp = sharedCollator.compare;
	const archIdx = new Map<string, number>();
	if (sortBy === "archived") for (let i = 0; i < archivedIds.length; i++) archIdx.set(archivedIds[i], i);
	const timeOf = (s: ClientSession) => {
		const v = sortBy === "created" ? (createdAtById[s.id] ?? s.createdAt) : s.updatedAt;
		const ts = typeof v === "string" ? Date.parse(v) : v;
		return typeof ts === "number" && Number.isFinite(ts) ? ts : Number.NEGATIVE_INFINITY;
	};
	return groups.map((group) => {
		const keyed = group.sessions.map((s) => ({ s, order: sortBy === "archived" ? (archIdx.get(s.id) ?? -1) : 0, ts: sortBy === "alphabetical" ? 0 : timeOf(s), title: displayTitle(s, t) }));
		keyed.sort((a, b) => (sortBy === "archived" ? b.order - a.order : 0) || (sortBy !== "alphabetical" ? b.ts - a.ts : 0) || cmp(a.title, b.title) || cmp(a.s.id, b.s.id));
		return { group: { ...group, sessions: keyed.map((k) => k.s) }, topOrder: keyed[0]?.order ?? -1, topTs: keyed[0]?.ts ?? Number.NEGATIVE_INFINITY };
	}).sort((a, b) => (sortBy === "archived" ? b.topOrder - a.topOrder : 0) || (sortBy !== "alphabetical" ? b.topTs - a.topTs : 0) || cmp(a.group.title, b.group.title) || cmp(a.group.key, b.group.key))
		.map((e) => e.group);
}

export function favoritesOnlyVisibility(rows: readonly string[], options: { favorites: ReadonlySet<string>; sessions?: Record<string, { blank?: boolean } | undefined>; groupHasFavorite?: (groupKey: string) => boolean }): boolean[] {
	const visible = (id: string) => options.favorites.has(id) || options.sessions?.[id]?.blank === true;
	const groupVis = new Map<string, boolean>();
	let curGroup: string | null = null;
	for (const key of rows) {
		if (key.startsWith("workspace:")) { curGroup = key; groupVis.set(key, false); }
		else if (key.startsWith("session:") && curGroup && visible(key.slice(8))) groupVis.set(curGroup, true);
	}
	return rows.map((key) => key.startsWith("session:") ? visible(key.slice(8))
		: key.startsWith("workspace:") ? (groupVis.get(key) === true || options.groupHasFavorite?.(key.slice(10)) === true)
			: !key.startsWith("overflow:"));
}

export function favoriteGroupPredicate(favorites: ReadonlySet<string>, items: readonly ClientWorkspace[]): (groupKey: string) => boolean {
	const withFav = new Map<string, boolean>();
	const grouped = new Set<string>();
	for (const ws of items) {
		let found = false;
		for (const sid of ws.sessionIds) { grouped.add(sid); if (favorites.has(sid)) found = true; }
		withFav.set(ws.workspaceId, found);
	}
	let ungrouped = false;
	for (const sid of favorites) if (!grouped.has(sid)) { ungrouped = true; break; }
	return (key) => (key === "" || key === "ungrouped") ? ungrouped : withFav.get(key) === true;
}

export interface FavoriteRowState { ready: boolean; ids: ReadonlySet<string>; pending: ReadonlySet<string> }
export interface FavoriteRowApi {
	favoriteSessions(): Promise<{ favoriteSessionIds: string[] }>;
	setSessionFavorite(input: { sessionId: string; favorite: boolean }): Promise<{ favoriteSessionIds: string[] }>;
}
export interface FavoriteRowStore {
	bind(api: FavoriteRowApi): void;
	subscribe(fn: () => void): () => void;
	getSnapshot(): FavoriteRowState;
	ensure(): Promise<void>;
	adopt(ids: readonly string[]): void;
	toggle(sessionId: string): Promise<void>;
}

export function createFavoriteRowStore(): FavoriteRowStore {
	let api: FavoriteRowApi | undefined;
	let state: FavoriteRowState = { ready: false, ids: new Set(), pending: new Set() };
	let loading: Promise<void> | undefined;
	let retryAt = 0;
	const listeners = new Set<() => void>();
	const publish = (next: FavoriteRowState) => { state = next; for (const fn of listeners) try { fn(); } catch (r) { console.warn("archive-manager: favorite listener failed", r); } };
	const adopt = (ids: readonly string[], settled?: string) => {
		const nextIds = new Set(ids);
		for (const pid of state.pending) if (pid !== settled) state.ids.has(pid) ? nextIds.add(pid) : nextIds.delete(pid);
		const nextPending = new Set(state.pending);
		if (settled !== undefined) nextPending.delete(settled); else if (!state.pending.size) nextPending.clear();
		if (state.ready && state.ids.size === nextIds.size && state.pending.size === nextPending.size && [...nextIds].every((id) => state.ids.has(id)) && [...nextPending].every((id) => state.pending.has(id))) return;
		publish({ ready: true, ids: nextIds, pending: nextPending });
	};
	return {
		bind(next) { api = next; },
		subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
		getSnapshot: () => state,
		adopt: (ids) => adopt(ids),
		ensure() {
			if (!api || state.ready || Date.now() < retryAt) return Promise.resolve();
			return (loading ??= api.favoriteSessions().then((v) => adopt(v.favoriteSessionIds))
				.catch((r) => { console.warn("archive-manager: load favorites failed, will retry", r); retryAt = Date.now() + 600; })
				.finally(() => { loading = undefined; }));
		},
		async toggle(sessionId) {
			if (!api || !state.ready || state.pending.has(sessionId)) return;
			const was = state.ids.has(sessionId);
			const optimistic = new Set(state.ids);
			was ? optimistic.delete(sessionId) : optimistic.add(sessionId);
			publish({ ready: true, ids: optimistic, pending: new Set(state.pending).add(sessionId) });
			try {
				const v = await api.setSessionFavorite({ sessionId, favorite: !was });
				if (!Array.isArray(v?.favoriteSessionIds)) throw new TypeError("favorite response is missing favoriteSessionIds");
				adopt(v.favoriteSessionIds, sessionId);
			} catch (r) {
				console.warn("archive-manager: sidebar favorite toggle failed", r);
				const rollback = new Set(state.ids); was ? rollback.add(sessionId) : rollback.delete(sessionId);
				const pending = new Set(state.pending); pending.delete(sessionId);
				publish({ ready: true, ids: rollback, pending });
			}
		},
	};
}

export function mutationTouches(records: readonly MutationRecord[], selector: string): boolean {
	const hit = (node: Node | null) => node?.nodeType === 1 && Boolean((node as Element).matches?.(selector) || (node as Element).querySelector?.(selector) || (node as Element).closest?.(selector));
	for (const rec of records) {
		if (rec.type === "characterData") { if (rec.target.parentElement?.closest(selector)) return true; continue; }
		const t = rec.target as Element | null;
		if (t?.nodeType === 1 && (t.matches?.(selector) || t.closest?.(selector))) return true;
		for (const n of rec.addedNodes ?? []) if (hit(n)) return true;
		for (const n of rec.removedNodes ?? []) if (hit(n)) return true;
	}
	return false;
}

export function computeSubmenuPosition({ triggerRect, viewport, itemCount, measuredHeight, measuredWidth }: {
	triggerRect: { top: number; bottom: number; left: number; right: number };
	viewport: { width: number; height: number };
	itemCount: number;
	measuredHeight?: number;
	measuredWidth?: number;
}): { top: number; left: number; maxHeight: number; side: "right" | "left" } {
	const menuWidth = typeof measuredWidth === "number" && measuredWidth > 0 ? Math.min(280, Math.max(160, measuredWidth)) : 220;
	const maxH = Math.min(520, Math.max(200, viewport.height - 24));
	const actualH = Math.min(maxH, Math.max(20, typeof measuredHeight === "number" && measuredHeight > 0 ? measuredHeight : (itemCount === 0 ? 44 : 34 * itemCount + 8)));
	let left = triggerRect.right + 2; let side: "right" | "left" = "right";
	if (left + menuWidth > viewport.width - 10) { left = Math.max(10, triggerRect.left - menuWidth - 4); side = "left"; }
	let top = triggerRect.top - 4;
	if (top + actualH > viewport.height - 10) {
		const flipped = triggerRect.bottom + 4 - actualH;
		top = flipped >= 10 ? flipped : Math.max(10, viewport.height - actualH - 10);
	}
	if (top < 10) top = 10;
	return { top, left, maxHeight: Math.min(maxH, Math.max(60, viewport.height - 10 - top)), side };
}

export const mergeSubmenuMeasurement = (prev: { height?: number; width?: number }, height?: number, width?: number) => ({
	height: typeof height === "number" && height > 0 ? height : prev.height,
	width: typeof width === "number" && width > 0 ? width : prev.width,
});
export const movableWorkspaces = <T extends { sessionIds?: readonly string[] }>(items: readonly T[], id: string): readonly T[] => items.filter((w) => !w.sessionIds?.includes(id));
export const bindObservable = <T>(src: Observable<T>): Observable<T> => ({ getSnapshot: src.getSnapshot.bind(src), subscribe: src.subscribe.bind(src) });
export const createUnarchiveSession = (ws: Workspaces) => async (id: string) => {
	if (typeof ws?.unarchiveSession !== "function") throw new Error("archive-manager: host unarchiveSession is unavailable");
	await ws.unarchiveSession(id);
};

export async function archiveSessionsViaOfficial(ws: Workspaces, sessionIds: readonly string[], refresh?: () => Promise<unknown>) {
	const before = new Set(ws.list?.getSnapshot?.()?.archivedSessionIds ?? []);
	const batch = await runSessionBatch(sessionIds, async (sessionId) => {
		try { await ws.archiveSession(sessionId); }
		catch (r) { if (r && typeof r === "object" && activeSessionActivity(r) !== undefined && typeof record(r).sessionId !== "string") Object.assign(r, { sessionId }); throw r; }
		return true;
	}, { refresh });
	const archived = [...(ws.list?.getSnapshot?.()?.archivedSessionIds ?? [])];
	const ok = new Set(batch.succeeded);
	return { archivedSessionIds: archived, archivedSessionIdsAdded: archived.filter((id) => ok.has(id) && !before.has(id)), failures: batch.failures };
}

export async function unarchiveSessionsViaOfficial(ws: Workspaces, sessionIds: readonly string[], refresh?: () => Promise<unknown>, unarchive?: (id: string) => Promise<unknown>) {
	const before = new Set(ws.list?.getSnapshot?.()?.archivedSessionIds ?? []);
	const run = typeof unarchive === "function" ? unarchive : (id: string) => ws.unarchiveSession?.(id);
	const batch = await runSessionBatch(sessionIds, async (id) => { await run(id); return true; }, { refresh });
	const archived = [...(ws.list?.getSnapshot?.()?.archivedSessionIds ?? [])];
	const after = new Set(archived);
	const ok = new Set(batch.succeeded);
	return { archivedSessionIds: archived, unarchivedSessionIds: [...before].filter((id) => ok.has(id) && !after.has(id)), failures: batch.failures };
}

export function hasNativeContextMenuService(get: (name: "contextMenus") => unknown): boolean {
	try { return typeof (get("contextMenus") as { register?: unknown } | null | undefined)?.register === "function"; }
	catch { return false; }
}

export function hasNativeWorkspaceArchive(workspaces: Pick<Workspaces, "archiveAllSessions"> | null | undefined): boolean {
	return typeof workspaces?.archiveAllSessions === "function";
}

export async function forkWithFeedback(sessionId: string, fork: (id: string) => Promise<unknown>, notify: (msg: string) => void, t: Translate) {
	try { await fork(sessionId); } catch (r) { notify(t("archives.forkFailed", { detail: errorMessage(r) })); }
}

export type ArchiveStateCompat = ArchiveState;
