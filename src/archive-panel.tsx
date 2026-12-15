import type * as ReactNS from "react";
import type { ReactNode, RefObject, AriaAttributes, HTMLAttributes } from "react";
import { createPortal } from "react-dom";
import type {
	ArchiveBatchResult, ArchiveDeleteTarget, ArchivedGroup, ArchiveProps, ArchiveRetry,
	BatchProgress, BatchTarget, ClientSession, OrganizeKind, StatusMap, Translate,
} from "./client-types.js";
import type { CacheRepairState } from "./cache-rebuild-client.js";
import { errorCode, errorMessage } from "./contracts.js";
import { copySessionText, matchesQueryTokens, matchesUpdatedRange, validUpdatedRange } from "./archive-discovery.js";
import { createCacheRebuildController } from "./cache-rebuild-client.js";
import { formatArchiveNavigationError, openArchivedConversation, toggleRangeSelection } from "./archive-experience.js";
import { idleArchiveCandidate } from "./archive-organizer.js";
import { createOrganizerPanel } from "./archive-organizer-ui.js";
import { createDiscoveryTools } from "./archive-discovery-ui.js";
import { archiveWindowThreshold, WindowedArchiveGroups } from "./archive-window.js";
import { SelectionCheckbox } from "./plugin-ui.js";
import {
	activeArchiveFromMessage, activeSessionActivity, activeSessionRefusal, ARCHIVE_UNGROUPED_KEY,
	archivedBatchTargetForGroup, archivedDeleteFeedback, archivedSessionIdsInGroups, archiveTimeLabel,
	deriveArchivedBatchIds, deriveArchivedGroups, displayTitle, formatBatchFailures, formatDeleteError,
	formatUnarchiveError, pruneArchivedSelection, sortArchivedGroups, STAR_PATH, toggleArchivedSelection,
	unarchivedSessionIds,
} from "./client-helpers.js";

type UiPrimitives = typeof import("@deepseek-ai/dsh-client-ui-primitives");

