/**
 * 零框架纯浅色 GPU 合成工作台（方案 4 · 工作区手风琴目录）。
 * - 极简单行顶栏 + 3 个下划线页签（未归档 / 已归档 / 星标收藏）
 * - 闲置整理归入「未归档」页签内部
 * - 空归档保持干净留白（无卡片、无边框占位）
 * - 勾选时底部展开全宽浅色批量栏（13.5px 清晰字号 + 32px 标准按钮，永不遮挡列表行）
 * - 540px 设置弹窗下点击会话平滑钻入全宽阅览页；840px+ 侧边栏主面板自动展开双栏分屏
 */
import type { BatchProgress, BatchResult, OrganizeKind, SearchHit, Translate } from "../shared/contracts.js";
import { errorMessage } from "../shared/contracts.js";
import { matchesQueryTokens, matchesUpdatedRange, searchArchiveBatches, validUpdatedRange } from "../shared/discovery.js";
import { formatArchiveNavigationError, openArchivedConversation, toggleRangeSelection } from "../shared/experience.js";
import { idleArchiveCandidate } from "../shared/organizer.js";
import type { ArchiveProps, ArchivedGroup, BatchTarget, ClientSession } from "../client/types.js";
import {
	activeArchiveFromMessage, activeSessionRefusal, ARCHIVE_UNGROUPED_KEY, archivedBatchTargetForGroup,
	archivedDeleteFeedback, archivedSessionIdsInGroups, deriveArchivedGroups, displayTitle,
	formatArchiveError, formatBatchFailures, formatDeleteError, formatUnarchiveError,
	pruneArchivedSelection, sortArchivedGroups, toggleArchivedSelection, unarchivedSessionIds,
} from "../client/helpers.js";
import { createDateRangeWidget } from "./date-picker.js";
import {
	ICON_ARCHIVE, ICON_CHEVRON, ICON_CLOSE, ICON_COLLAPSE, ICON_FILTER, ICON_FOLDER,
	ICON_OPEN, ICON_RESTORE, ICON_SEARCH, ICON_TRASH, ICON_WRENCH, starMarkup, svgEl,
} from "./icons.js";
import { appendHighlightedText } from "./markdown-view.js";
import { createPreviewPane } from "./preview-pane.js";
import { createGpuVirtualList } from "./virtual-list.js";

export type WorkbenchRow =
	| { kind: "group"; key: string; group: ArchivedGroup; open: boolean }
	| { kind: "session"; key: string; groupKey: string; session: ClientSession; hit?: SearchHit };

export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCompactTime(ts: number, t: Translate): string {
	if (!Number.isFinite(ts) || ts <= 0) return "";
	const now = Date.now();
	const diffMs = Math.max(0, now - ts);
	const isZh = t("locale.language") === "zh";
	const mins = Math.floor(diffMs / 60_000);
	if (mins < 1) return isZh ? "刚刚" : "now";
	if (mins < 60) return isZh ? `${mins}分钟` : `${mins}m`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return isZh ? `${hours}小时` : `${hours}h`;
	const days = Math.floor(hours / 24);
	if (days < 30) return isZh ? `${days}天` : `${days}d`;
	const d = new Date(ts);
	const mm = String(d.getMonth() + 1).padStart(2, "0");
	const dd = String(d.getDate()).padStart(2, "0");
	return d.getFullYear() === new Date(now).getFullYear() ? `${mm}-${dd}` : `${d.getFullYear()}-${mm}-${dd}`;
}

export function buildWorkbenchRows(
	groups: readonly ArchivedGroup[],
	collapsed: ReadonlySet<string>,
	hitsBySession: ReadonlyMap<string, SearchHit>,
): WorkbenchRow[] {
	const rows: WorkbenchRow[] = [];
	for (const group of groups) {
		const open = !collapsed.has(group.key);
		rows.push({ kind: "group", key: `g:${group.key}`, group, open });
		if (open) {
			for (const session of group.sessions) {
				rows.push({ kind: "session", key: `s:${session.id}`, groupKey: group.key, session, hit: hitsBySession.get(session.id) });
			}
		}
	}
	return rows;
}

export interface WorkbenchInstance {
	update(nextProps: ArchiveProps & { fromSidebar?: boolean }): void;
	destroy(): void;
}

type ActiveTab = "unarchived" | "archived" | "favorites";

type ConfirmModalState =
	| { kind: "delete-session"; session: ClientSession }
	| { kind: "delete-batch"; target: BatchTarget; title: string; desc: string; confirmLabel: string }
	| { kind: "archive-batch"; ids: string[]; title: string; desc: string; idleDays?: number }
	| { kind: "stop-archive"; session: ClientSession; kinds: string[] }
	| { kind: "maintenance" };

