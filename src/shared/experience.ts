import { errorMessage } from "./contracts.js";
import type { ArchiveState, SessionList, Snapshot, Translate } from "./contracts.js";

interface RetainInfo { retainedBy?: { mainView?: number } }
export interface SessionNavigationSource {
	list: Snapshot<SessionList>;
	retainInfo?(id: string): unknown;
	retain?: unknown;
}
export interface NavigationSource {
	clearArchivedCurrent?: (...args: unknown[]) => unknown;
	openSession?(id: string): unknown;
}
interface NavigationOptions {
	onOpened?: () => void;
	beginNavigation?: () => void;
	warn?: (...args: unknown[]) => void;
}

export class ArchiveNavigationError extends Error {
	readonly code: string;
	constructor(code: string) {
		super(code);
		this.name = "ArchiveNavigationError";
		this.code = code;
	}
}

export function formatArchiveNavigationError(error: unknown, t: Translate) {
	return error instanceof ArchiveNavigationError ? t(`archives.${error.code}`) : errorMessage(error);
}

function retainInfoSnapshot(sessions: SessionNavigationSource | undefined, id: string): RetainInfo | undefined {
	if (typeof sessions?.retainInfo !== "function") return;
	const source = sessions.retainInfo(id);
	const value: unknown = source && typeof source === "object" && "getSnapshot" in source && typeof source.getSnapshot === "function"
		? source.getSnapshot() : source;
	if (!value || typeof value !== "object" || !("retainedBy" in value)) return;
	const retainedBy = value.retainedBy;
	if (!retainedBy || typeof retainedBy !== "object" || !("mainView" in retainedBy) || typeof retainedBy.mainView !== "number") return;
	return { retainedBy: { mainView: retainedBy.mainView } };
}

export function currentSessionId(list: SessionList | undefined) {
	const byId = list?.byId;
	if (byId === undefined) return;
	for (const session of Object.values(byId)) {
		if (session && (session.retainedBy?.mainView ?? 0) > 0) return session.id;
	}
}

export function sessionIsCurrent(list: SessionList | undefined, id: string | undefined, sessions?: SessionNavigationSource) {
	if (id === undefined || id === "") return false;
	if ((list?.byId?.[id]?.retainedBy?.mainView ?? 0) > 0) return true;
	if ((retainInfoSnapshot(sessions, id)?.retainedBy?.mainView ?? 0) > 0) return true;
	return false;
}

export async function openArchivedConversation(
	actions: { prepare?(id: string): unknown; restore(id: string): unknown; open(id: string): unknown },
	sessionId: string,
	restore: boolean,
	isActive = () => true,
) {
	if (restore) {
		if (typeof actions.prepare === "function") await actions.prepare(sessionId);
		if (!isActive()) return;
		await actions.restore(sessionId);
	}
	if (isActive()) await actions.open(sessionId);
}

export function allowArchivedNavigation(
	navigation: NavigationSource | undefined,
	sessions: SessionNavigationSource,
	workspaces: { list: Snapshot<ArchiveState> },
	{ onOpened = () => {}, beginNavigation, warn = (...args) => console.warn(...args) }: NavigationOptions = {},
) {
	let allowed: string | undefined;
	const original = navigation?.clearArchivedCurrent;
	const descriptor = navigation && Object.getOwnPropertyDescriptor(navigation, "clearArchivedCurrent");
	const viewing = (id: string) => sessionIsCurrent(sessions.list.getSnapshot(), id, sessions);
	const wrapped = function (this: NavigationSource, ...args: unknown[]) {
		if (allowed !== undefined && viewing(allowed) && workspaces.list.getSnapshot().archivedSessionIds.includes(allowed)) return false;
		allowed = undefined;
		return original?.apply(this, args);
	};
	const ownsWrapper = () => navigation && Object.getOwnPropertyDescriptor(navigation, "clearArchivedCurrent")?.value === wrapped;
	if (navigation && typeof original === "function") {
		try {
			navigation.clearArchivedCurrent = wrapped;
			if (!ownsWrapper()) throw new Error("导航方法未接纳归档适配");
		} catch (error) {
			warn("archive-manager: 无法适配归档导航，请恢复会话后打开。", error);
		}
	}
	return {
		open(id: string) {
			allowed = id;
			try {
				if (typeof original === "function" && !ownsWrapper() && workspaces.list.getSnapshot().archivedSessionIds.includes(id)) {
					warn("archive-manager: 归档导航适配不可用或已被替换。");
					throw new ArchiveNavigationError("navigationUnavailable");
				}
				beginNavigation?.();
				if (typeof navigation?.openSession !== "function") {
					warn("archive-manager: 宿主未提供会话打开接口。");
					throw new ArchiveNavigationError("navigationUnavailable");
				}
				navigation.openSession(id);
				if (!viewing(id)) {
					warn("archive-manager: 宿主未保留目标会话。", { cleanupAvailable: typeof original === "function" });
					throw new ArchiveNavigationError("sessionNotRetained");
				}
				onOpened();
			} catch (error) { allowed = undefined; throw error; }
		},
		dispose() {
			allowed = undefined;
			if (!navigation || Object.getOwnPropertyDescriptor(navigation, "clearArchivedCurrent")?.value !== wrapped) return;
			if (descriptor) Object.defineProperty(navigation, "clearArchivedCurrent", descriptor);
			else delete navigation.clearArchivedCurrent;
			original?.call(navigation);
		},
	};
}

/** 支持 Shift+Click 连续区间批量勾选/取消，同时保留不在当前可见列表中的已选项。 */
export function toggleRangeSelection(
	selectedSessionIds: readonly string[],
	visibleSessionIds: readonly string[],
	anchorSessionId: string | null,
	targetSessionId: string,
	checked: boolean,
	shiftKey: boolean,
): string[] {
	const apply = (ids: readonly string[]) => {
		const selected = new Set(selectedSessionIds);
		for (const id of ids) {
			if (checked) selected.add(id);
			else selected.delete(id);
		}
		return [...selected];
	};
	if (!shiftKey || !anchorSessionId || anchorSessionId === targetSessionId) {
		return apply([targetSessionId]);
	}
	const anchorIdx = visibleSessionIds.indexOf(anchorSessionId);
	const targetIdx = visibleSessionIds.indexOf(targetSessionId);
	if (anchorIdx < 0 || targetIdx < 0) return apply([targetSessionId]);
	const start = Math.min(anchorIdx, targetIdx);
	const end = Math.max(anchorIdx, targetIdx);
	return apply(visibleSessionIds.slice(start, end + 1));
}
