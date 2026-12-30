/**
 * DSH 0.4 个人归档 · 零框架 GPU 合成纯浅色分栏工作台。
 *
 * 架构要点：
 * - 零 React 状态树重渲染：输入、滚动、多选、展开折叠与预览全部走细粒度信号 + 原生 DOM GPU 合成层。
 * - 宽屏设置页（>=840px）呈现“左列表 + 右常驻实时预览”一体工作台；窄侧栏自动收敛为单栏 + 滑出预览。
 * - 纯浅色视觉，直接消费 DSH 宿主 `--dsw-alias-*` 浅色 Token。
 */
import type { BatchProgress, BatchResult, OrganizeKind, SearchHit, Translate } from "../shared/contracts.js";
import { errorMessage } from "../shared/contracts.js";
import { matchesQueryTokens, matchesUpdatedRange, searchArchiveBatches, validUpdatedRange } from "../shared/discovery.js";
import { formatArchiveNavigationError, openArchivedConversation, toggleRangeSelection } from "../shared/experience.js";
import { idleArchiveCandidate } from "../shared/organizer.js";
import type { ArchiveProps, ArchivedGroup, BatchTarget, ClientSession } from "../client/types.js";
import {
	activeArchiveFromMessage, activeSessionRefusal, ARCHIVE_UNGROUPED_KEY, archivedBatchTargetForGroup,
	archivedDeleteFeedback, archivedSessionIdsInGroups, archiveTimeLabel, deriveArchivedGroups, displayTitle,
	formatArchiveError, formatBatchFailures, formatDeleteError, formatUnarchiveError, pruneArchivedSelection,
	sortArchivedGroups, toggleArchivedSelection, unarchivedSessionIds,
} from "../client/helpers.js";
import {
	ICON_ARCHIVE, ICON_CHEVRON, ICON_CLOSE, ICON_COLLAPSE, ICON_FILTER, ICON_FOLDER, ICON_OPEN,
	ICON_RESTORE, ICON_SEARCH, ICON_TRASH, ICON_WRENCH, starMarkup, svgEl,
} from "./icons.js";
import { appendHighlightedText } from "./markdown-view.js";
import { createDateRangeWidget } from "./date-picker.js";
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

	// State (plain local mutable state + direct targeted DOM sync = zero React overhead)
	let tab: "archived" | "unarchived" = vs.archiveTab === "unarchived" ? "unarchived" : "archived";
	let query = vs.query ?? "";
	let project = vs.project ?? "";
	let sortBy = vs.sortBy ?? (tab === "archived" ? "archived" : "updated");
	let searchScope: "titleOnly" | "titleAndContent" = vs.searchScope === "titleOnly" ? "titleOnly" : "titleAndContent";
	let favoritesOnly = vs.favoritesOnly === true;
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

	// Build stable DOM shell once
	const root = document.createElement("div");
	root.className = "dsham_wb";

	// Header
	const head = document.createElement("header");
	head.className = "dsham_wb_head";
	const brand = document.createElement("div");
	brand.className = "dsham_wb_brand";
	const emblem = document.createElement("div");
	emblem.className = "dsham_wb_emblem";
	emblem.appendChild(svgEl(ICON_ARCHIVE));
	const titleWrap = document.createElement("div");
	titleWrap.className = "dsham_wb_titleWrap";
	const titleEl = document.createElement("h2");
	titleEl.className = "dsham_wb_title";
	const subEl = document.createElement("p");
	subEl.className = "dsham_wb_sub";
	titleWrap.append(titleEl, subEl);
	brand.append(emblem, titleWrap);

	const headRight = document.createElement("div");
	headRight.className = "dsham_wb_headRight";
	const tabsEl = document.createElement("div");
	tabsEl.className = "dsham_wb_tabs";
	tabsEl.setAttribute("role", "tablist");
	const tabIndicator = document.createElement("span");
	tabIndicator.className = "dsham_wb_tabIndicator";
	tabIndicator.setAttribute("aria-hidden", "true");
	const archivedTabBtn = document.createElement("button");
	archivedTabBtn.type = "button";
	archivedTabBtn.className = "dsham_wb_tab";
	archivedTabBtn.setAttribute("role", "tab");
	const archivedTabLabel = document.createElement("span");
	const archivedTabBadge = document.createElement("span");
	archivedTabBadge.className = "dsham_wb_badge";
	archivedTabBtn.append(archivedTabLabel, archivedTabBadge);

	const unarchivedTabBtn = document.createElement("button");
	unarchivedTabBtn.type = "button";
	unarchivedTabBtn.className = "dsham_wb_tab";
	unarchivedTabBtn.setAttribute("role", "tab");
	const unarchivedTabLabel = document.createElement("span");
	const unarchivedTabBadge = document.createElement("span");
	unarchivedTabBadge.className = "dsham_wb_badge";
	unarchivedTabBtn.append(unarchivedTabLabel, unarchivedTabBadge);
	tabsEl.append(tabIndicator, archivedTabBtn, unarchivedTabBtn);

	const maintBtn = document.createElement("button");
	maintBtn.type = "button";
	maintBtn.className = "dsham_btn";
	const maintDot = document.createElement("span");
	maintDot.className = "dsham_dot";
	maintDot.hidden = true;
	const maintLabel = document.createElement("span");
	maintBtn.append(svgEl(ICON_WRENCH), maintLabel, maintDot);

	headRight.append(tabsEl, maintBtn);
	head.append(brand, headRight);

	// Split Body
	const body = document.createElement("div");
	body.className = "dsham_wb_body";

	// Left Column
	const leftCol = document.createElement("div");
	leftCol.className = "dsham_wb_left";

	const controls = document.createElement("div");
	controls.className = "dsham_wb_controls";

	const searchRow = document.createElement("div");
	searchRow.className = "dsham_wb_searchRow";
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

	const favQuickBtn = document.createElement("button");
	favQuickBtn.type = "button";
	favQuickBtn.className = "dsham_btn is-icon";
	const filterToggleBtn = document.createElement("button");
	filterToggleBtn.type = "button";
	filterToggleBtn.className = "dsham_btn";
	const filterLabel = document.createElement("span");
	const filterCount = document.createElement("span");
	filterCount.className = "dsham_wb_badge";
	filterCount.hidden = true;
	filterToggleBtn.append(svgEl(ICON_FILTER), filterLabel, filterCount);

	const foldAllBtn = document.createElement("button");
	foldAllBtn.type = "button";
	foldAllBtn.className = "dsham_btn is-icon";
	foldAllBtn.appendChild(svgEl(ICON_COLLAPSE));
	searchRow.append(searchBox, favQuickBtn, filterToggleBtn, foldAllBtn);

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

	// Idle Organizer bar (Unarchived tab)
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
	const idlePreviewBtn = document.createElement("button");
	idlePreviewBtn.type = "button";
	idlePreviewBtn.className = "dsham_btn is-sm is-primary";
	idleBar.append(idleLeft, idlePreviewBtn);

	controls.append(searchRow, chipsRow, filtersPanel, idleBar);

	// Status Banners
	const searchBanner = document.createElement("div");
	searchBanner.className = "dsham_banner";
	searchBanner.hidden = true;
	const noticeBanner = document.createElement("div");
	noticeBanner.className = "dsham_banner";
	noticeBanner.hidden = true;

	// Selection Bar
	const selBar = document.createElement("div");
	selBar.className = "dsham_selBar";
	const selLeft = document.createElement("div");
	selLeft.className = "dsham_selLeft";
	const selAllLabel = document.createElement("label");
	selAllLabel.className = "dsham_checkLabel";
	const selAllChk = document.createElement("input");
	selAllChk.type = "checkbox";
	selAllChk.className = "dsham_chk";
	const selAllText = document.createElement("span");
	selAllLabel.append(selAllChk, selAllText);
	const resultMeta = document.createElement("span");
	resultMeta.className = "dsham_countMeta";
	selLeft.append(selAllLabel, resultMeta);

	const selRight = document.createElement("div");
	selRight.className = "dsham_selRight";
	selBar.append(selLeft, selRight);

	// Virtual List Viewport
	const vlistEl = document.createElement("div");
	vlistEl.className = "dsham_vlist";
	const emptyEl = document.createElement("div");
	emptyEl.className = "dsham_empty";
	emptyEl.hidden = true;
	vlistEl.appendChild(emptyEl);

	leftCol.append(controls, searchBanner, noticeBanner, selBar, vlistEl);

	// Right Preview Pane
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

	root.append(head, body, dlgOverlay);
	container.replaceChildren(root);

	const persistViewState = () => {
		if (!props.viewState) return;
		props.viewState.archiveTab = tab;
		props.viewState.query = query;
		props.viewState.project = project;
		props.viewState.sortBy = sortBy;
		props.viewState.searchScope = searchScope;
		props.viewState.favoritesOnly = favoritesOnly;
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

	const getTabBaseSessionIds = (which: "archived" | "unarchived") => {
		const { ws, sess } = getSnapshots();
		if (which === "archived") return ws.archivedSessionIds.filter((id) => { const s = sess.byId[id]; return s && s.origin !== "subagent"; });
		return unarchivedSessionIds(sess.byId, ws.archivedSessionIds);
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
		previewPane.open(
			{ id: sessionId, title: displayTitle(s, props.t), archived: ws.archivedSessionIds.includes(sessionId) },
			query.trim(),
			{ hasPrev: idx > 0, hasNext: idx >= 0 && idx < flatVisibleSessionIds.length - 1 },
		);
		vlist.scrollToKey(`s:${sessionId}`);
		vlist.refreshVisible();
	};

	const toggleFavorite = async (sessionId: string) => {
		if (favoritePending.has(sessionId)) return;
		const nextFav = !favoriteIds.has(sessionId);
		favoritePending.add(sessionId);
		if (nextFav) favoriteIds.add(sessionId); else favoriteIds.delete(sessionId);
		vlist.refreshVisible();
		try {
			const res = await props.setSessionFavorite({ sessionId, favorite: nextFav });
			favoriteIds = new Set(res.favoriteSessionIds);
			props.favoriteSync?.adopt(res.favoriteSessionIds);
		} catch (err) {
			if (nextFav) favoriteIds.delete(sessionId); else favoriteIds.add(sessionId);
			setNotice("error", errorMessage(err));
		} finally {
			favoritePending.delete(sessionId);
			recomputeAndRender();
		}
	};

	// GPU Virtual List
	const vlist = createGpuVirtualList<WorkbenchRow>({
		viewport: vlistEl,
		getKey: (row) => row.key,
		getHeight: (row) => (row.kind === "group" ? 36 : row.hit?.snippet ? 76 : 56),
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
				const title = document.createElement("span");
				title.className = "dsham_vgroup_title";
				title.textContent = row.group.title;
				const cnt = document.createElement("span");
				cnt.className = "dsham_vgroup_cnt";
				cnt.textContent = String(row.group.sessions.length);
				toggle.append(chev, svgEl(ICON_FOLDER), title, cnt);
				toggle.addEventListener("click", () => {
					if (collapsed.has(row.group.key)) collapsed.delete(row.group.key);
					else collapsed.add(row.group.key);
					persistViewState();
					renderVirtualRows();
				});

				const acts = document.createElement("div");
				acts.className = "dsham_vgroup_acts";
				if (tab === "archived") {
					const restoreAll = document.createElement("button");
					restoreAll.type = "button";
					restoreAll.className = "dsham_btn is-sm is-ghost";
					restoreAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.restoreUngrouped") : props.t("archives.restoreProject");
					restoreAll.appendChild(svgEl(ICON_RESTORE));
					restoreAll.addEventListener("click", () => void runBatchRestore(archivedBatchTargetForGroup(row.group.key)));

					const delAll = document.createElement("button");
					delAll.type = "button";
					delAll.className = "dsham_btn is-sm is-ghost";
					delAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.deleteUngrouped") : props.t("archives.deleteProject");
					delAll.appendChild(svgEl(ICON_TRASH));
					delAll.addEventListener("click", () => {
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
				} else {
					const archAll = document.createElement("button");
					archAll.type = "button";
					archAll.className = "dsham_btn is-sm is-ghost";
					archAll.title = row.group.key === ARCHIVE_UNGROUPED_KEY ? props.t("archives.archiveUngrouped") : props.t("archives.archiveProject");
					archAll.appendChild(svgEl(ICON_ARCHIVE));
					archAll.addEventListener("click", () => {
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

			// Session row
			const { session, hit } = row;
			const el = existing ?? document.createElement("div");
			el.className = "dsham_vrow dsham_srow";
			const isSelected = selectedIds.includes(session.id);
			const isActive = previewPane.getSessionId() === session.id;
			const isFav = favoriteIds.has(session.id);
			el.dataset.active = String(isActive);
			el.dataset.fav = String(isFav);
			el.dataset.sessionId = session.id;
			el.replaceChildren();

			const chk = document.createElement("input");
			chk.type = "checkbox";
			chk.className = "dsham_chk";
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
			const timeSpan = document.createElement("span");
			timeSpan.className = "dsham_srow_time";
			const ts = sortBy === "created" ? (createdAtById[session.id] ?? Number(session.createdAt) ?? session.updatedAt) : session.updatedAt;
			if (Number.isFinite(ts)) timeSpan.textContent = archiveTimeLabel(Number(ts), props.t);
			top.appendChild(timeSpan);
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

			if (tab === "archived") {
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
				archBtn.addEventListener("click", (ev) => {
					ev.stopPropagation();
					void archiveSingleSession(session);
				});
				acts.appendChild(archBtn);
			}

			el.onclick = () => openSessionPreview(session.id);
			el.append(chk, main, acts);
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
			if (active && props.archiveSession) {
				openModal({ kind: "stop-archive", session, kinds: active.kinds });
			} else {
				setNotice("error", formatArchiveError(err, props.t));
			}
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

	// Rendering sections
	const renderHeader = () => {
		titleEl.textContent = props.t("archives.title");
		subEl.textContent = props.t("archives.description");
		tabsEl.dataset.tab = tab;
		archivedTabBtn.setAttribute("aria-selected", String(tab === "archived"));
		unarchivedTabBtn.setAttribute("aria-selected", String(tab === "unarchived"));
		archivedTabLabel.textContent = props.t("archives.tab.archived");
		unarchivedTabLabel.textContent = props.t("archives.tab.unarchived");
		archivedTabBadge.textContent = String(getTabBaseSessionIds("archived").length);
		unarchivedTabBadge.textContent = String(getTabBaseSessionIds("unarchived").length);
		maintLabel.textContent = props.t("organizer.tools");
		maintBtn.hidden = !props.diagnoseOrphanSubagents;
		maintDot.hidden = !(orphanInfo && orphanInfo.count > 0);
	};

	const renderControls = () => {
		searchInput.placeholder = tab === "archived" ? props.t("archives.searchPlaceholder") : props.t("archives.searchUnarchived");
		clearQueryBtn.hidden = !query;
		clearQueryBtn.setAttribute("aria-label", props.t("discovery.clearSearch"));

		favQuickBtn.innerHTML = starMarkup(favoritesOnly, 15);
		favQuickBtn.classList.toggle("is-star-on", favoritesOnly);
		favQuickBtn.title = props.t("organizer.favoritesOnly");
		favQuickBtn.setAttribute("aria-pressed", String(favoritesOnly));

		const activeFilterCount = (project ? 1 : 0) + (dateFrom || dateTo ? 1 : 0) + (searchScope === "titleOnly" ? 1 : 0) + (favoritesOnly ? 1 : 0);
		filterLabel.textContent = props.t("archives.filters");
		filterCount.textContent = String(activeFilterCount);
		filterCount.hidden = activeFilterCount === 0;
		filterToggleBtn.classList.toggle("is-active", filtersOpen || activeFilterCount > 0);
		filterToggleBtn.setAttribute("aria-expanded", String(filtersOpen));

		const allCollapsed = visibleGroups.length > 0 && visibleGroups.every((g) => collapsed.has(g.key));
		foldAllBtn.title = props.t(allCollapsed ? "archives.expandAll" : "archives.collapseAll");
		foldAllBtn.hidden = visibleGroups.length <= 1;

		// Filter drawer options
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

		// Collapsed active filter chips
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
			if (favoritesOnly) addChip(props.t("organizer.favoritesOnly"), () => { favoritesOnly = false; });
			if (searchScope === "titleOnly") addChip(props.t("discovery.titleOnly"), () => { searchScope = "titleAndContent"; triggerContentSearch(); });
			if (dateFrom || dateTo) addChip(`${dateFrom || "…"} ~ ${dateTo || "…"}`, () => { dateFrom = ""; dateTo = ""; });
			const clearAll = document.createElement("button");
			clearAll.type = "button";
			clearAll.className = "dsham_chip_clear";
			clearAll.textContent = props.t("discovery.clear");
			clearAll.addEventListener("click", () => {
				project = ""; favoritesOnly = false; dateFrom = ""; dateTo = ""; searchScope = "titleAndContent";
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
		idleBar.hidden = tab !== "unarchived";
		if (idleBar.hidden) return;
		idleLabel.textContent = props.t("organizer.idleDays");
		for (const btn of idlePresetBtns) btn.classList.toggle("is-on", Number(btn.dataset.days) === idleDays);
		const cands = getIdleCandidateSessions();
		idlePreviewBtn.textContent = props.t("organizer.preview", { n: cands.length });
		idlePreviewBtn.disabled = batchBusy || cands.length === 0;
	};

	const renderSearchBanner = () => {
		const invalidDate = !validUpdatedRange(dateFrom, dateTo);
		if (invalidDate) {
			searchBanner.hidden = false;
			searchBanner.className = "dsham_banner is-error";
			searchBanner.textContent = props.t("discovery.invalidDate");
			return;
		}
		if (!query.trim() || searchScope !== "titleAndContent") {
			searchBanner.hidden = true;
			return;
		}
		searchBanner.replaceChildren();
		searchBanner.hidden = false;
		searchBanner.className = searchError || searchFailures.length > 0 ? "dsham_banner is-warn" : "dsham_banner";
		const msg = document.createElement("span");
		if (searchRunning) msg.textContent = props.t("discovery.searching", { done: searchDone, total: searchTotal });
		else if (searchError) msg.textContent = props.t("discovery.searchError");
		else msg.textContent = props.t("discovery.searched", { done: searchDone, total: searchTotal }) + (searchFailures.length ? ` · ${props.t("discovery.failed", { n: searchFailures.length })}` : "");
		searchBanner.appendChild(msg);
		if (searchError || searchFailures.length > 0) {
			const retryBtn = document.createElement("button");
			retryBtn.type = "button";
			retryBtn.className = "dsham_btn is-sm";
			retryBtn.textContent = props.t("discovery.retry");
			retryBtn.addEventListener("click", () => triggerContentSearch());
			searchBanner.appendChild(retryBtn);
		}
	};

	const renderNoticeBanner = () => {
		noticeBanner.replaceChildren();
		if (batchProgress) {
			noticeBanner.hidden = false;
			noticeBanner.className = "dsham_banner";
			const label = document.createElement("span");
			label.textContent = `${props.t("organizer.progress")} · ${props.t("organizer.progressCount", { done: batchProgress.done, total: batchProgress.total })}`;
			const track = document.createElement("div");
			track.className = "dsham_progressTrack";
			const fill = document.createElement("div");
			fill.className = "dsham_progressFill";
			const pct = batchProgress.total > 0 ? batchProgress.done / batchProgress.total : 0;
			fill.style.transform = `scaleX(${Math.min(1, Math.max(0, pct))})`;
			track.appendChild(fill);
			noticeBanner.append(label, track);
			return;
		}
		if (lastResult) {
			noticeBanner.hidden = false;
			noticeBanner.className = lastResult.failures.length > 0 ? "dsham_banner is-warn" : "dsham_banner is-ok";
			const left = document.createElement("span");
			left.textContent = props.t("organizer.result", {
				succeeded: lastResult.succeeded.length,
				skipped: lastResult.skipped.length,
				failed: lastResult.failures.length,
			});
			const right = document.createElement("div");
			right.className = "dsham_selRight";
			if (undoBatchIds.length > 0 && lastResult.kind === "archive") {
				const undoBtn = document.createElement("button");
				undoBtn.type = "button";
				undoBtn.className = "dsham_btn is-sm";
				undoBtn.textContent = props.t("organizer.undo", { n: undoBatchIds.length });
				undoBtn.addEventListener("click", () => void runOrganizerBatch("undo", [...undoBatchIds]));
				right.appendChild(undoBtn);
			}
			if (lastResult.remaining.length > 0) {
				const retryBtn = document.createElement("button");
				retryBtn.type = "button";
				retryBtn.className = "dsham_btn is-sm";
				retryBtn.textContent = props.t("organizer.retry", { n: lastResult.remaining.length });
				const rem = [...lastResult.remaining];
				const k = lastResult.kind;
				retryBtn.addEventListener("click", () => void runOrganizerBatch(k, rem));
				right.appendChild(retryBtn);
			}
			const dismiss = document.createElement("button");
			dismiss.type = "button";
			dismiss.className = "dsham_btn is-sm is-ghost";
			dismiss.textContent = props.t("organizer.dismiss");
			dismiss.addEventListener("click", () => { lastResult = null; renderNoticeBanner(); });
			right.appendChild(dismiss);
			noticeBanner.append(left, right);
			return;
		}
		if (notice) {
			noticeBanner.hidden = false;
			noticeBanner.className = `dsham_banner is-${notice.kind}`;
			const txt = document.createElement("span");
			txt.textContent = notice.text;
			const close = document.createElement("button");
			close.type = "button";
			close.className = "dsham_btn is-sm is-ghost";
			close.textContent = "×";
			close.addEventListener("click", () => { notice = null; renderNoticeBanner(); });
			noticeBanner.append(txt, close);
			return;
		}
		noticeBanner.hidden = true;
	};

	const syncSelectionBar = () => {
		const validIds = getTabBaseSessionIds(tab);
		selectedIds = pruneArchivedSelection(selectedIds, validIds);
		const visSet = new Set(flatVisibleSessionIds);
		const visSelectedCount = selectedIds.filter((id) => visSet.has(id)).length;
		const hiddenSelected = selectedIds.length - visSelectedCount;

		selBar.dataset.selecting = String(selectedIds.length > 0);
		selAllChk.disabled = flatVisibleSessionIds.length === 0;
		selAllChk.checked = flatVisibleSessionIds.length > 0 && visSelectedCount === flatVisibleSessionIds.length;
		selAllChk.indeterminate = visSelectedCount > 0 && visSelectedCount < flatVisibleSessionIds.length;
		selAllText.textContent = selectedIds.length > 0
			? props.t("archives.selectedCount", { n: selectedIds.length }) + (hiddenSelected > 0 ? ` (${props.t("archives.selectionHiddenHint", { hidden: hiddenSelected })})` : "")
			: props.t("archives.selectAllFiltered");
		resultMeta.textContent = props.t("archives.results", { n: flatVisibleSessionIds.length });

		selRight.replaceChildren();
		if (selectedIds.length > 0) {
			const clearBtn = document.createElement("button");
			clearBtn.type = "button";
			clearBtn.className = "dsham_btn is-sm is-ghost";
			clearBtn.textContent = props.t("archives.clearSelectionShort");
			clearBtn.addEventListener("click", () => { selectedIds = []; selectionAnchor = null; syncSelectionBar(); vlist.refreshVisible(); });
			selRight.appendChild(clearBtn);

			if (tab === "archived") {
				const restoreBtn = document.createElement("button");
				restoreBtn.type = "button";
				restoreBtn.className = "dsham_btn is-sm is-primary";
				restoreBtn.textContent = props.t("archives.restore");
				restoreBtn.disabled = batchBusy;
				restoreBtn.addEventListener("click", () => void runBatchRestore({ scope: "sessions", sessionIds: [...selectedIds] }));

				const delBtn = document.createElement("button");
				delBtn.type = "button";
				delBtn.className = "dsham_btn is-sm is-danger";
				delBtn.textContent = props.t("archives.deleteSelectionShort");
				delBtn.disabled = batchBusy;
				delBtn.addEventListener("click", () => openModal({
					kind: "delete-batch",
					target: { scope: "sessions", sessionIds: [...selectedIds] },
					title: props.t("archives.deleteSelectedTitle"),
					desc: props.t("archives.deleteSelectedDesc", { n: selectedIds.length }),
					confirmLabel: props.t("archives.deleteSelectedConfirm"),
				}));
				selRight.append(restoreBtn, delBtn);
			} else {
				const archBtn = document.createElement("button");
				archBtn.type = "button";
				archBtn.className = "dsham_btn is-sm is-primary";
				archBtn.textContent = props.t("archives.archiveSelected");
				archBtn.disabled = batchBusy;
				archBtn.addEventListener("click", () => openModal({
					kind: "archive-batch",
					ids: [...selectedIds],
					title: props.t("archives.archiveTitle", { n: selectedIds.length }),
					desc: props.t("archives.archiveSelectedDesc"),
				}));
				selRight.appendChild(archBtn);
			}
		}
	};

	const renderVirtualRows = () => {
		const rows = buildWorkbenchRows(visibleGroups, collapsed, hitsBySession);
		vlist.setItems(rows);
		emptyEl.hidden = rows.length > 0;
		if (rows.length === 0) {
			const hasBase = getTabBaseSessionIds(tab).length > 0;
			emptyEl.textContent = hasBase
				? props.t("archives.emptyFiltered")
				: props.t(tab === "archived" ? "archives.empty" : "archives.emptyUnarchived");
		}
		syncSelectionBar();
		syncIdleBar();
		// Sync active preview metadata if open
		const curPreviewId = previewPane.getSessionId();
		if (curPreviewId) {
			const { ws, sess } = getSnapshots();
			const s = sess.byId[curPreviewId];
			const idx = flatVisibleSessionIds.indexOf(curPreviewId);
			previewPane.syncMeta(
				s ? { id: curPreviewId, title: displayTitle(s, props.t), archived: ws.archivedSessionIds.includes(curPreviewId) } : null,
				query.trim(),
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
				if (favoritesOnly && !favoriteIds.has(s.id)) return false;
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

	// Modal rendering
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
		xBtn.className = "dsham_btn is-icon is-ghost";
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

	// Event bindings
	archivedTabBtn.addEventListener("click", () => {
		if (tab === "archived") return;
		tab = "archived"; sortBy = "archived"; selectedIds = []; selectionAnchor = null;
		persistViewState(); recomputeAndRender(); triggerContentSearch();
	});
	unarchivedTabBtn.addEventListener("click", () => {
		if (tab === "unarchived") return;
		tab = "unarchived"; if (sortBy === "archived") sortBy = "updated"; selectedIds = []; selectionAnchor = null;
		persistViewState(); recomputeAndRender(); triggerContentSearch();
	});
	maintBtn.addEventListener("click", () => openModal({ kind: "maintenance" }));

	searchInput.addEventListener("input", () => {
		query = searchInput.value;
		persistViewState();
		recomputeGroupsAndRows();
		clearQueryBtn.hidden = !query;
		scheduleSearch();
	});
	clearQueryBtn.addEventListener("click", () => {
		query = ""; searchInput.value = "";
		persistViewState(); recomputeAndRender(); triggerContentSearch();
		searchInput.focus();
	});
	favQuickBtn.addEventListener("click", () => {
		favoritesOnly = !favoritesOnly;
		persistViewState(); recomputeAndRender();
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

	// Subscribe to host stores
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

	// Async hydration (favorites, createdAt metadata, orphan diagnosis)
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
			unsubWs(); unsubSess(); unsubFav();
			dateWidget.destroy();
			previewPane.destroy();
			vlist.destroy();
			root.remove();
		},
	};
}