export function mountArchiveWorkbench(
	container: HTMLElement,
	initialProps: ArchiveProps & { fromSidebar?: boolean },
): WorkbenchInstance {
	let props = initialProps;
	const vs = props.viewState ?? {};
	const surface: "main" | "settings" = props.fromSidebar ? "main" : "settings";

	const initialArchivedCount = props.workspaceStore.getSnapshot().archivedSessionIds.length;
	let tab: ActiveTab =
		vs.archiveTab === "archived" || vs.archiveTab === "unarchived" || vs.archiveTab === "favorites"
			? vs.archiveTab
			: (initialArchivedCount > 0 ? "archived" : "unarchived");
	let query = vs.query ?? "";
	let project = vs.project ?? "";
	let sortBy = vs.sortBy ?? (tab === "archived" ? "archived" : "updated");
	let searchScope: "titleOnly" | "titleAndContent" = vs.searchScope === "titleOnly" ? "titleOnly" : "titleAndContent";
	let dateFrom = vs.dateFrom ?? "";
	let dateTo = vs.dateTo ?? "";
	let filtersOpen = vs.filtersOpen === true;
	let collapsed = new Set<string>(vs.collapsedGroups ?? []);
	let idleDays = 30;

	let selectedIds: string[] = [];
	let selectionAnchor: string | null = null;
	let createdAtById: Record<string, number> = {};
	let favoriteIds = new Set<string>();
	let favoritePending = new Set<string>();
	let favoritesLoaded = false;

	let hitsBySession = new Map<string, SearchHit>();
	let searchDone = 0;
	let searchTotal = 0;
	let searchRunning = false;
	let searchError = false;
	let searchFailures: { sessionId: string; message: string }[] = [];
	let searchAbort: AbortController | null = null;
	let searchDebounce: ReturnType<typeof setTimeout> | null = null;

	let batchBusy = false;
	let batchProgress: BatchProgress | null = null;
	let lastResult: (BatchResult & { kind: OrganizeKind }) | null = null;
	let undoBatchIds: string[] = [];
	let notice: { kind: "ok" | "warn" | "error"; text: string } | null = null;

	let orphanInfo: { count: number; totalSizeBytes: number; items: { sessionId: string; parentSessionId: string; sizeBytes: number }[] } | null = null;
	let orphanLoading = false;
	let orphanCleaning = false;

	let modal: ConfirmModalState | null = null;
	let modalCheckedIds = new Set<string>();
	let modalBusy = false;
	let modalError: string | null = null;

	let visibleGroups: ArchivedGroup[] = [];
	let flatVisibleSessionIds: string[] = [];
	let destroyed = false;

	// Root container
	const root = document.createElement("div");
	root.className = "dsham_wb";

	// 1. Minimal Single-Line Header (Scheme 4)
	const head = document.createElement("header");
	head.className = "dsham_wb_head";
	const titleEl = document.createElement("h2");
	titleEl.className = "dsham_wb_title";

	const headRight = document.createElement("div");
	headRight.className = "dsham_wb_headRight";

	const searchBox = document.createElement("div");
	searchBox.className = "dsham_wb_searchBox";
	const searchInput = document.createElement("input");
	searchInput.type = "search";
	searchInput.className = "dsham_wb_searchInput";
	searchInput.value = query;
	const kbdHint = document.createElement("kbd");
	kbdHint.className = "dsham_wb_kbd";
	kbdHint.textContent = "/";
	const clearQueryBtn = document.createElement("button");
	clearQueryBtn.type = "button";
	clearQueryBtn.className = "dsham_wb_clearBtn";
	clearQueryBtn.textContent = "×";
	clearQueryBtn.hidden = !query;
	searchBox.append(svgEl(ICON_SEARCH), searchInput, kbdHint, clearQueryBtn);

	const filterToggleBtn = document.createElement("button");
	filterToggleBtn.type = "button";
	filterToggleBtn.className = "dsham_btn is-icon is-ghost";
	const filterDot = document.createElement("span");
	filterDot.className = "dsham_dot";
	filterDot.hidden = true;
	filterToggleBtn.append(svgEl(ICON_FILTER), filterDot);

	const foldAllBtn = document.createElement("button");
	foldAllBtn.type = "button";
	foldAllBtn.className = "dsham_btn is-icon is-ghost";
	foldAllBtn.appendChild(svgEl(ICON_COLLAPSE));

	const maintBtn = document.createElement("button");
	maintBtn.type = "button";
	maintBtn.className = "dsham_btn is-icon is-ghost";
	const maintDot = document.createElement("span");
	maintDot.className = "dsham_dot";
	maintDot.hidden = true;
	maintBtn.append(svgEl(ICON_WRENCH), maintDot);

	headRight.append(searchBox, filterToggleBtn, foldAllBtn, maintBtn);
	head.append(titleEl, headRight);

	// 2. Clean 3 Underline Tabs (未归档 / 已归档 / 星标收藏)
	const tabsEl = document.createElement("div");
	tabsEl.className = "dsham_wb_tabs";
	tabsEl.setAttribute("role", "tablist");

	const makeTabBtn = (key: ActiveTab) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "dsham_wb_tab";
		btn.setAttribute("role", "tab");
		btn.dataset.tabKey = key;
		const label = document.createElement("span");
		const count = document.createElement("span");
		count.className = "dsham_wb_tabCount";
		btn.append(label, count);
		return { btn, label, count };
	};
	const unarchivedTab = makeTabBtn("unarchived");
	const archivedTab = makeTabBtn("archived");
	const favoritesTab = makeTabBtn("favorites");
	const tabIndicator = document.createElement("span");
	tabIndicator.className = "dsham_wb_tabIndicator";
	tabIndicator.setAttribute("aria-hidden", "true");
	tabsEl.append(unarchivedTab.btn, archivedTab.btn, favoritesTab.btn, tabIndicator);

	// 3. Body (Frameless Left Accordion + Drill-down / Split Preview)
	const body = document.createElement("div");
	body.className = "dsham_wb_body";
	const leftCol = document.createElement("div");
	leftCol.className = "dsham_wb_left";

	const chipsRow = document.createElement("div");
	chipsRow.className = "dsham_wb_chips";
	chipsRow.hidden = true;

	// Collapsible Filters Panel
	const filtersPanel = document.createElement("div");
	filtersPanel.className = "dsham_wb_filters";
	filtersPanel.hidden = !filtersOpen;

	const projectField = document.createElement("label");
	projectField.className = "dsham_field";
	const projectLabel = document.createElement("span");
	projectLabel.className = "dsham_field_label";
	const projectSelect = document.createElement("select");
	projectSelect.className = "dsham_select";
	projectField.append(projectLabel, projectSelect);

	const sortField = document.createElement("label");
	sortField.className = "dsham_field";
	const sortLabel = document.createElement("span");
	sortLabel.className = "dsham_field_label";
	const sortSelect = document.createElement("select");
	sortSelect.className = "dsham_select";
	sortField.append(sortLabel, sortSelect);

	const scopeField = document.createElement("div");
	scopeField.className = "dsham_field";
	const scopeLabel = document.createElement("span");
	scopeLabel.className = "dsham_field_label";
	const scopeSeg = document.createElement("div");
	scopeSeg.className = "dsham_seg";
	const scopeTitleBtn = document.createElement("button");
	scopeTitleBtn.type = "button";
	const scopeFullBtn = document.createElement("button");
	scopeFullBtn.type = "button";
	scopeSeg.append(scopeTitleBtn, scopeFullBtn);
	scopeField.append(scopeLabel, scopeSeg);

	const dateField = document.createElement("div");
	dateField.className = "dsham_field";
	const dateLabel = document.createElement("span");
	dateLabel.className = "dsham_field_label";
	const dateWidget = createDateRangeWidget({
		onRange: (from, to) => {
			dateFrom = from;
			dateTo = to;
			persistViewState();
			recomputeAndRender();
		},
	});
	dateField.append(dateLabel, dateWidget.element);
	filtersPanel.append(projectField, sortField, scopeField, dateField);

	// Idle Organizer Strip — strictly inside Unarchived tab ONLY
	const idleBar = document.createElement("div");
	idleBar.className = "dsham_wb_idle";
	const idleLeft = document.createElement("div");
	idleLeft.className = "dsham_wb_idleLeft";
	const idleLabel = document.createElement("span");
	idleLabel.className = "dsham_field_label";
	const idlePresetBtns = [7, 14, 30, 90].map((d) => {
		const b = document.createElement("button");
		b.type = "button";
		b.className = "dsham_pill";
		b.textContent = `${d}d`;
		b.dataset.days = String(d);
		b.addEventListener("click", () => { idleDays = d; idleInput.value = String(d); syncIdleBar(); });
		return b;
	});
	const idleInput = document.createElement("input");
	idleInput.type = "number";
	idleInput.className = "dsham_daysInput";
	idleInput.min = "1";
	idleInput.max = "36500";
	idleInput.value = String(idleDays);
	idleLeft.append(idleLabel, ...idlePresetBtns, idleInput);

	const idleRight = document.createElement("div");
	idleRight.style.display = "flex";
	idleRight.style.alignItems = "center";
	idleRight.style.gap = "6px";
	const idleUndoBtn = document.createElement("button");
	idleUndoBtn.type = "button";
	idleUndoBtn.className = "dsham_btn is-sm is-ghost";
	idleUndoBtn.hidden = true;
	const idlePreviewBtn = document.createElement("button");
	idlePreviewBtn.type = "button";
	idlePreviewBtn.className = "dsham_btn is-sm";
	idleRight.append(idleUndoBtn, idlePreviewBtn);
	idleBar.append(idleLeft, idleRight);

	// Status Banners
	const searchBanner = document.createElement("div");
	searchBanner.className = "dsham_banner";
	searchBanner.hidden = true;
	const noticeBanner = document.createElement("div");
	noticeBanner.className = "dsham_banner";
	noticeBanner.hidden = true;

	// Virtual List Viewport (Frameless)
	const vlistEl = document.createElement("div");
	vlistEl.className = "dsham_vlist";
	const emptyEl = document.createElement("div");
	emptyEl.className = "dsham_empty";
	emptyEl.hidden = true;
	vlistEl.appendChild(emptyEl);

	// Dedicated Full-Width Light Bottom Selection Bar (Normal readable 13.5px text & 32px buttons; hidden when 0 selected)
	const selBar = document.createElement("div");
	selBar.className = "dsham_selBar";
	selBar.hidden = true;
	const selLeft = document.createElement("div");
	selLeft.className = "dsham_selLeft";
	const selAllLabel = document.createElement("label");
	selAllLabel.className = "dsham_checkLabel";
	const selAllChk = document.createElement("input");
	selAllChk.type = "checkbox";
	selAllChk.className = "dsham_chk";
	const selAllText = document.createElement("span");
	selAllLabel.append(selAllChk, selAllText);
	const selHiddenHint = document.createElement("span");
	selHiddenHint.className = "dsham_selHint";
	selHiddenHint.hidden = true;
	selLeft.append(selAllLabel, selHiddenHint);
	const selRight = document.createElement("div");
	selRight.className = "dsham_selRight";
	selBar.append(selLeft, selRight);

	leftCol.append(head, tabsEl, chipsRow, filtersPanel, idleBar, searchBanner, noticeBanner, vlistEl, selBar);

	// Right Preview / Drill-down Pane
	const previewPane = createPreviewPane(props.t, {
		loadPreview: (input, archived) => {
			if (archived) return props.previewArchivedSession(input);
			if (typeof props.previewSession === "function") return props.previewSession(input);
			return props.previewArchivedSession(input);
		},
		exportMarkdown: props.exportSessionMarkdown ? (sessionId) => props.exportSessionMarkdown!({ sessionId }) : undefined,
		openSession: async (sessionId, restore) => {
			try {
				await openArchivedConversation(
					{
						prepare: (id) => props.focusSessionWorkspace?.(id),
						restore: (id) => props.unarchiveSession(id),
						open: (id) => props.openConversation(id),
					},
					sessionId,
					restore,
					() => !destroyed,
				);
				props.close?.();
			} catch (err) {
				setNotice("error", formatArchiveNavigationError(err, props.t));
			}
		},
		onNavigate: (delta) => {
			const cur = previewPane.getSessionId();
			if (!cur) return;
			const idx = flatVisibleSessionIds.indexOf(cur);
			if (idx < 0) return;
			const targetId = flatVisibleSessionIds[idx + delta];
			if (targetId) openSessionPreview(targetId);
		},
		onClose: () => { vlist.refreshVisible(); },
		onToast: (text, tone) => setNotice(tone === "danger" ? "error" : "ok", text),
	});

	body.append(leftCol, previewPane.element);

	// Modal Dialog Overlay
	const dlgOverlay = document.createElement("div");
	dlgOverlay.className = "dsham_dlgOverlay";
	dlgOverlay.hidden = true;
	const dlgBox = document.createElement("div");
	dlgBox.className = "dsham_dlg";
	dlgBox.setAttribute("role", "dialog");
	dlgBox.setAttribute("aria-modal", "true");
	dlgOverlay.appendChild(dlgBox);

	root.append(body, dlgOverlay);
	container.replaceChildren(root);

	const persistViewState = () => {
		if (!props.viewState) return;
		props.viewState.archiveTab = tab;
		props.viewState.query = query;
		props.viewState.project = project;
		props.viewState.sortBy = sortBy;
		props.viewState.searchScope = searchScope;
		props.viewState.dateFrom = dateFrom;
		props.viewState.dateTo = dateTo;
		props.viewState.filtersOpen = filtersOpen;
		props.viewState.collapsedGroups = new Set(collapsed);
	};

	const setNotice = (kind: "ok" | "warn" | "error", text: string) => {
		notice = { kind, text };
		renderNoticeBanner();
	};

	const getSnapshots = () => {
		const ws = props.workspaceStore.getSnapshot();
		const sess = props.sessionStore.getSnapshot();
		return { ws, sess };
	};

	const getTabBaseSessionIds = (which: ActiveTab) => {
		const { ws, sess } = getSnapshots();
		if (which === "archived") {
			return ws.archivedSessionIds.filter((id) => { const s = sess.byId[id]; return s && s.origin !== "subagent"; });
		}
		if (which === "unarchived") {
			return unarchivedSessionIds(sess.byId, ws.archivedSessionIds);
		}
		// favorites: all non-subagent, non-blank favorited sessions across archived & active
		return [...favoriteIds].filter((id) => {
			const s = sess.byId[id];
			return Boolean(s && s.origin !== "subagent" && !s.blank);
		});
	};

	const getIdleCandidateSessions = (): ClientSession[] => {
		if (tab !== "unarchived") return [];
		const { sess } = getSnapshots();
		const visibleSessions = visibleGroups.flatMap((g) => g.sessions);
		return visibleSessions.filter((s) =>
			idleArchiveCandidate(s, { days: idleDays, favorites: favoriteIds, currentId: sess.current }),
		);
	};

	const openSessionPreview = (sessionId: string) => {
		const { ws, sess } = getSnapshots();
		const s = sess.byId[sessionId];
		if (!s) return;
		const idx = flatVisibleSessionIds.indexOf(sessionId);
		const isArchived = ws.archivedSessionIds.includes(sessionId);
		previewPane.open(
			{ id: sessionId, title: displayTitle(s, props.t), archived: isArchived },
			query,
			{ hasPrev: idx > 0, hasNext: idx >= 0 && idx < flatVisibleSessionIds.length - 1 },
		);
		vlist.refreshVisible();
	};

	const toggleFavorite = async (sessionId: string) => {
		if (favoritePending.has(sessionId)) return;
		const next = !favoriteIds.has(sessionId);
		favoritePending.add(sessionId);
		if (next) favoriteIds.add(sessionId); else favoriteIds.delete(sessionId);
		recomputeAndRender();
		try {
			if (props.favoriteSync) {
				await props.favoriteSync.adopt([...favoriteIds]);
			}
			const res = await props.setSessionFavorite({ sessionId, favorite: next });
			favoriteIds = new Set(res.favoriteSessionIds);
			props.favoriteSync?.adopt(res.favoriteSessionIds);
		} catch (err) {
			if (next) favoriteIds.delete(sessionId); else favoriteIds.add(sessionId);
			setNotice("error", errorMessage(err));
		} finally {
			favoritePending.delete(sessionId);
			recomputeAndRender();
		}
	};

	const positionTabIndicator = () => {
		const activeBtn = tab === "unarchived" ? unarchivedTab.btn : tab === "archived" ? archivedTab.btn : favoritesTab.btn;
		const w = activeBtn.offsetWidth;
		const x = activeBtn.offsetLeft;
		if (w > 0) {
			tabIndicator.style.width = `${w}px`;
			tabIndicator.style.transform = `translate3d(${x}px,0,0)`;
		}
	};

	const vlist = createGpuVirtualList<WorkbenchRow>({
		viewport: vlistEl,
		getKey: (row) => row.key,
		getHeight: (row) => (row.kind === "group" ? 38 : row.hit?.snippet ? 58 : 40),
		onScrollTop: (top) => {
			if (!props.viewState) return;
			props.viewState.scrollPositions ??= {};
			props.viewState.scrollPositions[surface] = { scope: tab, top };
		},
		renderRow: (row, existing) => {
			if (row.kind === "group") {
				const el = existing ?? document.createElement("div");
				el.className = "dsham_vrow dsham_vgroup";
				el.dataset.open = String(row.open);
				el.replaceChildren();

				const toggle = document.createElement("button");
				toggle.type = "button";
				toggle.className = "dsham_vgroup_toggle";
				toggle.setAttribute("aria-expanded", String(row.open));
				const chev = svgEl(ICON_CHEVRON, "dsham_vgroup_chev");
				const folder = svgEl(ICON_FOLDER, "dsham_vgroup_folder");
				const title = document.createElement("span");
				title.className = "dsham_vgroup_title";
				title.textContent = row.group.title;
				const cnt = document.createElement("span");
				cnt.className = "dsham_vgroup_cnt";
				cnt.textContent = String(row.group.sessions.length);
				toggle.append(chev, folder, title, cnt);
				toggle.addEventListener("click", () => {
					if (collapsed.has(row.group.key)) collapsed.delete(row.group.key);
					else collapsed.add(row.group.key);
					persistViewState();
					renderVirtualRows();
				});

				const acts = document.createElement("div");
				acts.className = "dsham_vgroup_acts";

				const selGroupBtn = document.createElement("button");
				selGroupBtn.type = "button";
				selGroupBtn.className = "dsham_textAct";
				selGroupBtn.textContent = props.t("archives.selectGroup");
				selGroupBtn.addEventListener("click", (ev) => {
					ev.stopPropagation();
					const ids = row.group.sessions.map((s) => s.id);
					const allIn = ids.every((id) => selectedIds.includes(id));
					selectedIds = toggleArchivedSelection(selectedIds, ids, !allIn);
					syncSelectionBar();
					vlist.refreshVisible();
				});
				acts.appendChild(selGroupBtn);

				if (tab === "archived") {
					const restoreAll = document.createElement("button");
					restoreAll.type = "button";
					restoreAll.className = "dsham_textAct";
					restoreAll.textContent = props.t("archives.restoreGroupShort");
					restoreAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.restoreUngrouped") : props.t("archives.restoreProject");
					restoreAll.addEventListener("click", (ev) => { ev.stopPropagation(); void runBatchRestore(archivedBatchTargetForGroup(row.group.key)); });

					const delAll = document.createElement("button");
					delAll.type = "button";
					delAll.className = "dsham_textAct is-danger";
					delAll.textContent = props.t("archives.deleteSelectionShort");
					delAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.deleteUngrouped") : props.t("archives.deleteProject");
					delAll.addEventListener("click", (ev) => {
						ev.stopPropagation();
						const isUngrouped = row.group.key === ARCHIVE_UNGROUPED_KEY;
						openModal({
							kind: "delete-batch",
							target: archivedBatchTargetForGroup(row.group.key),
							title: isUngrouped ? props.t("archives.deleteUngroupedTitle") : props.t("archives.deleteProjectTitle", { name: row.group.title }),
							desc: isUngrouped
								? props.t("archives.deleteUngroupedDesc", { n: row.group.sessions.length })
								: props.t("archives.deleteProjectDesc", { name: row.group.title, n: row.group.sessions.length }),
							confirmLabel: isUngrouped ? props.t("archives.deleteUngroupedConfirm") : props.t("archives.deleteProjectConfirm"),
						});
					});
					acts.append(restoreAll, delAll);
				} else if (tab === "unarchived") {
					const archAll = document.createElement("button");
					archAll.type = "button";
					archAll.className = "dsham_textAct";
					archAll.textContent = props.t("archives.archiveGroupShort");
					archAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.archiveUngrouped") : props.t("archives.archiveProject");
					archAll.addEventListener("click", (ev) => {
						ev.stopPropagation();
						const ids = row.group.sessions.map((s) => s.id);
						const isUngrouped = row.group.key === ARCHIVE_UNGROUPED_KEY;
						openModal({
							kind: "archive-batch",
							ids,
							title: props.t("archives.archiveTitle", { n: ids.length }),
							desc: isUngrouped
								? props.t("archives.archiveUngroupedDesc", { n: ids.length })
								: props.t("archives.archiveProjectDesc", { name: row.group.title, n: ids.length }),
						});
					});
					acts.appendChild(archAll);
				}

				el.append(toggle, acts);
				return el;
			}

			// Session row (Sidebar-style indented)
			const { session, hit } = row;
			const { ws } = getSnapshots();
			const isArchived = ws.archivedSessionIds.includes(session.id);
			const el = existing ?? document.createElement("div");
			el.className = "dsham_vrow dsham_srow";
			const isSelected = selectedIds.includes(session.id);
			const isActive = previewPane.getSessionId() === session.id;
			const isFav = favoriteIds.has(session.id);
			el.dataset.active = String(isActive);
			el.dataset.checked = String(isSelected);
			el.dataset.sessionId = session.id;
			el.replaceChildren();

			const chk = document.createElement("input");
			chk.type = "checkbox";
			chk.className = "dsham_srow_chk";
			chk.checked = isSelected;
			chk.setAttribute("aria-label", props.t("archives.selectSession", { name: displayTitle(session, props.t) }));
			chk.addEventListener("click", (ev) => {
				ev.stopPropagation();
				const checked = chk.checked;
				selectedIds = toggleRangeSelection(selectedIds, flatVisibleSessionIds, selectionAnchor, session.id, checked, ev.shiftKey);
				selectionAnchor = session.id;
				syncSelectionBar();
				vlist.refreshVisible();
			});

			const main = document.createElement("div");
			main.className = "dsham_srow_body";
			const top = document.createElement("div");
			top.className = "dsham_srow_top";
			const titleSpan = document.createElement("span");
			titleSpan.className = "dsham_srow_title";
			const titleText = displayTitle(session, props.t);
			titleSpan.title = titleText;
			appendHighlightedText(titleSpan, titleText, query);
			top.appendChild(titleSpan);
			if (hit?.hitCount) {
				const hb = document.createElement("span");
				hb.className = "dsham_srow_hit";
				hb.textContent = props.t("discovery.hitCount", { n: hit.hitCount });
				top.appendChild(hb);
			}
			main.appendChild(top);

			if (hit?.snippet) {
				const snip = document.createElement("div");
				snip.className = "dsham_srow_snip";
				appendHighlightedText(snip, hit.snippet, query);
				main.appendChild(snip);
			}

			const acts = document.createElement("div");
			acts.className = "dsham_srow_acts";

			const starBtn = document.createElement("button");
			starBtn.type = "button";
			starBtn.className = `dsham_starBtn${isFav ? " is-fav" : ""}`;
			starBtn.innerHTML = starMarkup(isFav, 14);
			starBtn.title = props.t(isFav ? "organizer.unfavorite" : "organizer.favorite");
			starBtn.setAttribute("aria-pressed", String(isFav));
			starBtn.addEventListener("click", (ev) => { ev.stopPropagation(); void toggleFavorite(session.id); });

			const openBtn = document.createElement("button");
			openBtn.type = "button";
			openBtn.className = "dsham_btn is-sm is-icon is-ghost";
			openBtn.title = props.t("archives.openSession");
			openBtn.appendChild(svgEl(ICON_OPEN));
			openBtn.addEventListener("click", (ev) => {
				ev.stopPropagation();
				void openArchivedConversation(
					{ prepare: (id) => props.focusSessionWorkspace?.(id), restore: (id) => props.unarchiveSession(id), open: (id) => props.openConversation(id) },
					session.id,
					false,
					() => !destroyed,
				).then(() => props.close?.()).catch((err) => setNotice("error", formatArchiveNavigationError(err, props.t)));
			});
			acts.append(starBtn, openBtn);

			if (isArchived) {
				const restBtn = document.createElement("button");
				restBtn.type = "button";
				restBtn.className = "dsham_btn is-sm is-icon is-ghost";
				restBtn.title = props.t("archives.restore");
				restBtn.appendChild(svgEl(ICON_RESTORE));
				restBtn.addEventListener("click", (ev) => {
					ev.stopPropagation();
					void props.unarchiveSession(session.id)
						.then(() => { setNotice("ok", props.t("archives.restoreSuccess", { n: 1 })); recomputeAndRender(); })
						.catch((err) => setNotice("error", formatUnarchiveError(err, props.t)));
				});
				const delBtn = document.createElement("button");
				delBtn.type = "button";
				delBtn.className = "dsham_btn is-sm is-icon is-ghost";
				delBtn.title = props.t("deleteSession.title");
				delBtn.appendChild(svgEl(ICON_TRASH));
				delBtn.addEventListener("click", (ev) => { ev.stopPropagation(); openModal({ kind: "delete-session", session }); });
				acts.append(restBtn, delBtn);
			} else {
				const archBtn = document.createElement("button");
				archBtn.type = "button";
				archBtn.className = "dsham_btn is-sm is-icon is-ghost";
				archBtn.title = props.t("archives.archiveSelected");
				archBtn.appendChild(svgEl(ICON_ARCHIVE));
				archBtn.addEventListener("click", (ev) => { ev.stopPropagation(); void archiveSingleSession(session); });
				acts.appendChild(archBtn);
			}

			const timeSpan = document.createElement("span");
			timeSpan.className = "dsham_srow_time";
			const ts = sortBy === "created" ? (createdAtById[session.id] ?? Number(session.createdAt) ?? session.updatedAt) : session.updatedAt;
			if (Number.isFinite(ts)) timeSpan.textContent = formatCompactTime(Number(ts), props.t);

			el.onclick = () => openSessionPreview(session.id);
			if (isFav && tab !== "favorites") {
				const pinnedStar = document.createElement("span");
				pinnedStar.className = "dsham_srow_starPinned";
				pinnedStar.innerHTML = starMarkup(true, 13);
				el.append(chk, main, pinnedStar, acts, timeSpan);
			} else {
				el.append(chk, main, acts, timeSpan);
			}
			return el;
		},
	});

	const archiveSingleSession = async (session: ClientSession) => {
		try {
			if (props.archiveSession) await props.archiveSession(session.id);
			else {
				const res = await props.archiveSessions([session.id]);
				if (res.failures?.length) throw new Error(res.failures[0].message);
			}
			undoBatchIds = [session.id];
			setNotice("ok", props.t("archives.archiveSuccess", { n: 1 }));
			recomputeAndRender();
		} catch (err) {
			const active = activeSessionRefusal(err) ?? activeArchiveFromMessage(session.id, errorMessage(err));
			if (active && props.archiveSession) openModal({ kind: "stop-archive", session, kinds: active.kinds });
			else setNotice("error", formatArchiveError(err, props.t));
		}
	};

	const runBatchRestore = async (target: BatchTarget) => {
		if (batchBusy) return;
		batchBusy = true;
		renderNoticeBanner();
		try {
			const res = await props.unarchiveSessions(target);
			if (res.failures?.length) setNotice("error", props.t("archives.restoreBatchFailed", { detail: formatBatchFailures(res.failures, props.t, formatUnarchiveError) }));
			else setNotice("ok", props.t("archives.restoreSuccess", { n: res.unarchivedSessionIds.length }));
			selectedIds = [];
			recomputeAndRender();
		} catch (err) {
			setNotice("error", props.t("archives.restoreBatchFailed", { detail: errorMessage(err) }));
		} finally {
			batchBusy = false;
			renderNoticeBanner();
		}
	};

	const runOrganizerBatch = async (kind: OrganizeKind, ids: string[], idle?: number) => {
		if (batchBusy || !ids.length) return;
		batchBusy = true;
		batchProgress = { total: ids.length, done: 0, succeeded: 0, skipped: 0, failed: 0 };
		lastResult = null;
		renderNoticeBanner();
		try {
			let res: BatchResult;
			if (props.organizeBatch) {
				res = await props.organizeBatch(kind, ids, {
					idleDays: idle,
					onProgress: (p) => { batchProgress = p; renderNoticeBanner(); },
				});
			} else if (kind === "archive") {
				const out = await props.archiveSessions(ids);
				const failures = out.failures ?? [];
				res = { requested: ids, succeeded: out.archivedSessionIdsAdded, skipped: [], failures, remaining: failures.map((f) => f.sessionId), refreshError: null };
			} else {
				const out = await props.unarchiveSessions({ scope: "sessions", sessionIds: ids });
				const failures = out.failures ?? [];
				res = { requested: ids, succeeded: out.unarchivedSessionIds, skipped: [], failures, remaining: failures.map((f) => f.sessionId), refreshError: null };
			}
			lastResult = { ...res, kind };
			if (kind === "archive") undoBatchIds = res.succeeded.slice();
			else if (kind === "undo") undoBatchIds = [];
			selectedIds = selectedIds.filter((id) => !res.succeeded.includes(id));
			recomputeAndRender();
		} catch (err) {
			setNotice("error", errorMessage(err));
		} finally {
			batchBusy = false;
			batchProgress = null;
			renderNoticeBanner();
		}
	};

	const triggerContentSearch = () => {
		searchAbort?.abort();
		searchAbort = null;
		const trimmed = query.trim();
		const callSearch = tab === "archived"
			? (props.searchArchivedContent ?? props.searchSessionContent)
			: props.searchSessionContent;
		if (!trimmed || searchScope !== "titleAndContent" || typeof callSearch !== "function") {
			hitsBySession.clear();
			searchRunning = false;
			searchDone = 0;
			searchTotal = 0;
			searchError = false;
			searchFailures = [];
			renderSearchBanner();
			return;
		}
		const targetIds = getTabBaseSessionIds(tab);
		if (!targetIds.length) {
			hitsBySession.clear();
			searchRunning = false;
			renderSearchBanner();
			return;
		}
		const ctrl = new AbortController();
		searchAbort = ctrl;
		searchRunning = true;
		searchDone = 0;
		searchTotal = targetIds.length;
		searchError = false;
		searchFailures = [];
		hitsBySession.clear();
		renderSearchBanner();

		void searchArchiveBatches(targetIds, trimmed, callSearch, {
			signal: ctrl.signal,
			onProgress: (p) => {
				if (ctrl.signal.aborted || destroyed) return;
				searchDone = p.done;
				searchTotal = p.total;
				hitsBySession = new Map(p.items.map((item) => [item.sessionId, item]));
				searchFailures = p.failures;
				renderSearchBanner();
				recomputeGroupsAndRows();
			},
		}).then((final) => {
			if (ctrl.signal.aborted || destroyed) return;
			searchRunning = false;
			searchDone = targetIds.length;
			hitsBySession = new Map(final.items.map((item) => [item.sessionId, item]));
			searchFailures = final.failures;
			renderSearchBanner();
			recomputeGroupsAndRows();
		}).catch(() => {
			if (ctrl.signal.aborted || destroyed) return;
			searchRunning = false;
			searchError = true;
			renderSearchBanner();
		});
	};

	const scheduleSearch = () => {
		if (searchDebounce) clearTimeout(searchDebounce);
		searchDebounce = setTimeout(() => { searchDebounce = null; triggerContentSearch(); }, 180);
	};

	const renderHeader = () => {
		titleEl.textContent = props.t("archives.title");
		unarchivedTab.btn.setAttribute("aria-selected", String(tab === "unarchived"));
		archivedTab.btn.setAttribute("aria-selected", String(tab === "archived"));
		favoritesTab.btn.setAttribute("aria-selected", String(tab === "favorites"));

		unarchivedTab.label.textContent = props.t("archives.tab.unarchived");
		archivedTab.label.textContent = props.t("archives.tab.archived");
		favoritesTab.label.textContent = props.t("archives.tab.favorites");

		unarchivedTab.count.textContent = String(getTabBaseSessionIds("unarchived").length);
		archivedTab.count.textContent = String(getTabBaseSessionIds("archived").length);
		favoritesTab.count.textContent = String(getTabBaseSessionIds("favorites").length);

		maintBtn.title = props.t("organizer.tools");
		maintBtn.hidden = !props.diagnoseOrphanSubagents;
		maintDot.hidden = !(orphanInfo && orphanInfo.count > 0);

		if (typeof requestAnimationFrame === "function") requestAnimationFrame(positionTabIndicator);
		else positionTabIndicator();
	};

	const renderControls = () => {
		searchInput.placeholder = tab === "archived"
			? props.t("archives.searchPlaceholder")
			: tab === "unarchived"
				? props.t("archives.searchUnarchived")
				: props.t("discovery.searchPlaceholder");
		clearQueryBtn.hidden = !query;
		clearQueryBtn.setAttribute("aria-label", props.t("discovery.clearSearch"));
		kbdHint.hidden = Boolean(query);

		const activeFilterCount = (project ? 1 : 0) + (dateFrom || dateTo ? 1 : 0) + (searchScope === "titleOnly" ? 1 : 0);
		filterToggleBtn.title = props.t("archives.filters");
		filterDot.hidden = activeFilterCount === 0;
		filterToggleBtn.classList.toggle("is-active", filtersOpen || activeFilterCount > 0);
		filterToggleBtn.setAttribute("aria-expanded", String(filtersOpen));

		const allCollapsed = visibleGroups.length > 0 && visibleGroups.every((g) => collapsed.has(g.key));
		foldAllBtn.title = props.t(allCollapsed ? "archives.expandAll" : "archives.collapseAll");
		foldAllBtn.hidden = visibleGroups.length <= 1;

		filtersPanel.hidden = !filtersOpen;
		projectLabel.textContent = props.t("archives.projectFilter");
		sortLabel.textContent = props.t("archives.sortLabel");
		scopeLabel.textContent = props.t("discovery.scope");
		dateLabel.textContent = props.t("discovery.timeRange");
		scopeTitleBtn.textContent = props.t("discovery.titleOnly");
		scopeTitleBtn.classList.toggle("is-on", searchScope === "titleOnly");
		scopeFullBtn.textContent = props.t("discovery.titleAndContent");
		scopeFullBtn.classList.toggle("is-on", searchScope === "titleAndContent");

		const { ws } = getSnapshots();
		projectSelect.replaceChildren();
		const allOpt = document.createElement("option");
		allOpt.value = "";
		allOpt.textContent = props.t("archives.allProjects");
		projectSelect.appendChild(allOpt);
		for (const item of ws.items) {
			const opt = document.createElement("option");
			opt.value = item.workspaceId;
			opt.textContent = item.title || item.path || item.workspaceId;
			projectSelect.appendChild(opt);
		}
		const ungOpt = document.createElement("option");
		ungOpt.value = ARCHIVE_UNGROUPED_KEY;
		ungOpt.textContent = props.t("group.ungrouped");
		projectSelect.appendChild(ungOpt);
		projectSelect.value = project;

		sortSelect.replaceChildren();
		const sortOpts: [string, string][] = tab === "archived"
			? [["archived", "archives.sortArchived"], ["updated", "archives.sortUpdated"], ["created", "archives.sortCreated"], ["alphabetical", "archives.sortAlphabetical"]]
			: [["updated", "archives.sortUpdated"], ["created", "archives.sortCreated"], ["alphabetical", "archives.sortAlphabetical"]];
		for (const [val, key] of sortOpts) {
			const opt = document.createElement("option");
			opt.value = val;
			opt.textContent = props.t(key);
			sortSelect.appendChild(opt);
		}
		if (!sortOpts.some(([v]) => v === sortBy)) sortBy = sortOpts[0][0];
		sortSelect.value = sortBy;

		dateWidget.sync({ from: dateFrom, to: dateTo, t: props.t });

		chipsRow.replaceChildren();
		if (!filtersOpen && activeFilterCount > 0) {
			const addChip = (label: string, onRemove: () => void) => {
				const b = document.createElement("button");
				b.type = "button";
				b.className = "dsham_chip";
				const txt = document.createElement("span");
				txt.textContent = label;
				const x = document.createElement("span");
				x.textContent = "×";
				b.append(txt, x);
				b.addEventListener("click", () => { onRemove(); persistViewState(); recomputeAndRender(); });
				chipsRow.appendChild(b);
			};
			if (project) {
				const title = project === ARCHIVE_UNGROUPED_KEY
					? props.t("group.ungrouped")
					: ws.items.find((w) => w.workspaceId === project)?.title ?? project;
				addChip(title, () => { project = ""; });
			}
			if (searchScope === "titleOnly") addChip(props.t("discovery.titleOnly"), () => { searchScope = "titleAndContent"; triggerContentSearch(); });
			if (dateFrom || dateTo) addChip(`${dateFrom || "…"} ~ ${dateTo || "…"}`, () => { dateFrom = ""; dateTo = ""; });
			const clearAll = document.createElement("button");
			clearAll.type = "button";
			clearAll.className = "dsham_chip_clear";
			clearAll.textContent = props.t("discovery.clear");
			clearAll.addEventListener("click", () => {
				project = ""; dateFrom = ""; dateTo = ""; searchScope = "titleAndContent";
				persistViewState(); recomputeAndRender(); triggerContentSearch();
			});
			chipsRow.appendChild(clearAll);
			chipsRow.hidden = false;
		} else {
			chipsRow.hidden = true;
		}
		syncIdleBar();
	};

	const syncIdleBar = () => {
		// 闲置整理严格归入「未归档」页签内部
		const baseUnarchived = getTabBaseSessionIds("unarchived").length;
		idleBar.hidden = tab !== "unarchived" || (baseUnarchived === 0 && undoBatchIds.length === 0);
		if (idleBar.hidden) return;
		idleLabel.textContent = props.t("organizer.idleDays");
		for (const btn of idlePresetBtns) btn.classList.toggle("is-on", Number(btn.dataset.days) === idleDays);
		const candidates = getIdleCandidateSessions();
		idlePreviewBtn.textContent = props.t("archives.idleOrganize", { n: candidates.length });
		idlePreviewBtn.disabled = batchBusy || candidates.length === 0;
		idleUndoBtn.hidden = undoBatchIds.length === 0;
		idleUndoBtn.textContent = props.t("organizer.undo", { n: undoBatchIds.length });
		idleUndoBtn.disabled = batchBusy;
	};

	const renderSearchBanner = () => {
		searchBanner.replaceChildren();
		const dateValid = validUpdatedRange(dateFrom, dateTo);
		if ((dateFrom || dateTo) && !dateValid) {
			searchBanner.hidden = false;
			searchBanner.className = "dsham_banner is-error";
			searchBanner.textContent = props.t("discovery.invalidDate");
			return;
		}
		if (!searchRunning && !searchError && searchFailures.length === 0) {
			searchBanner.hidden = true;
			return;
		}
		searchBanner.hidden = false;
		searchBanner.className = searchError ? "dsham_banner is-error" : searchFailures.length ? "dsham_banner is-warn" : "dsham_banner";
		const msg = document.createElement("span");
		msg.textContent = searchRunning
			? props.t("discovery.searching", { done: searchDone, total: searchTotal })
			: searchError
				? props.t("discovery.searchError")
				: props.t("discovery.failed", { n: searchFailures.length });
		searchBanner.appendChild(msg);
		if (!searchRunning && (searchError || searchFailures.length > 0)) {
			const retryBtn = document.createElement("button");
			retryBtn.type = "button";
			retryBtn.className = "dsham_btn is-sm";
			retryBtn.textContent = props.t("discovery.retry");
			retryBtn.addEventListener("click", triggerContentSearch);
			searchBanner.appendChild(retryBtn);
		}
		if (searchRunning && searchTotal > 0) {
			const track = document.createElement("div");
			track.className = "dsham_progressTrack";
			const fill = document.createElement("div");
			fill.className = "dsham_progressFill";
			fill.style.transform = `scaleX(${Math.min(1, searchDone / searchTotal)})`;
			track.appendChild(fill);
			searchBanner.appendChild(track);
		}
	};

	const renderNoticeBanner = () => {
		noticeBanner.replaceChildren();
		if (batchProgress) {
			noticeBanner.hidden = false;
			noticeBanner.className = "dsham_banner";
			const msg = document.createElement("span");
			msg.textContent = props.t("organizer.progressCount", { done: batchProgress.done, total: batchProgress.total });
			const track = document.createElement("div");
			track.className = "dsham_progressTrack";
			const fill = document.createElement("div");
			fill.className = "dsham_progressFill";
			fill.style.transform = `scaleX(${batchProgress.total > 0 ? batchProgress.done / batchProgress.total : 0})`;
			track.appendChild(fill);
			noticeBanner.append(msg, track);
			return;
		}
		if (lastResult) {
			noticeBanner.hidden = false;
			noticeBanner.className = lastResult.failures.length ? "dsham_banner is-warn" : "dsham_banner is-ok";
			const msg = document.createElement("span");
			msg.textContent = props.t("organizer.result", {
				succeeded: lastResult.succeeded.length,
				skipped: lastResult.skipped.length,
				failed: lastResult.failures.length,
			});
			const right = document.createElement("div");
			right.style.display = "flex";
			right.style.gap = "6px";
			if (lastResult.remaining.length > 0) {
				const retry = document.createElement("button");
				retry.type = "button";
				retry.className = "dsham_btn is-sm";
				retry.textContent = props.t("organizer.retry", { n: lastResult.remaining.length });
				retry.addEventListener("click", () => { if (lastResult) void runOrganizerBatch(lastResult.kind, lastResult.remaining); });
				right.appendChild(retry);
			}
			const dismiss = document.createElement("button");
			dismiss.type = "button";
			dismiss.className = "dsham_btn is-sm is-icon is-ghost";
			dismiss.appendChild(svgEl(ICON_CLOSE));
			dismiss.addEventListener("click", () => { lastResult = null; renderNoticeBanner(); });
			right.appendChild(dismiss);
			noticeBanner.append(msg, right);
			return;
		}
		if (notice) {
			noticeBanner.hidden = false;
			noticeBanner.className = `dsham_banner is-${notice.kind}`;
			const msg = document.createElement("span");
			msg.textContent = notice.text;
			const close = document.createElement("button");
			close.type = "button";
			close.className = "dsham_btn is-sm is-icon is-ghost";
			close.appendChild(svgEl(ICON_CLOSE));
			close.addEventListener("click", () => { notice = null; renderNoticeBanner(); });
			noticeBanner.append(msg, close);
			return;
		}
		noticeBanner.hidden = true;
	};

	const syncSelectionBar = () => {
		const validIds = getTabBaseSessionIds(tab);
		selectedIds = pruneArchivedSelection(selectedIds, validIds);
		const selectedSet = new Set(selectedIds);
		const visibleSelected = flatVisibleSessionIds.filter((id) => selectedSet.has(id)).length;
		const hiddenCount = Math.max(0, selectedIds.length - visibleSelected);

		root.dataset.selecting = String(selectedIds.length > 0);
		selBar.hidden = selectedIds.length === 0;
		if (selBar.hidden) return;

		selAllChk.disabled = batchBusy || flatVisibleSessionIds.length === 0;
		selAllChk.checked = flatVisibleSessionIds.length > 0 && visibleSelected === flatVisibleSessionIds.length;
		selAllChk.indeterminate = visibleSelected > 0 && visibleSelected < flatVisibleSessionIds.length;
		selAllText.textContent = props.t("archives.selectedCount", { n: selectedIds.length });
		selHiddenHint.hidden = hiddenCount === 0;
		selHiddenHint.textContent = hiddenCount > 0 ? props.t("archives.selectionHiddenHint", { hidden: hiddenCount }) : "";

		selRight.replaceChildren();
		if (tab === "archived") {
			const restoreBtn = document.createElement("button");
			restoreBtn.type = "button";
			restoreBtn.className = "dsham_btn is-primary";
			restoreBtn.disabled = batchBusy;
			restoreBtn.textContent = props.t("archives.restore");
			restoreBtn.addEventListener("click", () => void runBatchRestore({ scope: "sessions", sessionIds: selectedIds }));

			const delBtn = document.createElement("button");
			delBtn.type = "button";
			delBtn.className = "dsham_btn is-danger";
			delBtn.disabled = batchBusy;
			delBtn.textContent = props.t("archives.deleteSelectionShort");
			delBtn.addEventListener("click", () => openModal({
				kind: "delete-batch",
				target: { scope: "sessions", sessionIds: selectedIds },
				title: props.t("archives.deleteSelectedTitle"),
				desc: props.t("archives.deleteSelectedDesc", { n: selectedIds.length }),
				confirmLabel: props.t("archives.deleteSelectedConfirm"),
			}));
			selRight.append(restoreBtn, delBtn);
		} else if (tab === "unarchived") {
			const archBtn = document.createElement("button");
			archBtn.type = "button";
			archBtn.className = "dsham_btn is-primary";
			archBtn.disabled = batchBusy;
			archBtn.textContent = props.t("archives.archiveSelected");
			archBtn.addEventListener("click", () => openModal({
				kind: "archive-batch",
				ids: selectedIds,
				title: props.t("archives.archiveTitle", { n: selectedIds.length }),
				desc: props.t("archives.archiveSelectedDesc"),
			}));
			selRight.appendChild(archBtn);
		} else {
			const unfavBtn = document.createElement("button");
			unfavBtn.type = "button";
			unfavBtn.className = "dsham_btn";
			unfavBtn.disabled = batchBusy;
			unfavBtn.textContent = props.t("archives.unfavoriteSelected");
			unfavBtn.addEventListener("click", async () => {
				const targets = [...selectedIds];
				selectedIds = [];
				for (const id of targets) await toggleFavorite(id);
			});
			selRight.appendChild(unfavBtn);
		}

		const clearBtn = document.createElement("button");
		clearBtn.type = "button";
		clearBtn.className = "dsham_btn is-ghost";
		clearBtn.disabled = batchBusy;
		clearBtn.textContent = props.t("cancel");
		clearBtn.addEventListener("click", () => { selectedIds = []; syncSelectionBar(); vlist.refreshVisible(); });
		selRight.appendChild(clearBtn);
	};

	const renderVirtualRows = () => {
		const rows = buildWorkbenchRows(visibleGroups, collapsed, hitsBySession);
		vlist.setItems(rows);
		syncSelectionBar();
		syncIdleBar();

		// 纯净留白空状态（零卡片、零边框、零引导按钮）
		if (rows.length === 0) {
			emptyEl.hidden = false;
			const hasFilters = Boolean(query.trim() || project || dateFrom || dateTo);
			emptyEl.textContent = hasFilters
				? props.t("archives.emptyFiltered")
				: tab === "archived"
					? props.t("archives.empty")
					: tab === "unarchived"
						? props.t("archives.emptyUnarchived")
						: props.t("archives.emptyFavorites");
		} else {
			emptyEl.hidden = true;
		}

		const curPreviewId = previewPane.getSessionId();
		if (curPreviewId) {
			const { ws, sess } = getSnapshots();
			const s = sess.byId[curPreviewId];
			const idx = flatVisibleSessionIds.indexOf(curPreviewId);
			previewPane.syncMeta(
				s ? { id: curPreviewId, title: displayTitle(s, props.t), archived: ws.archivedSessionIds.includes(curPreviewId) } : null,
				query,
				{ hasPrev: idx > 0, hasNext: idx >= 0 && idx < flatVisibleSessionIds.length - 1 },
				props.t,
			);
		}
	};

	const recomputeGroupsAndRows = () => {
		const { ws, sess } = getSnapshots();
		const baseIds = getTabBaseSessionIds(tab);
		const rawGroups = deriveArchivedGroups(sess.byId, ws.items, baseIds, props.t("group.ungrouped"));
		const trimmed = query.trim();
		const dateValid = validUpdatedRange(dateFrom, dateTo);

		const filtered: ArchivedGroup[] = [];
		for (const group of rawGroups) {
			if (project && group.key !== project) continue;
			const sessions = group.sessions.filter((s) => {
				if ((dateFrom || dateTo) && (!dateValid || !matchesUpdatedRange(s.updatedAt, dateFrom, dateTo))) return false;
				if (!trimmed) return true;
				if (matchesQueryTokens(displayTitle(s, props.t), trimmed)) return true;
				return searchScope === "titleAndContent" && hitsBySession.has(s.id);
			});
			if (sessions.length > 0) filtered.push({ ...group, sessions });
		}

		visibleGroups = sortArchivedGroups(filtered, sortBy, createdAtById, props.t, ws.archivedSessionIds);
		flatVisibleSessionIds = archivedSessionIdsInGroups(visibleGroups);
		renderVirtualRows();
	};

	const recomputeAndRender = () => {
		if (destroyed) return;
		renderHeader();
		recomputeGroupsAndRows();
		renderControls();
		renderSearchBanner();
		renderNoticeBanner();
	};

	const openModal = (next: ConfirmModalState) => {
		modal = next;
		modalBusy = false;
		modalError = null;
		if (next.kind === "archive-batch") modalCheckedIds = new Set(next.ids);
		if (next.kind === "maintenance") void refreshOrphans();
		renderModal();
	};

	const closeModal = () => {
		if (modalBusy) return;
		modal = null;
		modalError = null;
		renderModal();
	};

	const renderModal = () => {
		dlgBox.replaceChildren();
		if (!modal) { dlgOverlay.hidden = true; return; }
		dlgOverlay.hidden = false;

		const headEl = document.createElement("div");
		headEl.className = "dsham_dlgHead";
		const h3 = document.createElement("h3");
		const xBtn = document.createElement("button");
		xBtn.type = "button";
		xBtn.className = "dsham_btn is-sm is-icon is-ghost";
		xBtn.appendChild(svgEl(ICON_CLOSE));
		xBtn.disabled = modalBusy;
		xBtn.addEventListener("click", closeModal);
		headEl.append(h3, xBtn);

		const descEl = document.createElement("p");
		descEl.className = "dsham_dlgDesc";
		const bodyEl = document.createElement("div");
		bodyEl.className = "dsham_dlgBody";
		const footEl = document.createElement("div");
		footEl.className = "dsham_dlgFoot";

		const cancelBtn = document.createElement("button");
		cancelBtn.type = "button";
		cancelBtn.className = "dsham_btn";
		cancelBtn.textContent = props.t("cancel");
		cancelBtn.disabled = modalBusy;
		cancelBtn.addEventListener("click", closeModal);

		if (modal.kind === "delete-session") {
			const target = modal.session;
			h3.textContent = props.t("deleteSession.confirmTitle");
			descEl.textContent = props.t("deleteSession.desc", { name: displayTitle(target, props.t) });
			const okBtn = document.createElement("button");
			okBtn.type = "button";
			okBtn.className = "dsham_btn is-danger";
			okBtn.disabled = modalBusy;
			okBtn.textContent = modalBusy ? props.t("deleteSession.pending") : props.t("deleteSession.title");
			okBtn.addEventListener("click", async () => {
				modalBusy = true; modalError = null; renderModal();
				try {
					await props.deleteSession(target.id);
					if (previewPane.getSessionId() === target.id) previewPane.close();
					modal = null; modalBusy = false; renderModal();
					setNotice("ok", props.t("archives.deleteSuccess", { n: 1 }));
					recomputeAndRender();
				} catch (err) {
					modalBusy = false; modalError = formatDeleteError(err, props.t); renderModal();
				}
			});
			footEl.append(cancelBtn, okBtn);
		} else if (modal.kind === "delete-batch") {
			const cur = modal;
			h3.textContent = cur.title;
			descEl.textContent = cur.desc;
			const okBtn = document.createElement("button");
			okBtn.type = "button";
			okBtn.className = "dsham_btn is-danger";
			okBtn.disabled = modalBusy;
			okBtn.textContent = modalBusy ? props.t("archives.deleteBatchPending") : cur.confirmLabel;
			okBtn.addEventListener("click", async () => {
				modalBusy = true; modalError = null; renderModal();
				try {
					const res = await props.deleteArchivedSessions(cur.target);
					const fb = archivedDeleteFeedback(res, props.t);
					modal = null; modalBusy = false; renderModal();
					selectedIds = [];
					setNotice(fb.kind === "error" ? "error" : "ok", fb.message);
					recomputeAndRender();
				} catch (err) {
					modalBusy = false; modalError = formatDeleteError(err, props.t); renderModal();
				}
			});
			footEl.append(cancelBtn, okBtn);
		} else if (modal.kind === "stop-archive") {
			const cur = modal;
			h3.textContent = props.t("archiveActive.title");
			descEl.textContent = props.t("archiveActive.desc", { name: displayTitle(cur.session, props.t), kinds: cur.kinds.join(", ") });
			const okBtn = document.createElement("button");
			okBtn.type = "button";
			okBtn.className = "dsham_btn is-danger";
			okBtn.disabled = modalBusy;
			okBtn.textContent = props.t("archiveActive.confirm");
			okBtn.addEventListener("click", async () => {
				modalBusy = true; modalError = null; renderModal();
				try {
					await props.archiveSession?.(cur.session.id, { stopActivity: true });
					modal = null; modalBusy = false; renderModal();
					setNotice("ok", props.t("archives.archiveSuccess", { n: 1 }));
					recomputeAndRender();
				} catch (err) {
					modalBusy = false; modalError = formatArchiveError(err, props.t); renderModal();
				}
			});
			footEl.append(cancelBtn, okBtn);
		} else if (modal.kind === "archive-batch") {
			const cur = modal;
			const { sess } = getSnapshots();
			h3.textContent = cur.title;
			descEl.textContent = cur.idleDays !== undefined ? props.t("organizer.idleConfirm") : cur.desc;
			const list = document.createElement("div");
			list.className = "dsham_candList";
			for (const id of cur.ids) {
				const s = sess.byId[id];
				const lbl = document.createElement("label");
				lbl.className = "dsham_candItem";
				const c = document.createElement("input");
				c.type = "checkbox";
				c.className = "dsham_chk";
				c.checked = modalCheckedIds.has(id);
				c.addEventListener("change", () => {
					if (c.checked) modalCheckedIds.add(id); else modalCheckedIds.delete(id);
					renderModal();
				});
				const span = document.createElement("span");
				span.className = "dsham_candTitle";
				span.textContent = s ? displayTitle(s, props.t) : id;
				lbl.append(c, span);
				list.appendChild(lbl);
			}
			bodyEl.appendChild(list);
			const okBtn = document.createElement("button");
			okBtn.type = "button";
			okBtn.className = "dsham_btn is-primary";
			okBtn.disabled = modalBusy || modalCheckedIds.size === 0;
			okBtn.textContent = `${props.t("archives.archiveSelected")} (${modalCheckedIds.size})`;
			okBtn.addEventListener("click", () => {
				const chosen = [...modalCheckedIds];
				const idle = cur.idleDays;
				modal = null;
				renderModal();
				void runOrganizerBatch("archive", chosen, idle);
			});
			footEl.append(cancelBtn, okBtn);
		} else if (modal.kind === "maintenance") {
			h3.textContent = props.t("organizer.tools");
			descEl.hidden = true;
			const card = document.createElement("div");
			card.className = "dsham_maintCard";
			const ch = document.createElement("h4");
			const cp = document.createElement("p");
			if (orphanLoading) {
				ch.textContent = props.t("discovery.loading");
				card.appendChild(ch);
			} else if (orphanInfo && orphanInfo.count > 0) {
				ch.textContent = props.t("organizer.orphanTitle", { n: orphanInfo.count });
				cp.textContent = props.t("organizer.orphanDesc", { size: formatBytes(orphanInfo.totalSizeBytes) });
				const cleanBtn = document.createElement("button");
				cleanBtn.type = "button";
				cleanBtn.className = "dsham_btn is-danger";
				cleanBtn.style.alignSelf = "flex-start";
				cleanBtn.disabled = orphanCleaning;
				cleanBtn.textContent = orphanCleaning ? props.t("organizer.cleaning") : props.t("organizer.cleanOrphans");
				cleanBtn.addEventListener("click", async () => {
					if (!props.cleanOrphanSubagents || orphanCleaning) return;
					orphanCleaning = true; modalError = null; renderModal();
					try {
						const res = await props.cleanOrphanSubagents({});
						orphanCleaning = false;
						setNotice("ok", props.t("organizer.orphanCleanSuccess", { n: res.cleanedSessionIds.length }));
						await refreshOrphans();
					} catch (err) {
						orphanCleaning = false; modalError = errorMessage(err); renderModal();
					}
				});
				card.append(ch, cp, cleanBtn);
			} else {
				ch.textContent = props.t("organizer.orphanNone");
				card.appendChild(ch);
			}
			bodyEl.appendChild(card);
			const doneBtn = document.createElement("button");
			doneBtn.type = "button";
			doneBtn.className = "dsham_btn";
			doneBtn.textContent = props.t("organizer.dismiss");
			doneBtn.addEventListener("click", closeModal);
			footEl.appendChild(doneBtn);
		}

		if (modalError) {
			const err = document.createElement("div");
			err.className = "dsham_banner is-error";
			err.textContent = modalError;
			bodyEl.appendChild(err);
		}

		dlgBox.append(headEl, ...(descEl.hidden ? [] : [descEl]), ...(bodyEl.childNodes.length ? [bodyEl] : []), footEl);
	};

	const refreshOrphans = async () => {
		if (!props.diagnoseOrphanSubagents) return;
		orphanLoading = true;
		if (modal?.kind === "maintenance") renderModal();
		try {
			orphanInfo = await props.diagnoseOrphanSubagents();
		} catch {
			orphanInfo = null;
		} finally {
			orphanLoading = false;
			renderHeader();
			if (modal?.kind === "maintenance") renderModal();
		}
	};

	// Tab switching
	const switchTab = (next: ActiveTab) => {
		if (tab === next) return;
		tab = next;
		sortBy = next === "archived" ? "archived" : (sortBy === "archived" ? "updated" : sortBy);
		selectedIds = [];
		selectionAnchor = null;
		persistViewState();
		recomputeAndRender();
		triggerContentSearch();
	};
	unarchivedTab.btn.addEventListener("click", () => switchTab("unarchived"));
	archivedTab.btn.addEventListener("click", () => switchTab("archived"));
	favoritesTab.btn.addEventListener("click", () => switchTab("favorites"));
	maintBtn.addEventListener("click", () => openModal({ kind: "maintenance" }));

	searchInput.addEventListener("input", () => {
		query = searchInput.value;
		persistViewState();
		recomputeGroupsAndRows();
		clearQueryBtn.hidden = !query;
		kbdHint.hidden = Boolean(query);
		scheduleSearch();
	});
	clearQueryBtn.addEventListener("click", () => {
		query = ""; searchInput.value = "";
		persistViewState(); recomputeAndRender(); triggerContentSearch();
		searchInput.focus();
	});
	filterToggleBtn.addEventListener("click", () => {
		filtersOpen = !filtersOpen;
		persistViewState(); renderControls();
	});
	foldAllBtn.addEventListener("click", () => {
		const allCollapsed = visibleGroups.length > 0 && visibleGroups.every((g) => collapsed.has(g.key));
		if (allCollapsed) collapsed.clear();
		else for (const g of visibleGroups) collapsed.add(g.key);
		persistViewState(); renderControls(); renderVirtualRows();
	});
	projectSelect.addEventListener("change", () => { project = projectSelect.value; persistViewState(); recomputeAndRender(); });
	sortSelect.addEventListener("change", () => { sortBy = sortSelect.value; persistViewState(); recomputeAndRender(); });
	scopeTitleBtn.addEventListener("click", () => {
		if (searchScope === "titleOnly") return;
		searchScope = "titleOnly"; persistViewState(); recomputeAndRender(); triggerContentSearch();
	});
	scopeFullBtn.addEventListener("click", () => {
		if (searchScope === "titleAndContent") return;
		searchScope = "titleAndContent"; persistViewState(); recomputeAndRender(); triggerContentSearch();
	});
	idleInput.addEventListener("input", () => {
		const n = Number.parseInt(idleInput.value, 10);
		if (Number.isInteger(n) && n >= 1 && n <= 36500) { idleDays = n; syncIdleBar(); }
	});
	idlePreviewBtn.addEventListener("click", () => {
		const cands = getIdleCandidateSessions();
		if (!cands.length) return;
		openModal({
			kind: "archive-batch",
			ids: cands.map((s) => s.id),
			title: props.t("archives.archiveTitle", { n: cands.length }),
			desc: props.t("organizer.idleConfirm"),
			idleDays,
		});
	});
	idleUndoBtn.addEventListener("click", () => {
		if (undoBatchIds.length) void runOrganizerBatch("undo", undoBatchIds);
	});
	selAllChk.addEventListener("change", () => {
		selectedIds = toggleArchivedSelection(selectedIds, flatVisibleSessionIds, selAllChk.checked);
		syncSelectionBar();
		vlist.refreshVisible();
	});
	dlgOverlay.addEventListener("click", (ev) => { if (ev.target === dlgOverlay) closeModal(); });

	const onKeyDown = (ev: KeyboardEvent) => {
		if (ev.key === "Escape") {
			if (modal) { ev.preventDefault(); ev.stopPropagation(); closeModal(); return; }
			if (previewPane.isOpen()) { dateWidget.close(); previewPane.close(); vlist.refreshVisible(); return; }
		}
		const target = ev.target as HTMLElement | null;
		const inEditable = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
		if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !inEditable && !modal) {
			ev.preventDefault();
			searchInput.focus();
			searchInput.select();
			return;
		}
		if (ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown") && !modal) {
			const cur = previewPane.getSessionId();
			if (!cur) return;
			const idx = flatVisibleSessionIds.indexOf(cur);
			const nextId = flatVisibleSessionIds[idx + (ev.key === "ArrowUp" ? -1 : 1)];
			if (nextId) { ev.preventDefault(); openSessionPreview(nextId); }
		}
	};
	if (typeof window !== "undefined") window.addEventListener("keydown", onKeyDown, true);

	let resizeObs: ResizeObserver | null = null;
	if (typeof ResizeObserver !== "undefined") {
		resizeObs = new ResizeObserver(() => positionTabIndicator());
		resizeObs.observe(tabsEl);
	}

	let unsubWs = () => {};
	let unsubSess = () => {};
	let unsubFav = () => {};
	const bindStores = () => {
		unsubWs(); unsubSess(); unsubFav();
		unsubWs = props.workspaceStore.subscribe(() => recomputeAndRender());
		unsubSess = props.sessionStore.subscribe(() => recomputeAndRender());
		if (props.favoriteSync) {
			const snap = props.favoriteSync.getSnapshot();
			if (snap.ready) { favoriteIds = new Set(snap.ids); favoritesLoaded = true; }
			unsubFav = props.favoriteSync.subscribe(() => {
				const s = props.favoriteSync!.getSnapshot();
				if (s.ready) { favoriteIds = new Set(s.ids); favoritesLoaded = true; recomputeAndRender(); }
			});
		}
	};
	bindStores();

	if (!favoritesLoaded) {
		void props.favoriteSessions().then((res) => {
			if (destroyed) return;
			favoriteIds = new Set(res.favoriteSessionIds);
			favoritesLoaded = true;
			props.favoriteSync?.adopt(res.favoriteSessionIds);
			recomputeAndRender();
		}).catch(() => {});
	}
	void props.archivedSessionMetadata().then((res) => {
		if (destroyed) return;
		const map: Record<string, number> = {};
		for (const item of res.items) map[item.sessionId] = item.createdAt;
		createdAtById = map;
		if (sortBy === "created") recomputeGroupsAndRows();
	}).catch(() => {});
	void refreshOrphans();

	recomputeAndRender();
	const savedScroll = props.viewState?.scrollPositions?.[surface];
	if (savedScroll && savedScroll.scope === tab && savedScroll.top > 0) vlist.setScrollTop(savedScroll.top);
	if (query.trim() && searchScope === "titleAndContent") triggerContentSearch();

	return {
		update(nextProps) {
			const storeChanged = nextProps.workspaceStore !== props.workspaceStore || nextProps.sessionStore !== props.sessionStore || nextProps.favoriteSync !== props.favoriteSync;
			props = nextProps;
			if (storeChanged) bindStores();
			recomputeAndRender();
		},
		destroy() {
			destroyed = true;
			if (searchDebounce) clearTimeout(searchDebounce);
			searchAbort?.abort();
			if (typeof window !== "undefined") window.removeEventListener("keydown", onKeyDown, true);
			resizeObs?.disconnect();
			unsubWs(); unsubSess(); unsubFav();
			dateWidget.destroy();
			previewPane.destroy();
			vlist.destroy();
			root.remove();
		},
	};
}
