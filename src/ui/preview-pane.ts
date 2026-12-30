/** 零框架 GPU 合成实时分栏预览面板（宽屏常驻右侧，窄屏侧滑抽屉）。 */
import type { ExportMarkdownResult, PreviewInput, Translate } from "../shared/contracts.js";
import { errorMessage } from "../shared/contracts.js";
import { copySessionText, type ArchivePreviewMessage, type ArchivePreviewResult } from "../shared/discovery.js";
import {
	ICON_BACK, ICON_CLOSE, ICON_COPY, ICON_DOWN, ICON_DOWNLOAD, ICON_OPEN, ICON_RESTORE, ICON_UP, svgEl,
} from "./icons.js";
import { renderMessageContent } from "./markdown-view.js";

export interface PreviewSessionDescriptor {
	id: string;
	title: string;
	archived: boolean;
}

export interface PreviewPaneCallbacks {
	loadPreview(input: PreviewInput, archived: boolean): Promise<ArchivePreviewResult>;
	exportMarkdown?(sessionId: string): Promise<ExportMarkdownResult>;
	openSession(sessionId: string, restore: boolean): Promise<void>;
	onNavigate(delta: -1 | 1): void;
	onClose(): void;
	onToast?(text: string, tone?: "success" | "danger"): void;
}

export interface PreviewPaneController {
	element: HTMLElement;
	open(session: PreviewSessionDescriptor, query: string, nav: { hasPrev: boolean; hasNext: boolean }): void;
	syncMeta(session: PreviewSessionDescriptor | null, query: string, nav: { hasPrev: boolean; hasNext: boolean }, t: Translate): void;
	close(): void;
	isOpen(): boolean;
	getSessionId(): string | null;
	destroy(): void;
}

