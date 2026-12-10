// Modified for DSH Personal Archive. See NOTICE.
import { record, strictCodec, workspaceInvocation } from "./contracts.js";
import type { SessionSummary, BatchOptions, BatchResult, OrganizerServices, OrganizeKind, OrganizeOptions } from "./contracts.js";

/** 收藏及批量整理共用的校验与业务规则。 */
function checkedId(value: unknown) {
	if (typeof value !== "string" || value.length === 0 || value.length > 1024) throw new TypeError("会话 ID 长度须为 1～1024 个字符");
	return value;
}

export const favoriteInputSchema = {
	parse(input: unknown) {
		const value = record(input);
		if (typeof value.favorite !== "boolean") throw new TypeError("收藏状态必须为布尔值");
		return { sessionId: checkedId(value.sessionId), favorite: value.favorite };
	},
};

export const favoriteStateSchema = {
	parse(input: unknown) {
		const value = record(input);
		if (!Array.isArray(value.favoriteSessionIds) || value.favoriteSessionIds.length > 100000) throw new TypeError("收藏集合无效");
		return { favoriteSessionIds: [...new Set(value.favoriteSessionIds.map(checkedId))] };
	},
	safeParse(value: unknown) {
		try { return { success: true, data: this.parse(value) }; }
		catch (error) { return { success: false, error }; }
	},
};

export function favoriteInvocations() {
	const resultCodec = strictCodec("@local/dsh-archive-personal/types#FavoriteState", favoriteStateSchema);
	return [
		workspaceInvocation("favoriteSessions", [], resultCodec),
		workspaceInvocation("setSessionFavorite", [{ name: "input", wire: "input", source: "json", codec: strictCodec("@local/dsh-archive-personal/types#FavoriteInput", favoriteInputSchema) }], resultCodec),
	];
}

export function idleArchiveCandidate(
	session: SessionSummary | undefined,
	{ days, now = Date.now(), favorites, currentId, pending }: { days: number; now?: number; favorites?: ReadonlySet<string>; currentId?: string; pending?: ReadonlyMap<string, unknown> },
) {
	if (!session || !Number.isInteger(days) || days < 1 || days > 36500) return false;
	if (favorites?.has(session.id) || session.id === currentId || (session.retainedBy?.mainView ?? 0) > 0) return false;
	if (session.running || (session.runningSubagentCount ?? 0) > 0 || session.pendingInteraction != null || pending?.has(session.id)) return false;
	const updated = typeof session.updatedAt === "number" ? session.updatedAt : Date.parse(session.updatedAt ?? "");
	return Number.isFinite(updated) && updated <= now - days * 86400000;
}

export async function runSessionBatch(ids: readonly string[], operate: (id: string) => Promise<boolean>, { onProgress, refresh }: BatchOptions = {}) {
	const requested = [...new Set(ids.map(checkedId))];
	const result: BatchResult = { requested, succeeded: [], skipped: [], failures: [], remaining: [], refreshError: null };
	const report = () => onProgress?.({
		total: requested.length,
		done: result.succeeded.length + result.skipped.length + result.failures.length,
		succeeded: result.succeeded.length,
		skipped: result.skipped.length,
		failed: result.failures.length,
	});
	report();
	for (const id of requested) {
		try {
			(await operate(id) ? result.succeeded : result.skipped).push(id);
		} catch (error) {
			result.failures.push({ sessionId: id, message: error instanceof Error ? error.message : String(error) });
			result.remaining.push(id);
		}
		report();
	}
	try { await refresh?.(); }
	catch (error) { result.refreshError = error instanceof Error ? error.message : String(error); }
	return result;
}

export function createSessionOrganizer({ workspaces, sessions, archive, restore, deleteOne, getFavorites, refresh, currentSessionId }: OrganizerServices) {
	return async (kind: OrganizeKind, ids: readonly string[], options: OrganizeOptions = {}) => {
		if (!["archive", "restore", "undo", "delete"].includes(kind)) throw new TypeError("未知批量操作");
		const isIdle = (id: string, days: number) => {
			const snapshot = sessions.getSnapshot();
			return idleArchiveCandidate(snapshot.byId[id], { days, currentId: currentSessionId(snapshot), pending: options.getPending?.() ?? options.pending });
		};
		return runSessionBatch(ids, async (id) => {
			const archived = workspaces.getSnapshot().archivedSessionIds.includes(id);
			if (kind === "archive") {
				if (archived) return false;
				if (options.idleDays === undefined) {
					if (!sessions.getSnapshot().byId[id]) return false;
				} else {
					if (!isIdle(id, options.idleDays)) return false;
					const { favoriteSessionIds } = await getFavorites();
					if (favoriteSessionIds.includes(id) || workspaces.getSnapshot().archivedSessionIds.includes(id) || !isIdle(id, options.idleDays)) return false;
				}
				await archive(id);
				return workspaces.getSnapshot().archivedSessionIds.includes(id);
			}
			if (!archived) return false;
			if (kind === "delete") { await deleteOne(id); return true; }
			const value = await restore(id);
			const remaining = value?.archivedSessionIds ?? workspaces.getSnapshot().archivedSessionIds;
			return !remaining.includes(id);
		}, { onProgress: options.onProgress, refresh });
	};
}