export function createArchivePanel(react: typeof ReactNS, ui: UiPrimitives) {
	const StarIcon = (filled: boolean, size = 16) => (
		<svg viewBox="0 0 16 16" width={size} height={size} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden="true" style={{ display: "block" }}>
			<path d={STAR_PATH} />
		</svg>
	);
	const MoreIcon = () => (
		<svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true" focusable="false">
			{[3.5, 8, 12.5].map((cx) => <circle key={cx} cx={cx} cy={8} r={1.15} fill="none" stroke="currentColor" strokeWidth={1.5} />)}
		</svg>
	);
	const DownloadIcon = () => (
		<svg viewBox="0 0 16 16" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.35} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			<path d="M8 2.5v7.5" /><path d="M5 7.5L8 10.5l3-3" /><path d="M3 13h10" />
		</svg>
	);

	const sBtn = (props: {
		variant?: "primary" | "ghost" | "outline" | "toolbar"; icon?: ReactNode; className?: string; disabled?: boolean; title?: string;
		onClick?: () => unknown; "aria-label"?: string; "aria-pressed"?: boolean; "aria-expanded"?: boolean; "aria-haspopup"?: AriaAttributes["aria-haspopup"];
	}, children?: ReactNode) => <ui.Button variant={props.variant ?? "outline"} size="sm" {...props}>{children}</ui.Button>;

	const mBtn = (props: { variant?: "primary" | "outline"; danger?: boolean; disabled?: boolean; onClick?: () => unknown }, children?: ReactNode) =>
		<ui.Button variant={props.danger ? "outline" : (props.variant ?? "outline")} className={props.danger ? "dsham_btnDanger" : undefined} disabled={props.disabled} onClick={props.onClick}>{children}</ui.Button>;

	const OrganizerPanel = createOrganizerPanel(react, ui.Button);
	const { HighlightedText, useArchiveSearch, useArchivePreview, DiscoveryFilters, SearchStatus, PreviewContent } =
		createDiscoveryTools(react, { Button: ui.Button, SegmentedControl: ui.SegmentedControl });

	function SettingsModalAnchor({ refObject, getContainer }: { refObject: RefObject<HTMLSpanElement>; getContainer(): HTMLElement }) {
		return react.createElement("span", { hidden: true, ref: refObject, "data-get-container": getContainer } as Record<string, unknown>);
	}

	function SettingsModal({ open, onClose, title, description, footer, children, className, width, closeLabel, returnSessionId, t }: {
		open: boolean; onClose(): void; title: ReactNode; description?: ReactNode; footer?: ReactNode; children?: ReactNode;
		className?: string; width?: number; closeLabel?: string; returnSessionId?: string; t: Translate;
	}) {
		const anchor = react.useRef<HTMLSpanElement>(null);
		const dialogRef = react.useRef<HTMLDialogElement>(null);
		const returnId = react.useRef(returnSessionId);
		if (open) returnId.current = returnSessionId;
		const getContainer = react.useMemo(() => () => anchor.current?.closest<HTMLElement>(".dsham_settings") ?? document.body, []);
		const [container, setContainer] = react.useState<HTMLElement | null>(null);
		react.useEffect(() => { setContainer(open ? getContainer() : null); }, [open, getContainer]);
		react.useEffect(() => {
			if (!open) return;
			const onKey = (event: KeyboardEvent) => {
				if (event.key === "Tab") {
					const dialog = dialogRef.current;
					if (!dialog?.open || event.altKey || event.ctrlKey || event.metaKey) return;
					const controls = Array.from(dialog.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [tabindex]"))
						.filter((c) => c.tabIndex >= 0 && c.getClientRects().length > 0 && !c.matches(":disabled") && !c.closest("[inert]"));
					const first = controls[0]; const last = controls.at(-1);
					if (!first || !last || (dialog.contains(document.activeElement) && document.activeElement !== (event.shiftKey ? first : last))) return;
					event.preventDefault(); event.stopImmediatePropagation();
					(event.shiftKey ? last : first).focus();
					return;
				}
				if (event.key !== "Escape") return;
				event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
				onClose();
			};
			window.addEventListener("keydown", onKey, true);
			return () => window.removeEventListener("keydown", onKey, true);
		}, [open, onClose]);
		react.useEffect(() => {
			const dialog = dialogRef.current;
			if (!open || !dialog) return;
			const trigger = document.activeElement;
			dialog.showModal();
			return () => {
				dialog.close();
				if (document.activeElement === document.body) {
					const id = returnId.current;
					const fallback = id ? container?.querySelector<HTMLElement>(`.dsham_settingsRow[data-archive-session="${CSS.escape(id)}"] .dsham_settingsTitleLink`) : null;
					const focus = trigger instanceof HTMLElement && trigger !== document.body && trigger.isConnected ? trigger : fallback;
					focus?.focus({ preventScroll: true });
				}
			};
		}, [open, container]);
		const closeText = closeLabel || t("common.close");
		const dialog = (
			<dialog ref={dialogRef} className="dsham_modalRoot" aria-label={typeof title === "string" ? title : undefined} onCancel={(e) => { e.preventDefault(); onClose(); }}>
				<div className="dsham_modalMask" onClick={onClose} />
				<div className={["dsham_modalDialog", className].filter(Boolean).join(" ")} style={{ width: width ?? 560 }}>
					<div className="dsham_modalHeader">
						<h2 title={typeof title === "string" ? title : undefined}>{title}</h2>
						<button type="button" className="dsham_modalClose" onClick={onClose} aria-label={closeText} title={closeText}>
							<svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
						</button>
					</div>
					{description != null && <p>{description}</p>}
					{children != null && <div className="dsham_modalBody">{children}</div>}
					{footer != null && <div className="dsham_modalFooter">{footer}</div>}
				</div>
			</dialog>
		);
		return <><SettingsModalAnchor refObject={anchor} getContainer={getContainer} />{open && container ? createPortal(dialog, container) : null}</>;
	}

	function ArchiveFilterSelect({ id, value, options, onChange, disabled = false, "aria-label": ariaLabel }: {
		id: string; value: string; options: { value: string; label: string }[]; onChange(value: string): void; disabled?: boolean; "aria-label": string;
	}) {
		const [open, setOpen] = react.useState(false);
		const items = react.useMemo(() => options.map((o) => ({ id: o.value, label: o.label })), [options]);
		const text = options.find((o) => o.value === value)?.label ?? ariaLabel;
		return (
			<div id={id} className="dsham_settingsFilter">
				<ui.Menu open={open} onClose={() => setOpen(false)} onSelect={(v: string) => { if (!disabled) onChange(v); setOpen(false); }} selectedId={value} align="start" portal dense listClassName="dsham_selectDropdown" items={items as unknown as { id: string; label: ReactNode }[]} anchor={
					<ui.Button variant="outline" size="sm" aria-haspopup="menu" aria-label={`${ariaLabel} · ${text}`} aria-expanded={open} disabled={disabled} title={text} className={"dsham_menuSelectBtn" + (open ? " is-open" : "")} onClick={() => { if (!disabled) setOpen((v) => !v); }}>
						<span className="dsham_selectLabel">{text}</span>
						<svg viewBox="0 0 16 16" width={12} height={12} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="dsham_selectChevron"><path d="m4 6 4 4 4-4" /></svg>
					</ui.Button>
				} />
			</div>
		);
	}

	function ArchiveSelectionToolbar({ selectedCount, hiddenCount, allVisibleSelected, selectedVisibleCount, visibleCount, busy, t, onToggle, onClear, onRestore, onDelete, onArchive, children }: {
		selectedCount: number; hiddenCount: number; allVisibleSelected: boolean; selectedVisibleCount: number; visibleCount: number;
		children?: ReactNode; busy: boolean; t: Translate; onToggle(value: boolean): void; onClear(): void; onRestore?: () => void; onDelete?: () => void; onArchive?: () => void;
	}) {
		const hasSel = selectedCount > 0;
		return (
			<div className="dsham_settingsSelection" data-selecting={hasSel}>
				<div className="dsham_settingsSelectionMain">
					<div className="dsham_settingsSelectionSummary">
						<label className="dsham_settingsSelectionToggle" title={t("archives.selectAllFiltered")}>
							<SelectionCheckbox checked={allVisibleSelected} indeterminate={selectedVisibleCount > 0 && !allVisibleSelected} disabled={busy || visibleCount === 0} label={t("archives.selectAllFiltered")} onChange={(e) => onToggle(e.target.checked)} />
							<span aria-live="polite">{hasSel ? t("archives.selectedCount", { n: selectedCount }) : t("archives.selectAllFiltered")}</span>
						</label>
						{hasSel ? sBtn({ disabled: busy, "aria-label": t("archives.clearSelection"), onClick: onClear }, t("archives.clearSelectionShort")) : null}
					</div>
					{hasSel ? <div className="dsham_settingsSelectionActions">
						{onArchive
							? sBtn({ disabled: busy, onClick: onArchive }, t("archives.archiveSelected"))
							: <>{sBtn({ disabled: busy, "aria-label": t("archives.restoreSelected"), onClick: onRestore }, t("archives.restore"))}{sBtn({ disabled: busy, className: "dsham_btnDanger", "aria-label": t("archives.deleteSelected"), onClick: onDelete }, t("archives.deleteSelectionShort"))}</>}
					</div> : <div className="dsham_resultSummary">
						<span>{t("archives.results", { n: visibleCount })}</span>
						{children}
					</div>}
				</div>
				{hiddenCount > 0 && <p className="dsham_settingsSelectionScope" role="status">{t("archives.selectionHiddenHint", { hidden: hiddenCount })}</p>}
			</div>
		);
	}

	function ArchivedSessionMenu({ busy, title, t, onPreview, onRestoreOpen, onCopyMarkdown, onExportMarkdown, onDelete, onCopyId }: {
		busy: boolean; title: string; t: Translate; onPreview?: () => void; onRestoreOpen?: () => void;
		onCopyMarkdown?: () => void; onExportMarkdown?: () => void; onDelete?: () => void; onCopyId?: () => void;
	}) {
		const [open, setOpen] = react.useState(false);
		const actions: Record<string, (() => void) | undefined> = { preview: onPreview, restoreOpen: onRestoreOpen, copyMd: onCopyMarkdown, exportMd: onExportMarkdown, copyId: onCopyId, delete: onDelete };
		const items = [
			...(onPreview ? [{ id: "preview", label: t("discovery.preview"), icon: <ui.IconBrowseOutlineMedium size={16} />, danger: false }] : []),
			...(onRestoreOpen ? [{ id: "restoreOpen", label: t("archives.restoreOpen"), icon: <ui.IconUnarchiveOutlineMedium size={16} />, danger: false }] : []),
			...(onCopyMarkdown ? [{ id: "copyMd", label: t("discovery.copyMarkdown"), icon: <ui.IconCopyOutlineMedium size={16} />, danger: false }] : []),
			...(onExportMarkdown ? [{ id: "exportMd", label: t("discovery.exportMarkdown"), icon: DownloadIcon(), danger: false }] : []),
			...(onCopyId ? [{ id: "copyId", label: t("details.copyId"), icon: <ui.IconCopyOutlineMedium size={16} />, danger: false }] : []),
			...(onDelete ? [{ id: "delete", label: t("menu.deleteSession"), icon: <ui.IconTrashOutlineMedium size={16} />, danger: true }] : []),
		];
		return <ui.Menu open={!busy && open} align="end" portal dense items={items} onSelect={(id: string) => { if (!busy) { setOpen(false); actions[id]?.(); } }} onClose={() => setOpen(false)} anchor={
			sBtn({ className: "dsham_iconAction", disabled: busy, title: t("archives.moreActions"), "aria-label": t("archives.moreActions") + t("common.separator") + title, "aria-haspopup": "menu", "aria-expanded": open && !busy, icon: MoreIcon(), onClick: () => { if (!busy) setOpen((v) => !v); } })
		} />;
	}

	function ArchivedGroupActions({ group, busy, onArchive, onRestore, onDelete, t }: { group: ArchivedGroup; busy: boolean; onArchive?: () => void; onRestore?: () => void; onDelete?: () => void; t: Translate }) {
		const [open, setOpen] = react.useState(false);
		const ungrouped = group.key === ARCHIVE_UNGROUPED_KEY;
		const items = onArchive
			? [{ id: "archive", label: t(ungrouped ? "archives.archiveUngrouped" : "archives.archiveProject"), icon: <ui.IconArchiveOutlineMedium size={16} />, danger: true }]
			: [
				{ id: "restore", label: t(ungrouped ? "archives.restoreUngrouped" : "archives.restoreProject"), icon: <ui.IconUnarchiveOutlineMedium size={16} />, danger: false },
				{ id: "delete", label: t(ungrouped ? "archives.deleteUngrouped" : "archives.deleteProject"), icon: <ui.IconTrashOutlineMedium size={16} />, danger: true },
			];
		return <ui.Menu open={!busy && open} align="end" portal dense items={items} onSelect={(id: string) => { setOpen(false); if (!busy) { if (id === "archive") onArchive?.(); else if (id === "restore") onRestore?.(); else if (id === "delete") onDelete?.(); } }} onClose={() => setOpen(false)} anchor={
			sBtn({ className: "dsham_iconAction", disabled: busy, "aria-label": t(ungrouped ? "archives.ungroupedActions" : "archives.projectActions", { name: group.title }), "aria-haspopup": "menu", "aria-expanded": open && !busy, icon: MoreIcon(), onClick: () => { if (!busy) setOpen((v) => !v); } })
		} />;
	}

	function ArchivedSessionsSection(props: ArchiveProps & { fromSidebar?: boolean }) {
		const prefix = props.fromSidebar ? "dsham-main" : "dsham";
		const panelRef = react.useRef<HTMLElement>(null);
		react.useEffect(() => {
			const panel = panelRef.current;
			if (!panel || !panel.getClientRects().length || panel.contains(document.activeElement)) return;
			const dialog = document.querySelector("dialog[open], [role=dialog][aria-modal=true]");
			if (!dialog || dialog.contains(panel)) panel.focus({ preventScroll: true });
		}, []);

		const {
			archiveSessions, archiveSession, sessionStore, workspaceStore, unarchiveSession, deleteSession,
			unarchiveSessions, deleteArchivedSessions, archivedSessionMetadata, openConversation, focusSessionWorkspace,
			viewState, close, t, diagnoseOrphanSubagents, cleanOrphanSubagents, diagnoseSessionCaches,
			rebuildSessionCaches, refreshCacheLists, searchSessionContent, searchArchivedContent,
			previewArchivedSession, previewSession, exportSessionMarkdown, favoriteSessions, setSessionFavorite,
			favoriteSync, organizeBatch, useSessionPendingInteraction, useSessionStatus,
		} = props;

		const sessions = react.useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot);
		const workspaceState = react.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot);
		const [archiveTab, setArchiveTab] = react.useState(viewState?.archiveTab ?? "archived");
		const isArchived = archiveTab === "archived";
		const [archiveTarget, setArchiveTarget] = react.useState<string[] | null>(null);
		const [archiveGroup, setArchiveGroup] = react.useState<ArchivedGroup | null>(null);
		const [stopArchive, setStopArchive] = react.useState<{ sessionId: string; title: string; kinds: string } | null>(null);
		const [deleteTarget, setDeleteTarget] = react.useState<ArchiveDeleteTarget | null>(null);
		const [busy, setBusy] = react.useState(false);
		const [error, setError] = react.useState<string | null>(null);
		const [notice, setNotice] = react.useState<string | null>(null);
		const [query, setQuery] = react.useState(viewState?.query ?? "");
		const [project, setProject] = react.useState(viewState?.project ?? "all");
		const [sortBy, setSortBy] = react.useState(viewState?.sortBy ?? "updated");
		const [createdAtById, setCreatedAtById] = react.useState<Record<string, number>>({});
		const [unarchivingIds, setUnarchivingIds] = react.useState(() => new Set<string>());
		const [selectedSessionIds, setSelectedSessionIds] = react.useState<string[]>([]);
		const [favoriteIds, setFavoriteIds] = react.useState<string[]>([]);
		const [favoritesReady, setFavoritesReady] = react.useState(false);
		const [favoriteBusy, setFavoriteBusy] = react.useState(false);
		const [filtersOpen, setFiltersOpen] = react.useState(viewState?.filtersOpen ?? false);
		const [favoritesOnly, setFavoritesOnly] = react.useState(viewState?.favoritesOnly ?? false);
		const [searchScope, setSearchScope] = react.useState(viewState?.searchScope ?? "content");
		const [dateFrom, setDateFrom] = react.useState(viewState?.dateFrom ?? "");
		const [dateTo, setDateTo] = react.useState(viewState?.dateTo ?? "");
		const [collapsedGroups, setCollapsedGroups] = react.useState(() => new Set(viewState?.collapsedGroups));
		const [idleDays, setIdleDays] = react.useState("30");
		const [idleRequest, setIdleRequest] = react.useState(false);
		const [batchProgress, setBatchProgress] = react.useState<BatchProgress | null>(null);
		const [batchResult, setBatchResult] = react.useState<ArchiveBatchResult | null>(null);
		const [lastArchive, setLastArchive] = react.useState<string[]>([]);
		const [exportBusy, setExportBusy] = react.useState(false);
		const [orphanInfo, setOrphanInfo] = react.useState<{ count: number; items: { sessionId: string; parentSessionId: string; createdAt: number; sizeBytes: number }[]; totalSizeBytes: number } | null>(null);
		const [orphanCleaning, setOrphanCleaning] = react.useState(false);
		const [cacheRepair, setCacheRepair] = react.useState<CacheRepairState>({ diagnosis: { count: 0, items: [] }, busy: false, progress: null, result: null, error: null, refreshError: null });

		const locks = react.useRef({ archive: false, del: false, fav: false, batch: false, nav: false });
		const unarchivingRef = react.useRef(new Set<string>());
		const navigationActive = react.useRef(true);
		const retryBatch = react.useRef<ArchiveRetry | null>(null);
		const cacheController = react.useRef<ReturnType<typeof createCacheRebuildController> | null>(null);
		const lastCacheRef = react.useRef<readonly string[] | null>(null);
		const lastMetaRef = react.useRef<readonly string[] | null>(null);
		const lastAnchorRef = react.useRef<string | null>(null);
		const shiftSelectRef = react.useRef(false);

		const emptyPending = react.useMemo(() => new Map<string, { kind: string }>(), []);
		const emptyStatus = react.useMemo<StatusMap>(() => new Map(), []);
		const pendingFromHook = (useSessionPendingInteraction ?? ((sel: (m: Map<string, { kind: string }>) => Map<string, { kind: string }>) => sel(emptyPending)))((s) => s);
		const statusFromHook = (useSessionStatus ?? ((sel: (m: StatusMap) => StatusMap) => sel(emptyStatus)))((s) => s);
		const pendingMap = react.useMemo(() => {
			if (typeof useSessionStatus !== "function") return pendingFromHook;
			const map = new Map<string, { kind: string }>();
			for (const [id, entry] of statusFromHook) if (entry?.pendingInteraction !== undefined) map.set(id, entry.pendingInteraction);
			return map;
		}, [useSessionStatus, pendingFromHook, statusFromHook]);
		const pendingRef = react.useRef(pendingMap);
		pendingRef.current = pendingMap;
		const favoriteSet = react.useMemo(() => new Set(favoriteIds), [favoriteIds]);

		react.useEffect(() => { navigationActive.current = true; return () => { navigationActive.current = false; }; }, []);
		const loadFavorites = async () => {
			if (!favoriteSessions) return;
			try { const v = await favoriteSessions(); setFavoriteIds(v.favoriteSessionIds); setFavoritesReady(true); favoriteSync?.adopt(v.favoriteSessionIds); }
			catch (reason) { setFavoritesReady(false); setError(errorMessage(reason)); }
		};
		react.useEffect(() => {
			let active = true;
			favoriteSessions?.().then((v) => { if (active) { setFavoriteIds(v.favoriteSessionIds); setFavoritesReady(true); favoriteSync?.adopt(v.favoriteSessionIds); } })
				.catch((reason) => { if (active) setError(errorMessage(reason)); });
			return () => { active = false; };
		}, [favoriteSessions, favoriteSync]);
		react.useEffect(() => favoriteSync?.subscribe(() => {
			const snap = favoriteSync.getSnapshot();
			if (snap.ready) { setFavoriteIds([...snap.ids]); setFavoritesReady(true); }
		}), [favoriteSync]);

		react.useEffect(() => {
			if (!diagnoseSessionCaches || !rebuildSessionCaches || !refreshCacheLists) return;
			const controller = createCacheRebuildController({ diagnose: diagnoseSessionCaches, rebuild: rebuildSessionCaches, refresh: refreshCacheLists });
			cacheController.current = controller;
			lastCacheRef.current = workspaceState.archivedSessionIds;
			const off = controller.subscribe(() => setCacheRepair(controller.snapshot()));
			void controller.load();
			return () => { off(); controller.dispose(); cacheController.current = null; };
		}, [diagnoseSessionCaches, rebuildSessionCaches, refreshCacheLists]);
		react.useEffect(() => {
			if (lastCacheRef.current === workspaceState.archivedSessionIds) return;
			lastCacheRef.current = workspaceState.archivedSessionIds;
			if (!cacheController.current?.snapshot().busy) void cacheController.current?.load();
		}, [workspaceState.archivedSessionIds]);

		const loadOrphans = () => { diagnoseOrphanSubagents?.().then(setOrphanInfo).catch((err) => console.warn("archive-manager: diagnose orphan subagents failed", err)); };
		react.useEffect(() => { loadOrphans(); }, [diagnoseOrphanSubagents, workspaceState.archivedSessionIds]);

		react.useEffect(() => {
			if (busy || lastMetaRef.current === workspaceState.archivedSessionIds) return;
			let cancelled = false;
			const targetRef = workspaceState.archivedSessionIds;
			archivedSessionMetadata().then((result) => {
				if (!cancelled) { lastMetaRef.current = targetRef; setCreatedAtById(Object.fromEntries(result.items.map((item) => [item.sessionId, item.createdAt]))); }
			}).catch(() => { if (!cancelled) setCreatedAtById({}); });
			return () => { cancelled = true; };
		}, [archivedSessionMetadata, workspaceState.archivedSessionIds, busy]);

		react.useEffect(() => {
			if (viewState) Object.assign(viewState, { query, project, sortBy, archiveTab, searchScope, favoritesOnly, dateFrom, dateTo, filtersOpen, collapsedGroups });
		}, [viewState, query, project, sortBy, archiveTab, searchScope, favoritesOnly, dateFrom, dateTo, filtersOpen, collapsedGroups]);

		const eligibleIds = react.useMemo(() => isArchived ? workspaceState.archivedSessionIds : unarchivedSessionIds(sessions.byId, workspaceState.archivedSessionIds), [isArchived, sessions.byId, workspaceState.archivedSessionIds]);
		const groups = react.useMemo(() => deriveArchivedGroups(sessions.byId, workspaceState.items, eligibleIds, t("group.ungrouped")), [sessions.byId, workspaceState.items, eligibleIds, t]);
		const sortedGroups = react.useMemo(() => sortArchivedGroups(groups, sortBy, createdAtById, t, isArchived ? workspaceState.archivedSessionIds : undefined), [groups, sortBy, createdAtById, t, isArchived, workspaceState.archivedSessionIds]);
		react.useEffect(() => { if (project !== "all" && !groups.some((g) => g.key === project)) setProject("all"); }, [groups, project]);

		const invalidDate = !validUpdatedRange(dateFrom, dateTo);
		const candidateGroups = react.useMemo(() => sortedGroups
			.filter((g) => project === "all" || project === g.key)
			.map((g) => ({ ...g, sessions: g.sessions.filter((s) => (!favoritesOnly || favoriteSet.has(s.id)) && matchesUpdatedRange(s.updatedAt, dateFrom, dateTo)) }))
			.filter((g) => g.sessions.length > 0), [sortedGroups, project, favoritesOnly, favoriteSet, dateFrom, dateTo]);

		const contentEnabled = searchScope === "content" && !invalidDate;
		const searchIds = react.useMemo(() => candidateGroups.flatMap((g) => g.sessions.map((s) => s.id)), [candidateGroups]);
		const contentSearch = useArchiveSearch(searchIds, query, contentEnabled, searchSessionContent ?? searchArchivedContent, sessions.byId);
		const contentMatches = react.useMemo(() => new Map(contentSearch.items.map((item) => [item.sessionId, item])), [contentSearch.items]);
		const activePreviewHandler = isArchived ? previewArchivedSession : previewSession;
		const preview = useArchivePreview(activePreviewHandler, isArchived ? workspaceState.archivedSessionIds : eligibleIds);
		const canPreview = isArchived && typeof previewArchivedSession === "function";
		const canMenuPreview = typeof activePreviewHandler === "function";

		const normalizedQuery = query.trim().toLocaleLowerCase();
		const filteredGroups = react.useMemo(() => !normalizedQuery ? candidateGroups
			: candidateGroups.map((g) => ({ ...g, sessions: g.sessions.filter((s) => matchesQueryTokens(displayTitle(s, t), query) || contentMatches.has(s.id)) })).filter((g) => g.sessions.length > 0),
			[candidateGroups, normalizedQuery, query, contentMatches, t]);

		const idleCandidates = react.useMemo(() => {
			if (isArchived || !favoritesReady || !organizeBatch) return [];
			const opts = { days: Number(idleDays), now: Date.now(), favorites: favoriteSet, pending: pendingMap };
			return filteredGroups.flatMap((g) => g.sessions.filter((s) => idleArchiveCandidate(s, opts)).map((s) => s.id));
		}, [isArchived, favoritesReady, organizeBatch, idleDays, favoriteSet, pendingMap, filteredGroups]);

		const visibleSessionIds = react.useMemo(() => archivedSessionIdsInGroups(filteredGroups), [filteredGroups]);
		const totalTabCount = react.useMemo(() => groups.reduce((sum, g) => sum + g.sessions.length, 0), [groups]);
		const selectedSet = react.useMemo(() => new Set(selectedSessionIds), [selectedSessionIds]);
		const selectedVisibleCount = react.useMemo(() => visibleSessionIds.reduce((n, id) => n + (selectedSet.has(id) ? 1 : 0), 0), [visibleSessionIds, selectedSet]);
		const allVisibleSelected = visibleSessionIds.length > 0 && selectedVisibleCount === visibleSessionIds.length;
		const undoableArchiveCount = react.useMemo(() => { const a = new Set(workspaceState.archivedSessionIds); return lastArchive.reduce((n, id) => n + (a.has(id) ? 1 : 0), 0); }, [lastArchive, workspaceState.archivedSessionIds]);

		react.useEffect(() => { setSelectedSessionIds((cur) => pruneArchivedSelection(cur, eligibleIds)); lastAnchorRef.current = null; }, [eligibleIds]);

		const requestArchive = (ids: string[], group: ArchivedGroup | null = null) => { setError(null); setNotice(null); setIdleRequest(false); setArchiveGroup(group); setArchiveTarget(ids); };
		const closeArchive = () => { if (!busy) { setArchiveTarget(null); setArchiveGroup(null); setError(null); } };
		const requestDelete = (target: ArchiveDeleteTarget) => { setError(null); setNotice(null); setDeleteTarget(target); };
		const closeDelete = () => { if (!busy) setDeleteTarget(null); };

		const toggleFavorite = async (sessionId: string) => {
			if (locks.current.fav || busy || !favoritesReady) return;
			locks.current.fav = true; setFavoriteBusy(true); setError(null);
			try { const v = await setSessionFavorite({ sessionId, favorite: !favoriteSet.has(sessionId) }); setFavoriteIds(v.favoriteSessionIds); favoriteSync?.adopt(v.favoriteSessionIds); }
			catch (reason) { setError(errorMessage(reason)); }
			finally { locks.current.fav = false; setFavoriteBusy(false); }
		};

		const executeBatch = async (kind: OrganizeKind, ids: string[], { idle = false, retry = false } = {}) => {
			if (locks.current.batch || locks.current.fav || unarchivingRef.current.size > 0 || !organizeBatch) return;
			locks.current.batch = true; setBusy(true); setError(null); setNotice(null); setBatchResult(null);
			if (kind === "archive" && !retry) setLastArchive([]);
			try {
				const result = await organizeBatch(kind, ids, {
					idleDays: idle ? Number(idleDays) : undefined, getPending: () => pendingRef.current,
					onProgress: (p) => { setBatchProgress(p); if (kind === "archive" && p.total > 0 && p.done >= p.total) { setArchiveTarget(null); setArchiveGroup(null); setIdleRequest(false); } },
				});
				setBatchResult({ ...result, kind, tab: archiveTab });
				retryBatch.current = result.remaining.length ? { kind, ids: result.remaining, idle } : null;
				if (kind === "archive") setLastArchive((prev) => [...new Set([...prev, ...result.succeeded])]);
				else setLastArchive((prev) => prev.filter((id) => !result.succeeded.includes(id) && !result.skipped.includes(id)));
				setSelectedSessionIds((prev) => prev.filter((id) => !result.succeeded.includes(id) && !result.skipped.includes(id)));
				if (kind === "delete") setFavoriteIds((prev) => prev.filter((id) => !result.succeeded.includes(id)));
				return result;
			} catch (reason) { setError(errorMessage(reason)); }
			finally { locks.current.batch = false; setBusy(false); setBatchProgress(null); }
		};

		const viewConversation = async (session: { id: string }, restore = false) => {
			if (busy || locks.current.nav) return;
			locks.current.nav = true; setBusy(true); setError(null);
			let restored = false;
			try {
				await openArchivedConversation({
					prepare: restore ? async (id) => { await focusSessionWorkspace?.(id); } : undefined,
					restore: async (id) => { await unarchiveSession(id); restored = true; },
					open: async (id) => { await openConversation(id); if (navigationActive.current) close?.(); },
				}, session.id, restore, () => navigationActive.current);
			} catch (reason) {
				if (!navigationActive.current) return;
				if (restored) {
					setArchiveTab("unarchived");
					const group = groups.find((item) => item.sessions.some((row) => row.id === session.id));
					if (group) setProject(group.key);
				}
				setError(formatArchiveNavigationError(reason, t));
			} finally { locks.current.nav = false; if (navigationActive.current) setBusy(false); }
		};

		const performArchive = async (ids: string[] | null, idle = false) => {
			if (locks.current.archive || busy || !ids?.length) return;
			locks.current.archive = true;
			try {
				if (organizeBatch) {
					const result = await executeBatch("archive", ids, { idle });
					const active = result?.failures.map((f) => activeArchiveFromMessage(f.sessionId, f.message)).find((x) => x !== undefined);
					if (active && typeof archiveSession === "function") {
						const s = sessions.byId[active.sessionId];
						setStopArchive({ sessionId: active.sessionId, title: s ? displayTitle(s, t) : active.sessionId, kinds: active.kinds.join(", ") });
						setArchiveTarget(null); setArchiveGroup(null); setError(null);
						return;
					}
					if (result) { setArchiveTarget(null); setArchiveGroup(null); setIdleRequest(false); }
					return;
				}
				setBusy(true); setError(null); setNotice(null);
				try {
					const result = await archiveSessions(ids);
					setArchiveTarget(null); setArchiveGroup(null);
					if (result.archivedSessionIdsAdded.length > 0) setNotice(t("archives.archiveSuccess", { n: result.archivedSessionIdsAdded.length }));
					if (result.failures?.length) setError(formatBatchFailures(result.failures, t));
					else { setSelectedSessionIds([]); setArchiveTab("archived"); setProject("all"); setQuery(""); }
				} catch (reason) {
					const active = activeSessionRefusal(reason);
					if (active && typeof archiveSession === "function") {
						const s = sessions.byId[active.sessionId];
						setStopArchive({ sessionId: active.sessionId, title: s ? displayTitle(s, t) : active.sessionId, kinds: active.kinds.join(", ") });
						setArchiveTarget(null); setArchiveGroup(null); setError(null);
					} else {
						const kinds = activeSessionActivity(reason);
						setError(kinds ? t("archives.archiveActive", { kinds: kinds.join(", ") }) : t("archives.archiveBatchFailed", { detail: errorMessage(reason) }));
					}
				} finally { setBusy(false); }
			} finally { locks.current.archive = false; }
		};

		const onUnarchive = (sessionId: string) => {
			if (busy || unarchivingRef.current.has(sessionId)) return;
			unarchivingRef.current.add(sessionId); setUnarchivingIds(new Set(unarchivingRef.current)); setError(null); setNotice(null);
			unarchiveSession(sessionId).catch((reason) => setError(formatUnarchiveError(reason, t))).finally(() => {
				unarchivingRef.current.delete(sessionId); setUnarchivingIds(new Set(unarchivingRef.current));
			});
		};

		const onBatchUnarchive = async (target: BatchTarget) => {
			if (busy) return;
			if (organizeBatch) {
				const result = await executeBatch("restore", deriveArchivedBatchIds(workspaceState.archivedSessionIds, workspaceState.items, target));
				return result && { unarchivedSessionIds: result.succeeded };
			}
			setBusy(true); setError(null); setNotice(null);
			try {
				const result = await unarchiveSessions(target);
				if (result.unarchivedSessionIds.length > 0) setNotice(t("archives.restoreSuccess", { n: result.unarchivedSessionIds.length }));
				if (result.failures?.length) setError(formatBatchFailures(result.failures, t, formatUnarchiveError));
				return result;
			} catch (reason) { setError(t("archives.restoreBatchFailed", { detail: errorMessage(reason) })); }
			finally { setBusy(false); }
		};

		const confirmDelete = async () => {
			if (busy || locks.current.del || !deleteTarget) return;
			if (deleteTarget.kind !== "batch") {
				locks.current.del = true; setBusy(true); setError(null); setNotice(null);
				try { await deleteSession(deleteTarget.session.id); setDeleteTarget(null); }
				catch (reason) { setError(formatDeleteError(reason, t)); }
				finally { locks.current.del = false; setBusy(false); }
				return;
			}
			if (locks.current.batch || locks.current.fav || unarchivingRef.current.size > 0) return;
			const { target } = deleteTarget;
			if (target.scope === "sessions" && deriveArchivedBatchIds(workspaceState.archivedSessionIds, workspaceState.items, target).length === 0) { setDeleteTarget(null); return; }
			locks.current.batch = true; setBusy(true); setError(null); setNotice(null); setBatchResult(null); setBatchProgress(null);
			try {
				const result = await deleteArchivedSessions(target);
				const fb = archivedDeleteFeedback(result, t);
				if (fb.kind === "error") setError(fb.message); else setNotice(fb.message);
				const done = new Set([...result.deletedSessionIds, ...result.skippedSessionIds]);
				setLastArchive((p) => p.filter((id) => !done.has(id)));
				setSelectedSessionIds((p) => p.filter((id) => !done.has(id)));
				setFavoriteIds((p) => p.filter((id) => !done.has(id)));
				const remaining = result.failures.map((f) => f.sessionId);
				retryBatch.current = remaining.length > 0 ? { kind: "delete", ids: remaining, idle: false } : null;
				setBatchResult({
					requested: result.requestedSessionIds, succeeded: result.deletedSessionIds, skipped: result.skippedSessionIds,
					failures: result.failures, remaining,
					refreshError: "refreshError" in result && typeof result.refreshError === "string" ? result.refreshError : null,
					kind: "delete", tab: archiveTab,
				});
				setDeleteTarget(null);
			} catch (reason) { setError(formatDeleteError(reason, t)); }
			finally { locks.current.batch = false; setBusy(false); }
		};

		const runExport = async (sessionId: string, download: boolean) => {
			if (!exportSessionMarkdown || exportBusy) return;
			setExportBusy(true); setError(null); setNotice(null);
			try {
				const exported = await exportSessionMarkdown({ sessionId });
				if (download && typeof document !== "undefined" && typeof Blob !== "undefined" && typeof URL?.createObjectURL === "function") {
					const url = URL.createObjectURL(new Blob([exported.markdown], { type: "text/markdown;charset=utf-8" }));
					try {
						const link = document.createElement("a");
						link.href = url; link.download = exported.filename; link.rel = "noopener"; link.style.display = "none";
						(document.body ?? document.documentElement)?.appendChild?.(link);
						link.click(); link.remove?.();
					} finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
					if (navigationActive.current) setNotice(t("discovery.exportedMarkdown", { name: exported.filename }));
				} else {
					await copySessionText(exported.markdown);
					if (navigationActive.current) setNotice(t("details.copied"));
				}
			} catch (reason) {
				if (navigationActive.current) { const code = errorCode(reason); setError(typeof code === "string" && code.startsWith("copy.") ? t(code) : errorMessage(reason)); }
			} finally { if (navigationActive.current) setExportBusy(false); }
		};

		const copyId = async (session: ClientSession) => {
			setError(null); setNotice(null);
			try { await copySessionText(session.id); if (navigationActive.current) setNotice(t("details.copied")); }
			catch (reason) { if (navigationActive.current) { const code = errorCode(reason); setError(typeof code === "string" && code.startsWith("copy.") ? t(code) : errorMessage(reason)); } }
		};

		const toggleSessionSelection = (sessionId: string, checked: boolean) => {
			const useRange = shiftSelectRef.current; shiftSelectRef.current = false;
			setSelectedSessionIds((cur) => toggleRangeSelection(cur, visibleSessionIds, lastAnchorRef.current, sessionId, checked, useRange));
			lastAnchorRef.current = sessionId;
		};

		const previewIndex = preview.target ? visibleSessionIds.indexOf(preview.target.session.id) : -1;
		const stepPreview = (delta: number) => { const next = previewIndex >= 0 ? sessions.byId[visibleSessionIds[previewIndex + delta]] : undefined; if (next) preview.open(next, query); };
		react.useEffect(() => {
			if (!preview.target || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
			const onKey = (e: KeyboardEvent) => {
				if (!e.altKey || e.ctrlKey || e.metaKey) return;
				if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); stepPreview(-1); }
				else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); stepPreview(1); }
			};
			window.addEventListener("keydown", onKey);
			return () => window.removeEventListener("keydown", onKey);
		}, [preview.target, previewIndex, visibleSessionIds, query]);

		const dateActive = Boolean(dateFrom || dateTo);
		const activeFilterCount = [favoritesOnly, project !== "all", dateActive, searchScope !== "content", sortBy !== "updated"].filter(Boolean).length;
		const resetFilters = () => { setFavoritesOnly(false); setProject("all"); setDateFrom(""); setDateTo(""); setSearchScope("content"); setSortBy("updated"); };
		const allFilteredCollapsed = filteredGroups.length > 0 && filteredGroups.every((g) => collapsedGroups.has(g.key));
		const groupActionLabel = t(allFilteredCollapsed ? "archives.expandAll" : "archives.collapseAll");
		const toggleAllGroups = () => setCollapsedGroups((prev) => { const next = new Set(prev); for (const g of filteredGroups) { if (allFilteredCollapsed) next.delete(g.key); else next.add(g.key); } return next; });

		const sortOptions = react.useMemo(() => [
			...(isArchived ? [{ value: "archived", label: t("archives.sortArchived") }] : []),
			{ value: "updated", label: t("archives.sortUpdated") }, { value: "created", label: t("archives.sortCreated") }, { value: "alphabetical", label: t("archives.sortAlphabetical") },
		], [isArchived, t]);

		const activeChips = react.useMemo(() => {
			const chips: { key: string; label: string; onRemove(): void }[] = [];
			if (favoritesOnly) chips.push({ key: "favorites", label: `★ ${t("organizer.favoritesOnly")}`, onRemove: () => setFavoritesOnly(false) });
			if (project !== "all") chips.push({ key: "project", label: sortedGroups.find((g) => g.key === project)?.title ?? project, onRemove: () => setProject("all") });
			if (dateActive) chips.push({ key: "date", label: dateFrom && dateTo ? `${dateFrom} – ${dateTo}` : dateFrom ? `${dateFrom} –` : `– ${dateTo}`, onRemove: () => { setDateFrom(""); setDateTo(""); } });
			if (searchScope !== "content") chips.push({ key: "scope", label: t("discovery.titleOnly"), onRemove: () => setSearchScope("content") });
			if (sortBy !== "updated") chips.push({ key: "sort", label: sortOptions.find((o) => o.value === sortBy)?.label ?? sortBy, onRemove: () => setSortBy("updated") });
			return chips;
		}, [favoritesOnly, project, sortedGroups, dateActive, dateFrom, dateTo, searchScope, sortBy, sortOptions, t]);

		const openRow = (s: ClientSession) => (canPreview ? preview.open(s, query) : viewConversation(s));
		const previewRow = (s: ClientSession) => preview.open(s, query);
		const copyMdCb = typeof exportSessionMarkdown === "function" ? (id: string) => runExport(id, false) : undefined;
		const exportMdCb = typeof exportSessionMarkdown === "function" ? (id: string) => runExport(id, true) : undefined;
		const rowAction = t(canPreview ? "discovery.preview" : "archives.openSession");
		const archiveAction = t(isArchived ? "archives.restore" : "archives.archiveSelected");

		const renderRow = (session: ClientSession) => {
			const title = displayTitle(session, t);
			const updated = new Date(session.updatedAt);
			const selected = selectedSet.has(session.id);
			const favorited = favoriteSet.has(session.id);
			const favLabel = t(favorited ? "organizer.unfavorite" : "organizer.favorite");
			const rowBusy = busy || unarchivingIds.has(session.id);
			const m = contentMatches.get(session.id);
			const hitCount = m?.hitCount ?? 0;
			return (
				<div key={session.id} className="dsham_settingsRow" data-archive-session={session.id} data-selected={selected} aria-busy={unarchivingIds.has(session.id)}>
					<label className="dsham_rowCheck" onMouseDown={(e) => { shiftSelectRef.current = Boolean(e?.shiftKey); }}>
						<SelectionCheckbox checked={selected} disabled={busy} label={t("archives.selectSession", { name: title })} onChange={(e) => toggleSessionSelection(session.id, e.target.checked)} />
					</label>
					<div className="dsham_settingsContent">
						<button type="button" className="dsham_settingsTitleLink" title={title} aria-label={rowAction + t("common.separator") + title} disabled={rowBusy} onClick={() => openRow(session)}>
							<HighlightedText text={title} query={query} allowTokenFallback />
						</button>
						<div className="dsham_settingsMeta">
							{Number.isFinite(updated.getTime()) && <time dateTime={updated.toISOString()}>{archiveTimeLabel(session.updatedAt, t)}</time>}
							{hitCount > 0 ? <span className="dsham_hitBadge">{t("discovery.hitCount", { n: hitCount })}</span> : null}
						</div>
						{m?.snippet !== undefined ? (
							<button type="button" className="dsham_settingsSnippet" disabled={busy} title={t(canMenuPreview ? "discovery.preview" : "archives.openSession")} onClick={() => (canMenuPreview ? previewRow(session) : openRow(session))}>
								<HighlightedText text={m.snippet} query={query} allowTokenFallback />
							</button>
						) : null}
					</div>
					<div className="dsham_settingsActions">
						{typeof setSessionFavorite === "function" ? sBtn({ className: "dsham_iconAction" + (favorited ? " dsham_favoriteOn" : ""), title: favLabel, "aria-pressed": favorited, "aria-label": favLabel + t("common.separator") + title, disabled: busy || favoriteBusy || !favoritesReady, onClick: () => toggleFavorite(session.id) }, StarIcon(favorited)) : null}
						{!isArchived && canMenuPreview ? sBtn({ className: "dsham_iconAction", title: t("discovery.preview"), "aria-label": t("discovery.preview") + t("common.separator") + title, disabled: busy, onClick: () => previewRow(session), icon: <ui.IconBrowseOutlineMedium size={16} /> }) : null}
						{sBtn({ className: "dsham_rowAction", title: archiveAction, "aria-label": archiveAction, disabled: rowBusy, onClick: () => (isArchived ? onUnarchive(session.id) : performArchive([session.id])) }, archiveAction)}
						{(isArchived || canMenuPreview || Boolean(exportMdCb)) ? (
							<ArchivedSessionMenu busy={rowBusy} t={t} title={title} onCopyId={() => copyId(session)} onPreview={canMenuPreview ? () => previewRow(session) : undefined} onCopyMarkdown={copyMdCb ? () => copyMdCb(session.id) : undefined} onExportMarkdown={exportMdCb ? () => exportMdCb(session.id) : undefined} onRestoreOpen={isArchived ? () => viewConversation(session, true) : undefined} onDelete={isArchived ? () => requestDelete({ kind: "session", session }) : undefined} />
						) : null}
					</div>
				</div>
			);
		};

		const renderGroup = (group: ArchivedGroup, rows: ReactNode) => {
			const target = archivedBatchTargetForGroup(group.key);
			const completeIds = () => groups.find((item) => item.key === group.key)?.sessions.map((s) => s.id) ?? [];
			const collapsed = collapsedGroups.has(group.key);
			return (
				<section key={group.key} className="dsham_settingsGroup">
					<div className="dsham_settingsGroupHeading">
						<h3 className="dsham_settingsGroupTitle">
							<button type="button" className="dsham_groupToggle" aria-expanded={!collapsed} aria-controls={`${prefix}-group-${encodeURIComponent(group.key)}`} onClick={() => setCollapsedGroups((prev) => { const next = new Set(prev); if (next.has(group.key)) next.delete(group.key); else next.add(group.key); return next; })}>
								<span className="dsham_groupArrow" aria-hidden="true"><ui.IconChevronRightOutlineMedium size={14} /></span>
								{collapsed ? <ui.IconFolderCloseMedium /> : <ui.IconFolderOpenOutlineMedium />}
								<span title={group.title}>{group.title}</span>
							</button>
						</h3>
						<div className="dsham_settingsGroupMeta">
							<span className="dsham_settingsCount">{t("archives.sessionCount", { n: group.sessions.length })}</span>
							<ArchivedGroupActions group={group} busy={busy} t={t} onArchive={isArchived ? undefined : () => requestArchive(completeIds(), group)} onRestore={() => void onBatchUnarchive(target)} onDelete={() => requestDelete({ kind: "batch", target, title: group.title, count: isArchived ? deriveArchivedBatchIds(workspaceState.archivedSessionIds, workspaceState.items, target).length : completeIds().length })} />
						</div>
					</div>
					<div className="dsham_settingsList" id={`${prefix}-group-${encodeURIComponent(group.key)}`} hidden={collapsed || undefined}>{!collapsed && rows}</div>
				</section>
			);
		};

		const runCacheRebuild = async (retry = false) => {
			if (busy || locks.current.batch || !cacheController.current || cacheController.current.snapshot().busy) return;
			locks.current.batch = true; setBusy(true);
			try { await cacheController.current.run(retry); }
			finally { locks.current.batch = false; if (navigationActive.current) setBusy(false); }
		};
		const cleanOrphans = async () => {
			if (orphanCleaning || typeof cleanOrphanSubagents !== "function") return;
			setOrphanCleaning(true); setError(null); setNotice(null);
			try {
				const res = await cleanOrphanSubagents({});
				if (res.cleanedSessionIds.length > 0 || res.skippedSessionIds.length > 0) loadOrphans();
				if (res.failures.length > 0) setError(formatBatchFailures(res.failures, t));
				else if (res.cleanedSessionIds.length > 0) setNotice(t("organizer.orphanCleanSuccess", { n: res.cleanedSessionIds.length }));
			} catch (err) { setError(errorMessage(err)); }
			finally { setOrphanCleaning(false); }
		};

		const renderOrganizer = (placement: "feedback" | "tools") => organizeBatch ? (
			<OrganizerPanel placement={placement} t={t} archived={isArchived} busy={busy || favoriteBusy || unarchivingIds.size > 0} ready={favoritesReady} days={idleDays} onDays={setIdleDays} count={idleCandidates.length} onPreview={() => { requestArchive(idleCandidates); setIdleRequest(true); }} progress={batchProgress} result={batchResult?.tab === archiveTab ? batchResult : null} onRetry={() => { const r = retryBatch.current; if (!r) return; if (r.kind === "delete") requestDelete({ kind: "batch", target: { scope: "sessions", sessionIds: r.ids }, count: r.ids.length }); else return executeBatch(r.kind, r.ids, { idle: r.idle, retry: true }); }} undoCount={undoableArchiveCount} onUndo={() => executeBatch("undo", lastArchive, { retry: true })} onReload={() => loadFavorites()} orphanCount={orphanInfo?.count ?? 0} orphanSizeBytes={orphanInfo?.totalSizeBytes ?? 0} orphanCleaning={orphanCleaning} onCleanOrphans={() => cleanOrphans()} cacheCount={cacheRepair.diagnosis.count} cacheRepair={cacheRepair} onRebuildCaches={() => runCacheRebuild()} onRetryCaches={() => runCacheRebuild(true)} onReloadCaches={async () => { try { await refreshCacheLists?.(); await cacheController.current?.load(); if ((cacheController.current?.snapshot().diagnosis.count ?? 0) === 0) cacheController.current?.dismiss(); } catch (reason) { if (navigationActive.current) setError(errorMessage(reason)); } }} onDismissCaches={() => cacheController.current?.dismiss()} />
		) : null;

		const placeholder = t(contentEnabled ? "discovery.searchPlaceholder" : isArchived ? "archives.searchPlaceholder" : "archives.searchUnarchived");
		const tabsLocked = busy || unarchivingIds.size > 0;
		const windowed = visibleSessionIds.length > archiveWindowThreshold && typeof IntersectionObserver !== "undefined" && typeof ResizeObserver !== "undefined";
		const batchScope = deleteTarget?.kind === "batch" ? deleteTarget.target.scope : null;
		const deleteDialogTitle = batchScope === "ungrouped" ? t("archives.deleteUngroupedTitle") : batchScope === "workspace" ? t("archives.deleteProjectTitle", { name: deleteTarget?.kind === "batch" ? deleteTarget.title : "" }) : batchScope === "sessions" ? t("archives.deleteSelectedTitle") : t("deleteSession.title");
		const deleteDialogDescription = deleteTarget === null ? undefined : batchScope === "ungrouped" ? t("archives.deleteUngroupedDesc", { n: deleteTarget.kind === "batch" ? deleteTarget.count : 0 }) : batchScope === "workspace" ? t("archives.deleteProjectDesc", { name: deleteTarget?.kind === "batch" ? deleteTarget.title : "", n: deleteTarget.kind === "batch" ? deleteTarget.count : 0 }) : batchScope === "sessions" ? t("archives.deleteSelectedDesc", { n: deleteTarget.kind === "batch" ? deleteTarget.count : 0 }) : t("deleteSession.desc", { name: displayTitle(deleteTarget.kind === "session" ? deleteTarget.session : {}, t) });
		const deleteConfirmLabel = batchScope === "ungrouped" ? t("archives.deleteUngroupedConfirm") : batchScope === "workspace" ? t("archives.deleteProjectConfirm") : batchScope === "sessions" ? t("archives.deleteSelectedConfirm") : t("deleteSession.title");

		return (
			<section ref={panelRef} className="dsham_settings" tabIndex={-1} aria-label={t("archives.title")} onKeyDown={(e) => {
				if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true'], dialog[open]")) return;
				if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
					const input = (e.currentTarget as HTMLElement | null)?.querySelector?.<HTMLInputElement>(`#${prefix}-search-input`);
					if (input && !input.disabled) { e.preventDefault?.(); input.focus(); input.select?.(); }
				}
			}}>
				<div className="dsham_settingsHeader">
					<div className="dsham_archiveHeading">
						<span className="dsham_archiveEmblem" aria-hidden="true"><ui.IconArchiveOutlineMedium size={22} /></span>
						<h2>{t("archives.title")}</h2>
					</div>
					<div {...({ className: tabsLocked ? "dsham_archiveTabsLocked" : undefined, ...(tabsLocked ? { inert: "" } : {}) } as HTMLAttributes<HTMLDivElement>)}>
						<ui.SegmentedTabs className="dsham_archiveTabs" label={t("archives.title")} value={isArchived ? "archived" : "unarchived"} onChange={(value: string) => {
							if (tabsLocked || value === archiveTab) return;
							const tab = value === "unarchived" ? "unarchived" : "archived";
							preview.close(); setArchiveTab(tab); setSelectedSessionIds([]); setArchiveTarget(null); setArchiveGroup(null); setError(null); setNotice(null); setProject("all"); setQuery("");
							if (tab !== "archived" && sortBy === "archived") setSortBy("updated");
						}} items={[
							{ value: "archived", id: `${prefix}-tab-archived`, panelId: `${prefix}-archive-panel`, label: <span className="dsham_tabLabel"><ui.IconArchiveOutlineMedium size={14} /><span>{t("archives.tab.archived")}</span>{isArchived && totalTabCount > 0 && <span className="dsham_tabCount">{totalTabCount}</span>}</span> },
							{ value: "unarchived", id: `${prefix}-tab-unarchived`, panelId: `${prefix}-archive-panel`, label: <span className="dsham_tabLabel"><ui.IconFolderCloseMedium size={14} /><span>{t("archives.tab.unarchived")}</span>{!isArchived && totalTabCount > 0 && <span className="dsham_tabCount">{totalTabCount}</span>}</span> },
						]} />
					</div>
				</div>
				<div id={`${prefix}-archive-panel`} role="tabpanel" aria-labelledby={`${prefix}-tab-${archiveTab}`}>
					<div className="dsham_settingsToolbar">
						<div className="dsham_settingsSearch">
							<div className="dsham_searchFieldWrap" data-searching={contentSearch.status === "loading"}>
								<ui.Input id={`${prefix}-search-input`} className="dsham_searchField" type="search" icon={<ui.IconSearchOutlineMedium size={16} />} autoComplete="off" spellCheck={false} maxLength={200} value={query} onChange={(e: { target: { value: string } }) => setQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
								{query ? <button type="button" className="dsham_clearQuery" aria-label={t("discovery.clearSearch")} onClick={(event) => {
									setQuery("");
									event.currentTarget.parentElement?.querySelector("input")?.focus();
								}}>×</button> : <kbd className="dsham_searchKbd" aria-hidden="true">/</kbd>}
							</div>
							<div className="dsham_toolbarQuickActions">
								<ui.Button id={`${prefix}-quick-favorites`} variant="outline" size="sm" className={"dsham_quickPill" + (favoritesOnly ? " is-active" : "")} aria-pressed={favoritesOnly} aria-label={t("organizer.favoritesOnly")} title={t("organizer.favoritesOnly")} disabled={busy || favoriteBusy || !favoritesReady} onClick={() => setFavoritesOnly((v) => !v)}>{StarIcon(favoritesOnly, 16)}<span>{t("organizer.favoritesOnly")}</span></ui.Button>
								<ui.Button variant="outline" size="sm" className="dsham_filterToggle" aria-controls={`${prefix}-filters`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>
									<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
										<path d="M2 5h2m4 0h6M2 11h6m4 0h2" /><circle cx="6" cy="5" r="1.7" /><circle cx="10" cy="11" r="1.7" />
									</svg>
									{t("archives.filters")}{activeFilterCount > 0 && <span className="dsham_filterCount">{activeFilterCount}</span>}
								</ui.Button>
							</div>
						</div>
						{activeChips.length > 0 && !filtersOpen && (
							<div className="dsham_activeChips" role="group" aria-label={t("archives.filters")}>
								{activeChips.map((chip) => <button key={chip.key} type="button" className="dsham_activeChip" disabled={busy} onClick={chip.onRemove} title={t("discovery.clear")}><span>{chip.label}</span><span className="dsham_activeChipClose" aria-hidden="true">×</span></button>)}
								{activeChips.length > 1 && <button type="button" className="dsham_activeChipReset" disabled={busy} onClick={resetFilters}>{t("discovery.clear")}</button>}
							</div>
						)}
						<div className="dsham_filterPanel" id={`${prefix}-filters`} hidden={!filtersOpen} role="group" aria-label={t("archives.filters")}>
							{filtersOpen && <>
								<div className="dsham_filterField"><span className="dsham_fieldLabel" aria-hidden="true">{t("archives.projectFilter")}</span><ArchiveFilterSelect id={`${prefix}-project-filter`} aria-label={t("archives.projectFilter")} value={project} options={[{ value: "all", label: t("archives.allProjects") }, ...sortedGroups.map((g) => ({ value: g.key, label: g.title }))]} onChange={setProject} /></div>
								<div className="dsham_filterField"><span className="dsham_fieldLabel" aria-hidden="true">{t("discovery.date")}</span><DiscoveryFilters t={t} from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} invalid={invalidDate} onClear={() => { setDateFrom(""); setDateTo(""); }} /></div>
								<div className="dsham_filterField"><span className="dsham_fieldLabel" aria-hidden="true">{t("discovery.scope")}</span><ArchiveFilterSelect id={`${prefix}-search-scope`} aria-label={t("discovery.scope")} value={searchScope} options={[{ value: "content", label: t("discovery.titleAndContent") }, { value: "title", label: t("discovery.titleOnly") }]} onChange={setSearchScope} /></div>
								<div className="dsham_filterField"><span className="dsham_fieldLabel" aria-hidden="true">{t("archives.sortLabel")}</span><ArchiveFilterSelect id={`${prefix}-sort-filter`} aria-label={t("archives.sortLabel")} value={sortBy} disabled={busy} options={sortOptions} onChange={setSortBy} /></div>
								<div className="dsham_filterActions">
									<label className="dsham_favoriteFilter"><input id={`${prefix}-favorite-filter`} className="dsham_checkbox" type="checkbox" checked={favoritesOnly} disabled={busy || favoriteBusy || !favoritesReady} onChange={(e) => setFavoritesOnly(e.target.checked)} />{t("organizer.favoritesOnly")}</label>
									{activeFilterCount > 0 && <ui.Button id={`${prefix}-reset-filters`} variant="ghost" size="sm" onClick={resetFilters} disabled={busy}>{t("discovery.clear")}</ui.Button>}
								</div>
							</>}
						</div>
					</div>
					<SearchStatus state={contentSearch} t={t} />
					{archiveTarget === null && error !== null && <div className="dsham_settingsError" role="alert">{error}</div>}
					{notice !== null && <div className="dsham_settingsStatus" role="status">{notice}</div>}
					{renderOrganizer("feedback")}
					{(visibleSessionIds.length > 0 || selectedSessionIds.length > 0) && (
						<ArchiveSelectionToolbar selectedCount={selectedSessionIds.length} hiddenCount={selectedSessionIds.length - selectedVisibleCount} allVisibleSelected={allVisibleSelected} selectedVisibleCount={selectedVisibleCount} visibleCount={visibleSessionIds.length} busy={busy} t={t} onToggle={(checked) => setSelectedSessionIds((cur) => toggleArchivedSelection(cur, visibleSessionIds, checked))} onClear={() => setSelectedSessionIds([])} onArchive={isArchived ? undefined : () => requestArchive([...selectedSessionIds])} onRestore={async () => { if (!selectedSessionIds.length) return; const res = await onBatchUnarchive({ scope: "sessions", sessionIds: selectedSessionIds }); if (res) { const r = new Set(res.unarchivedSessionIds); setSelectedSessionIds((cur) => cur.filter((id) => !r.has(id))); } }} onDelete={() => requestDelete({ kind: "batch", target: { scope: "sessions", sessionIds: selectedSessionIds }, count: selectedSessionIds.length })}>
							{filteredGroups.length > 1 && (
								<ui.Button id={`${prefix}-toggle-all-groups`} variant="ghost" size="sm" className="dsham_groupControl" disabled={busy} onClick={toggleAllGroups}>
									{groupActionLabel}
									{allFilteredCollapsed ? <ui.IconChevronRightOutlineMedium size={14} /> : <ui.IconChevronDownOutlineMedium size={14} />}
								</ui.Button>
							)}
						</ArchiveSelectionToolbar>
					)}
					<div className="dsham_results" key={archiveTab} aria-busy={contentSearch.status === "loading"}>
						{groups.length === 0 ? <div className="dsham_settingsEmpty">
							<span className="dsham_emptyIcon" aria-hidden="true">{isArchived ? <ui.IconArchiveOutlineMedium size={28} /> : <ui.IconFolderOpenOutlineMedium size={28} />}</span>
							<p className="dsham_emptyText">{t(isArchived ? "archives.empty" : "archives.emptyUnarchived")}</p>
					</div>
						: filteredGroups.length === 0 ? <div className="dsham_settingsEmpty">
							{!(contentSearch.status === "loading" || contentSearch.status === "error" || contentSearch.failures.length) && <>
								<span className="dsham_emptyIcon" aria-hidden="true"><ui.IconSearchOutlineMedium size={26} /></span>
								<p className="dsham_emptyText">{t("archives.emptyFiltered")}</p>
								{(activeFilterCount > 0 || Boolean(query.trim())) ? <div className="dsham_emptyActions">{sBtn({ disabled: busy, onClick: () => { setQuery(""); resetFilters(); } }, t("discovery.clear"))}</div> : null}
							</>}
						</div>
							: windowed
								? <WindowedArchiveGroups groups={filteredGroups} collapsed={collapsedGroups} renderGroup={renderGroup} renderRow={renderRow} viewState={viewState} previewId={preview.target?.session.id} hasSnippet={(id) => contentMatches.has(id)} scopeKey={JSON.stringify([archiveTab, project, sortBy, query, searchScope, favoritesOnly, dateFrom, dateTo])} />
								: filteredGroups.map((g) => renderGroup(g, collapsedGroups.has(g.key) ? null : g.sessions.map(renderRow)))}
					</div>
					{renderOrganizer("tools")}
					<SettingsModal width={900} className="dsham_modalWide" returnSessionId={preview.target?.session.id} t={t} open={preview.target !== null} onClose={preview.close} title={preview.target ? displayTitle(preview.target.session, t) : t("discovery.preview")} footer={
						<div className="dsham_previewModalFooterBar">
							{previewIndex >= 0 && visibleSessionIds.length > 1
								? <div className="dsham_previewSessionNav">
									{sBtn({ disabled: busy || previewIndex <= 0, title: `${t("discovery.prevSession")} (Alt+↑)`, "aria-label": t("discovery.prevSession"), onClick: () => stepPreview(-1) }, "←")}
									<span className="dsham_previewSessionPos">{`${previewIndex + 1} / ${visibleSessionIds.length}`}</span>
									{sBtn({ disabled: busy || previewIndex >= visibleSessionIds.length - 1, title: `${t("discovery.nextSession")} (Alt+↓)`, "aria-label": t("discovery.nextSession"), onClick: () => stepPreview(1) }, "→")}
								</div> : <span />}
							<div className="dsham_previewModalPrimaryBtns">
								{isArchived && preview.target ? mBtn({ disabled: busy, onClick: () => { if (preview.target) { const s = preview.target.session; preview.close(); return viewConversation(s, true); } } }, t("archives.restoreOpen")) : null}
								{mBtn({ variant: "primary", disabled: busy, onClick: () => { if (preview.target) { const s = preview.target.session; preview.close(); return viewConversation(s); } } }, t("discovery.openFull"))}
							</div>
						</div>
					}>
						<PreviewContent key={preview.target?.session.id} preview={preview} t={t} MarkdownText={ui.MarkdownText} exportBusy={exportBusy} onCopyMarkdown={preview.target && copyMdCb ? () => copyMdCb(preview.target!.session.id) : undefined} onExportMarkdown={preview.target && exportMdCb ? () => exportMdCb(preview.target!.session.id) : undefined} />
					</SettingsModal>
					<SettingsModal t={t} open={archiveTarget !== null} onClose={closeArchive} title={t("archives.archiveTitle", { n: archiveTarget?.length ?? 0 })} description={archiveGroup === null ? t("archives.archiveSelectedDesc") : t(archiveGroup.key === ARCHIVE_UNGROUPED_KEY ? "archives.archiveUngroupedDesc" : "archives.archiveProjectDesc", { name: archiveGroup.title, n: archiveTarget?.length ?? 0 })} footer={<>{mBtn({ disabled: busy, onClick: closeArchive }, t("cancel"))}{mBtn({ variant: "primary", disabled: busy || !archiveTarget?.length, onClick: () => performArchive(archiveTarget, idleRequest) }, t("archives.archiveSelected"))}</>}>
						{organizeBatch ? <p>{t(idleRequest ? "organizer.idleConfirm" : "organizer.manualConfirm")}</p> : null}
						{organizeBatch ? <div className="dsham_archivePreview">{(archiveTarget ?? []).map((id) => <label key={id}><SelectionCheckbox checked disabled={busy} label={displayTitle(sessions.byId[id] ?? { id }, t)} onChange={() => setArchiveTarget((cur) => (cur ?? []).filter((v) => v !== id))} />{displayTitle(sessions.byId[id] ?? { id }, t)}</label>)}</div> : null}
						{batchProgress ? <div role="status"><progress value={batchProgress.done} max={Math.max(1, batchProgress.total)} />{t("organizer.progressCount", { done: batchProgress.done, total: batchProgress.total })}</div> : null}
						{error !== null ? <div className="dsham_settingsError" role="alert">{error}</div> : null}
					</SettingsModal>
					<SettingsModal t={t} open={stopArchive !== null} onClose={() => { if (!busy) { setStopArchive(null); setError(null); } }} title={t("archiveActive.title")} description={stopArchive ? t("archiveActive.desc", { name: stopArchive.title, kinds: stopArchive.kinds }) : undefined} footer={<>{mBtn({ disabled: busy, onClick: () => { if (!busy) { setStopArchive(null); setError(null); } } }, t("cancel"))}{mBtn({ danger: true, disabled: busy, onClick: async () => {
						if (locks.current.archive || busy || !stopArchive || typeof archiveSession !== "function") return;
						locks.current.archive = true; setBusy(true); setError(null);
						try { await archiveSession(stopArchive.sessionId, { stopActivity: true }); setSelectedSessionIds((p) => p.filter((id) => id !== stopArchive.sessionId)); setArchiveTab("archived"); setNotice(t("archives.archiveSuccess", { n: 1 })); setStopArchive(null); }
						catch (reason) { setError(errorMessage(reason)); } finally { locks.current.archive = false; setBusy(false); }
					} }, t("archiveActive.confirm"))}</>}>
						{error !== null ? <div className="dsham_settingsError" role="alert">{error}</div> : null}
					</SettingsModal>
					<SettingsModal t={t} open={deleteTarget !== null} onClose={closeDelete} title={deleteDialogTitle} description={deleteDialogDescription} footer={<>{mBtn({ disabled: busy, onClick: closeDelete }, t("cancel"))}{mBtn({ danger: true, disabled: busy, onClick: () => confirmDelete() }, deleteConfirmLabel)}</>}>
						{busy ? <div role="status">{deleteTarget?.kind === "batch" ? t("archives.deleteBatchPending") : t("deleteSession.pending")}{batchProgress ? <progress value={batchProgress.done} max={Math.max(1, batchProgress.total)} aria-label={t("organizer.progress")} /> : null}{batchProgress ? t("organizer.progressCount", { done: batchProgress.done, total: batchProgress.total }) : null}</div> : null}
						{error !== null ? <div className="dsham_settingsError" role="alert">{error}</div> : null}
					</SettingsModal>
				</div>
			</section>
		);
	}

	return { ArchiveSelectionToolbar, ArchivedSessionsSection };
}