function triggerDownload(filename: string, content: string) {
	if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return;
	const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createPreviewPane(initialT: Translate, callbacks: PreviewPaneCallbacks): PreviewPaneController {
	const root = document.createElement("section");
	root.className = "dsham_pv";
	root.setAttribute("aria-label", initialT("discovery.preview"));

	const head = document.createElement("div");
	head.className = "dsham_pv_head";
	const titleRow = document.createElement("div");
	titleRow.className = "dsham_pv_titleRow";
	const titleLeft = document.createElement("div");
	titleLeft.className = "dsham_pv_titleLeft";
	const backBtn = document.createElement("button");
	backBtn.type = "button";
	backBtn.className = "dsham_btn is-sm is-ghost dsham_pv_backBtn";
	const titleEl = document.createElement("h3");
	titleEl.className = "dsham_pv_title";
	titleLeft.append(backBtn, titleEl);
	const closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.className = "dsham_btn is-sm is-icon is-ghost";
	closeBtn.appendChild(svgEl(ICON_CLOSE));
	titleRow.append(titleLeft, closeBtn);

	const metaRow = document.createElement("div");
	metaRow.className = "dsham_pv_meta";
	const pills = document.createElement("div");
	pills.className = "dsham_pv_pills";
	const roTag = document.createElement("span");
	roTag.className = "dsham_pv_tag is-accent";
	const windowTag = document.createElement("span");
	windowTag.className = "dsham_pv_tag";
	const matchNav = document.createElement("div");
	matchNav.className = "dsham_pv_pills";
	const matchBadge = document.createElement("span");
	matchBadge.className = "dsham_pv_tag";
	const prevMatchBtn = document.createElement("button");
	prevMatchBtn.type = "button";
	prevMatchBtn.className = "dsham_btn is-sm is-icon";
	prevMatchBtn.appendChild(svgEl(ICON_UP));
	const nextMatchBtn = document.createElement("button");
	nextMatchBtn.type = "button";
	nextMatchBtn.className = "dsham_btn is-sm is-icon";
	nextMatchBtn.appendChild(svgEl(ICON_DOWN));
	matchNav.append(matchBadge, prevMatchBtn, nextMatchBtn);
	pills.append(roTag, windowTag, matchNav);

	const tools = document.createElement("div");
	tools.className = "dsham_pv_tools";
	const modeSeg = document.createElement("div");
	modeSeg.className = "dsham_seg";
	const fmtBtn = document.createElement("button");
	fmtBtn.type = "button";
	const rawBtn = document.createElement("button");
	rawBtn.type = "button";
	modeSeg.append(fmtBtn, rawBtn);

	const copyMdBtn = document.createElement("button");
	copyMdBtn.type = "button";
	copyMdBtn.className = "dsham_btn is-sm";
	const exportMdBtn = document.createElement("button");
	exportMdBtn.type = "button";
	exportMdBtn.className = "dsham_btn is-sm";
	const copyIdBtn = document.createElement("button");
	copyIdBtn.type = "button";
	copyIdBtn.className = "dsham_btn is-sm is-ghost";
	const openFullBtn = document.createElement("button");
	openFullBtn.type = "button";
	openFullBtn.className = "dsham_btn is-sm is-primary";

	tools.append(modeSeg, copyMdBtn, exportMdBtn, copyIdBtn, openFullBtn);
	metaRow.append(pills, tools);
	head.append(titleRow, metaRow);

	const body = document.createElement("div");
	body.className = "dsham_pv_body";

	const foot = document.createElement("div");
	foot.className = "dsham_pv_foot";
	const prevSessBtn = document.createElement("button");
	prevSessBtn.type = "button";
	prevSessBtn.className = "dsham_btn is-sm";
	const nextSessBtn = document.createElement("button");
	nextSessBtn.type = "button";
	nextSessBtn.className = "dsham_btn is-sm";
	const restoreOpenBtn = document.createElement("button");
	restoreOpenBtn.type = "button";
	restoreOpenBtn.className = "dsham_btn is-sm";
	foot.append(prevSessBtn, restoreOpenBtn, nextSessBtn);

	root.append(head, body, foot);

	let t: Translate = initialT;
	let session: PreviewSessionDescriptor | null = null;
	let query = "";
	let navState = { hasPrev: false, hasNext: false };
	let mode: "formatted" | "raw" = "formatted";
	let loading = false;
	let paging: "earlier" | "later" | null = null;
	let loadError: string | null = null;
	let pageError: string | null = null;
	let messages: ArchivePreviewMessage[] = [];
	let hasEarlier = false;
	let hasLater = false;
	let totalMessages: number | undefined;
	let marks: HTMLElement[] = [];
	let activeMarkIdx = 0;
	let reqSeq = 0;
	let drawerOpen = false;
	let busyExport = false;

	const setActiveMark = (idx: number, scroll = false) => {
		if (!marks.length) return;
		activeMarkIdx = ((idx % marks.length) + marks.length) % marks.length;
		marks.forEach((m, i) => m.classList.toggle("is-current", i === activeMarkIdx));
		matchBadge.textContent = t("discovery.matchNav", { current: activeMarkIdx + 1, total: marks.length });
		if (scroll) {
			try { marks[activeMarkIdx].scrollIntoView?.({ block: "center", behavior: "smooth" }); } catch {}
		}
	};

	const renderBody = () => {
		marks = [];
		body.replaceChildren();
		const hasSession = session !== null;
		head.hidden = !hasSession;
		foot.hidden = !hasSession;
		root.dataset.open = drawerOpen && hasSession ? "true" : "false";

		if (!session) {
			const idle = document.createElement("div");
			idle.className = "dsham_pv_empty";
			idle.textContent = t("discovery.previewIdleTitle");
			body.appendChild(idle);
			return;
		}

		backBtn.replaceChildren(svgEl(ICON_BACK), document.createTextNode(t("archives.back")));
		titleEl.textContent = session.title;
		titleEl.title = session.title;
		closeBtn.setAttribute("aria-label", t("common.close"));
		closeBtn.title = t("common.close");
		roTag.textContent = t("discovery.readOnly");
		windowTag.textContent = totalMessages !== undefined
			? t("discovery.messageWindow", { shown: messages.length, total: totalMessages })
			: t("discovery.messageCount", { n: messages.length });
		windowTag.hidden = loading && messages.length === 0;

		fmtBtn.textContent = t("discovery.formatted");
		fmtBtn.classList.toggle("is-on", mode === "formatted");
		rawBtn.textContent = t("discovery.raw");
		rawBtn.classList.toggle("is-on", mode === "raw");

		copyMdBtn.replaceChildren(svgEl(ICON_COPY), document.createTextNode(t("discovery.copyMarkdown")));
		copyMdBtn.hidden = !callbacks.exportMarkdown;
		copyMdBtn.disabled = busyExport;
		exportMdBtn.replaceChildren(svgEl(ICON_DOWNLOAD), document.createTextNode(t("discovery.exportMarkdown")));
		exportMdBtn.hidden = !callbacks.exportMarkdown;
		exportMdBtn.disabled = busyExport;
		copyIdBtn.textContent = t("details.copyId");
		openFullBtn.replaceChildren(svgEl(ICON_OPEN), document.createTextNode(t("discovery.openFull")));
		restoreOpenBtn.replaceChildren(svgEl(ICON_RESTORE), document.createTextNode(t("archives.restoreOpen")));
		restoreOpenBtn.hidden = !session.archived;
		prevSessBtn.textContent = `← ${t("discovery.prevSession")}`;
		prevSessBtn.disabled = !navState.hasPrev;
		nextSessBtn.textContent = `${t("discovery.nextSession")} →`;
		nextSessBtn.disabled = !navState.hasNext;
		prevMatchBtn.title = t("discovery.prevMatch");
		nextMatchBtn.title = t("discovery.nextMatch");

		if (loading && messages.length === 0) {
			const el = document.createElement("div");
			el.className = "dsham_empty";
			el.textContent = t("discovery.loading");
			body.appendChild(el);
			matchNav.hidden = true;
			return;
		}
		if (loadError && messages.length === 0) {
			const el = document.createElement("div");
			el.className = "dsham_banner is-error";
			const span = document.createElement("span");
			span.textContent = loadError;
			const retry = document.createElement("button");
			retry.type = "button";
			retry.className = "dsham_btn is-sm";
			retry.textContent = t("discovery.retry");
			retry.addEventListener("click", () => { if (session) void fetchInitial(session, query); });
			el.append(span, retry);
			body.appendChild(el);
			matchNav.hidden = true;
			return;
		}

		const hint = document.createElement("p");
		hint.className = "dsham_pv_hint";
		hint.textContent = t("discovery.previewHint");
		body.appendChild(hint);

		if (hasEarlier) {
			const earlierBtn = document.createElement("button");
			earlierBtn.type = "button";
			earlierBtn.className = "dsham_btn is-sm";
			earlierBtn.style.alignSelf = "center";
			earlierBtn.disabled = paging !== null;
			earlierBtn.textContent = paging === "earlier" ? t("discovery.loading") : t("discovery.loadEarlier");
			earlierBtn.addEventListener("click", () => void loadPage("earlier"));
			body.appendChild(earlierBtn);
		}

		if (pageError) {
			const errBar = document.createElement("div");
			errBar.className = "dsham_banner is-error";
			errBar.textContent = pageError;
			body.appendChild(errBar);
		}

		if (messages.length === 0) {
			const empty = document.createElement("div");
			empty.className = "dsham_empty";
			empty.textContent = t("discovery.empty");
			body.appendChild(empty);
		} else {
			const frag = document.createDocumentFragment();
			for (const msg of messages) {
				const card = document.createElement("article");
				card.className = "dsham_turn";
				card.dataset.role = msg.role;
				const th = document.createElement("div");
				th.className = "dsham_turn_head";
				const role = document.createElement("span");
				role.className = "dsham_turn_role";
				role.textContent = msg.role === "user" ? t("discovery.you") : t("discovery.ai");
				const seq = document.createElement("span");
				seq.className = "dsham_turn_seq";
				seq.textContent = `#${msg.seq}`;
				role.appendChild(seq);
				const copyTurn = document.createElement("button");
				copyTurn.type = "button";
				copyTurn.className = "dsham_btn is-sm is-ghost";
				copyTurn.textContent = t("discovery.copyMessage");
				copyTurn.addEventListener("click", () => {
					void copySessionText(msg.text)
						.then(() => {
							copyTurn.textContent = t("details.copied");
							setTimeout(() => { copyTurn.textContent = t("discovery.copyMessage"); }, 1200);
						})
						.catch((err) => callbacks.onToast?.(errorMessage(err), "danger"));
				});
				th.append(role, copyTurn);

				const contentEl = document.createElement("div");
				contentEl.className = "dsham_turn_text";
				renderMessageContent(contentEl, msg.text, {
					query,
					mode,
					t,
					marksOut: marks,
					onCopyCode: (code) => { void copySessionText(code).catch((err) => callbacks.onToast?.(errorMessage(err), "danger")); },
				});
				card.append(th, contentEl);
				if (msg.truncated) {
					const trunc = document.createElement("span");
					trunc.className = "dsham_turn_trunc";
					trunc.textContent = t("discovery.truncated");
					card.appendChild(trunc);
				}
				frag.appendChild(card);
			}
			body.appendChild(frag);
		}

		if (hasLater) {
			const laterBtn = document.createElement("button");
			laterBtn.type = "button";
			laterBtn.className = "dsham_btn is-sm";
			laterBtn.style.alignSelf = "center";
			laterBtn.disabled = paging !== null;
			laterBtn.textContent = paging === "later" ? t("discovery.loading") : t("discovery.loadLater");
			laterBtn.addEventListener("click", () => void loadPage("later"));
			body.appendChild(laterBtn);
		}

		matchNav.hidden = marks.length === 0;
		if (marks.length > 0) setActiveMark(Math.min(activeMarkIdx, marks.length - 1), false);
	};

	const fetchInitial = async (target: PreviewSessionDescriptor, q: string) => {
		const seq = ++reqSeq;
		loading = true;
		paging = null;
		loadError = null;
		pageError = null;
		messages = [];
		hasEarlier = false;
		hasLater = false;
		totalMessages = undefined;
		activeMarkIdx = 0;
		renderBody();
		try {
			const res = await callbacks.loadPreview({ sessionId: target.id, query: q }, target.archived);
			if (seq !== reqSeq) return;
			messages = res.messages;
			hasEarlier = res.hasEarlier;
			hasLater = res.hasLater;
			totalMessages = res.totalMessages;
			loading = false;
			renderBody();
			if (marks.length > 0) setActiveMark(0, true);
			else body.scrollTop = 0;
		} catch (err) {
			if (seq !== reqSeq) return;
			loading = false;
			loadError = errorMessage(err);
			renderBody();
		}
	};

	const loadPage = async (direction: "earlier" | "later") => {
		if (!session || paging !== null || !messages.length) return;
		const seq = reqSeq;
		paging = direction;
		pageError = null;
		const prevHeight = body.scrollHeight;
		const prevTop = body.scrollTop;
		renderBody();
		try {
			const edgeSeq = direction === "earlier" ? messages[0].seq : messages[messages.length - 1].seq;
			const input: PreviewInput = direction === "earlier"
				? { sessionId: session.id, query, beforeSeq: edgeSeq }
				: { sessionId: session.id, query, afterSeq: edgeSeq };
			const res = await callbacks.loadPreview(input, session.archived);
			if (seq !== reqSeq) return;
			const seen = new Set(messages.map((m) => m.seq));
			const fresh = res.messages.filter((m) => !seen.has(m.seq));
			if (direction === "earlier") {
				messages = [...fresh, ...messages];
				hasEarlier = res.hasEarlier;
			} else {
				messages = [...messages, ...fresh];
				hasLater = res.hasLater;
			}
			if (res.totalMessages !== undefined) totalMessages = res.totalMessages;
			paging = null;
			renderBody();
			if (direction === "earlier") body.scrollTop = prevTop + Math.max(0, body.scrollHeight - prevHeight);
		} catch (err) {
			if (seq !== reqSeq) return;
			paging = null;
			pageError = errorMessage(err);
			renderBody();
		}
	};

	const runExport = async (download: boolean) => {
		if (!session || !callbacks.exportMarkdown || busyExport) return;
		busyExport = true;
		renderBody();
		try {
			const res = await callbacks.exportMarkdown(session.id);
			if (download) {
				triggerDownload(res.filename, res.markdown);
				callbacks.onToast?.(t("discovery.exportedMarkdown", { name: res.filename }), "success");
			} else {
				await copySessionText(res.markdown);
				callbacks.onToast?.(t("details.copied"), "success");
			}
		} catch (err) {
			callbacks.onToast?.(errorMessage(err), "danger");
		} finally {
			busyExport = false;
			renderBody();
		}
	};

	const handleClose = () => {
		drawerOpen = false;
		session = null;
		reqSeq++;
		renderBody();
		callbacks.onClose();
	};
	backBtn.addEventListener("click", handleClose);
	closeBtn.addEventListener("click", handleClose);
	fmtBtn.addEventListener("click", () => { if (mode !== "formatted") { mode = "formatted"; renderBody(); } });
	rawBtn.addEventListener("click", () => { if (mode !== "raw") { mode = "raw"; renderBody(); } });
	prevMatchBtn.addEventListener("click", () => setActiveMark(activeMarkIdx - 1, true));
	nextMatchBtn.addEventListener("click", () => setActiveMark(activeMarkIdx + 1, true));
	copyMdBtn.addEventListener("click", () => void runExport(false));
	exportMdBtn.addEventListener("click", () => void runExport(true));
	copyIdBtn.addEventListener("click", () => {
		if (!session) return;
		void copySessionText(session.id)
			.then(() => {
				copyIdBtn.textContent = t("details.copied");
				setTimeout(() => { copyIdBtn.textContent = t("details.copyId"); }, 1200);
			})
			.catch((err) => callbacks.onToast?.(errorMessage(err), "danger"));
	});
	openFullBtn.addEventListener("click", () => { if (session) void callbacks.openSession(session.id, false); });
	restoreOpenBtn.addEventListener("click", () => { if (session) void callbacks.openSession(session.id, true); });
	prevSessBtn.addEventListener("click", () => callbacks.onNavigate(-1));
	nextSessBtn.addEventListener("click", () => callbacks.onNavigate(1));

	renderBody();

	return {
		element: root,
		open(target, q, nav) {
			const changed = !session || session.id !== target.id || session.archived !== target.archived || query !== q;
			session = target;
			query = q;
			navState = nav;
			drawerOpen = true;
			if (changed) void fetchInitial(target, q);
			else renderBody();
		},
		syncMeta(nextSession, q, nav, nextT) {
			t = nextT;
			navState = nav;
			if (nextSession && session && nextSession.id === session.id) {
				const qChanged = query !== q;
				session = nextSession;
				query = q;
				if (qChanged) void fetchInitial(nextSession, q);
				else renderBody();
			} else if (!nextSession && session) {
				session = null;
				drawerOpen = false;
				renderBody();
			} else {
				renderBody();
			}
		},
		close() {
			drawerOpen = false;
			session = null;
			reqSeq++;
			renderBody();
		},
		isOpen: () => drawerOpen && session !== null,
		getSessionId: () => session?.id ?? null,
		destroy() { reqSeq++; root.remove(); },
	};
}
