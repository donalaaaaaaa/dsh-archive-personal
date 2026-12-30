/** 插件共享数据契约、Typert 编解码工厂、DSH 0.4 工作区目录解析与核心 RPC Schema。 */
export type Translate = (key: string, values?: Record<string, unknown>) => string;
export interface Schema<T> { parse(value: unknown): T }
export interface Failure { sessionId: string; message: string }
export interface TextMessage { seq: number; role: string; text: string }
export interface SearchHit { sessionId: string; seq: number; snippet: string; hitCount?: number }
export interface SearchResult { items: SearchHit[]; failures: Failure[] }
export interface SearchInput { sessionIds: string[]; query: string }
export interface PreviewInput { sessionId: string; query?: string; beforeSeq?: number; afterSeq?: number }
export interface ExportMarkdownInput { sessionId: string }
export interface ExportMarkdownResult { sessionId: string; title: string; filename: string; markdown: string; messageCount: number }
export interface SearchProgress extends SearchResult { done: number; total: number }
export type BatchTarget =
	| { scope: "all" | "ungrouped" }
	| { scope: "workspace"; workspaceId: string }
	| { scope: "sessions"; sessionIds: string[] };

export interface SessionSummary {
	id: string;
	title?: string;
	cwd?: string;
	origin?: string;
	parentId?: string;
	updatedAt?: string | number;
	createdAt?: string | number;
	retainedBy?: { mainView?: number };
	running?: boolean;
	runningSubagentCount?: number;
	pendingInteraction?: unknown;
}
export interface SessionList { byId: Record<string, SessionSummary | undefined> }
export interface Snapshot<T> { getSnapshot(): T }
export interface ArchiveState { archivedSessionIds: string[] }
export interface BatchProgress { total: number; done: number; succeeded: number; skipped: number; failed: number }
export interface BatchResult {
	requested: string[];
	succeeded: string[];
	skipped: string[];
	failures: Failure[];
	remaining: string[];
	refreshError: string | null;
}
export interface BatchOptions { onProgress?: (progress: BatchProgress) => void; refresh?: () => void | Promise<unknown> }
export interface OrganizeOptions extends BatchOptions {
	idleDays?: number;
	pending?: ReadonlyMap<string, unknown>;
	getPending?: () => ReadonlyMap<string, unknown>;
}
export type OrganizeKind = "archive" | "restore" | "undo" | "delete";
export interface OrganizerServices {
	workspaces: Snapshot<ArchiveState>;
	sessions: Snapshot<SessionList>;
	archive(id: string): Promise<unknown>;
	restore(id: string): Promise<ArchiveState | undefined>;
	deleteOne(id: string): Promise<unknown>;
	getFavorites(): Promise<{ favoriteSessionIds: string[] }>;
	refresh(): void | Promise<unknown>;
	currentSessionId(list: SessionList): string | undefined;
}

/** 所有外部对象先缩窄，避免 JSON.parse 或网络结果向业务层传播 any。 */
export function record(value: unknown): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError("参数必须为对象");
	return value as Record<string, unknown>;
}
export function errorMessage(error: unknown): string {
	return String(error && typeof error === "object" && "message" in error ? error.message ?? error : error);
}
export function errorCode(error: unknown): unknown {
	return error && typeof error === "object" && "code" in error ? error.code : undefined;
}

export interface WorkspaceDirectoryLike {
	path?: unknown;
	defaultEnvironmentId?: unknown;
	record?: { path?: unknown; defaultEnvironmentId?: unknown };
}

export interface WorkspaceDirectoryRegistryLike {
	environments?: {
		mainDirectory?(environmentId: string): unknown;
	};
}

/**
 * 解析 DSH 0.4 工作区主目录：
 * DSH 0.4 工作区实体优先通过 `environments.mainDirectory(defaultEnvironmentId)` 提供主目录，
 * 若环境表缺失或为自定义夹具，则回退至 `workspace.path`（或 `record.path`）。
 */
export function resolveWorkspaceMainDirectory(
	registry: WorkspaceDirectoryRegistryLike | undefined,
	workspace: WorkspaceDirectoryLike | undefined,
	onError?: (error: unknown, environmentId: string) => void,
): string | undefined {
	if (!workspace || typeof workspace !== "object") return undefined;
	const rawEnvId = typeof workspace.defaultEnvironmentId === "string"
		? workspace.defaultEnvironmentId
		: typeof workspace.record?.defaultEnvironmentId === "string"
			? workspace.record.defaultEnvironmentId
			: undefined;
	const envId = rawEnvId !== undefined ? rawEnvId.trim() : "";
	if (envId.length > 0 && typeof registry?.environments?.mainDirectory === "function") {
		try {
			const resolved = registry.environments.mainDirectory(envId);
			if (typeof resolved === "string") {
				const trimmed = resolved.trim();
				if (trimmed.length > 0) return trimmed;
			}
		} catch (error) {
			onError?.(error, envId);
		}
	}
	const fallbackPath = typeof workspace.path === "string"
		? workspace.path
		: typeof workspace.record?.path === "string"
			? workspace.record.path
			: undefined;
	if (fallbackPath !== undefined) {
		const trimmed = fallbackPath.trim();
		if (trimmed.length > 0) return trimmed;
	}
	return undefined;
}

/** UTF-16 JSONL 存储目录段编码（与官方 session-persistence-jsonl 一致）。 */
export function encodeJsonlSegment(text: string): string {
	if (text === ".") return "~002E";
	if (text === "..") return "~002E~002E";
	return text.replace(/[^A-Za-z0-9._-]/g, (ch) => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}

export function strictCodec<T>(typeSymbol: string, schema: Schema<T>) {
	return { mode: "strict" as const, typeSymbol, create: () => schema, schema };
}

export interface WorkspaceInvocationParam {
	name: string;
	wire: string;
	source: "json";
	acceptsUndefined?: boolean;
	codec: ReturnType<typeof strictCodec>;
}

export function workspaceInvocation(
	method: string,
	parameters: WorkspaceInvocationParam[],
	result: ReturnType<typeof strictCodec>,
) {
	return {
		id: `@local/dsh-archive-personal#workspaceRegistry/${method}`,
		service: "workspaceRegistry",
		namespace: "workspaceRegistry",
		method,
		invocation: { kind: "direct" as const },
		parameters,
		result,
		sourceLocation: { file: "@local/dsh-archive-personal/lib/host/workspace.js", line: 1, column: 1 },
	};
}

const isStringArray = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === "string");

export const sessionIdSchema: Schema<string> = {
	parse(value: unknown) {
		if (typeof value !== "string" || value.length === 0) {
			throw new TypeError(`sessionId must be a non-empty string, got ${String(value)}`);
		}
		return value;
	},
};

export const archivedSetSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const value = record(input);
		if (!isStringArray(value.archivedSessionIds)) throw new TypeError("archivedSessionIds must be a string array");
		return value;
	},
};

export const deletedSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const value = record(input);
		if (value.deleted !== true) throw new TypeError("deleted must be true");
		return value;
	},
};

export const archivedBatchTargetSchema: Schema<BatchTarget> = {
	parse(input: unknown) {
		const value = record(input);
		if (value.scope === "all" || value.scope === "ungrouped") return value as BatchTarget;
		if (value.scope === "workspace" && typeof value.workspaceId === "string" && value.workspaceId.length > 0) {
			return value as BatchTarget;
		}
		if (value.scope === "sessions" && isStringArray(value.sessionIds) && value.sessionIds.length > 0 && value.sessionIds.every((id) => id.length > 0)) {
			return value as BatchTarget;
		}
		throw new TypeError("target.scope must be all, ungrouped, workspace with a non-empty workspaceId, or sessions with non-empty sessionIds");
	},
};

export const deletedBatchSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const value = record(input);
		for (const key of ["requestedSessionIds", "deletedSessionIds", "skippedSessionIds"]) {
			if (!isStringArray(value[key])) throw new TypeError(`${key} must be a string array`);
		}
		if (!Array.isArray(value.failures) || value.failures.some((f) => typeof f !== "object" || f === null || typeof f.sessionId !== "string" || typeof f.message !== "string")) {
			throw new TypeError("failures must contain sessionId/message objects");
		}
		return value;
	},
};

export const archivedSessionMetadataSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const value = record(input);
		if (!Array.isArray(value.items)) throw new TypeError("result.items must be an array");
		if (value.items.some((item) => typeof item !== "object" || item === null || typeof item.sessionId !== "string" || typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt))) {
			throw new TypeError("items must contain sessionId/createdAt objects");
		}
		return value;
	},
};

export const orphanDiagnosisSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const val = record(input);
		if (typeof val.count !== "number" || !Array.isArray(val.items) || typeof val.totalSizeBytes !== "number") {
			throw new TypeError("invalid orphan subagent diagnosis");
		}
		return val;
	},
};

export const orphanCleanTargetSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		if (input === undefined || input === null) return {};
		const val = record(input);
		if (val.sessionIds !== undefined && !isStringArray(val.sessionIds)) {
			throw new TypeError("sessionIds must be an array of strings");
		}
		return val;
	},
};

export const orphanCleanResultSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const val = record(input);
		if (!Array.isArray(val.cleanedSessionIds) || !Array.isArray(val.skippedSessionIds) || !Array.isArray(val.failures)) {
			throw new TypeError("invalid orphan subagent clean result");
		}
		return val;
	},
};

export const sessionMoveInputSchema: Schema<{ sessionId: string; targetWorkspaceId: string }> = {
	parse(input: unknown) {
		const val = record(input);
		if (typeof val.sessionId !== "string" || !val.sessionId || typeof val.targetWorkspaceId !== "string" || !val.targetWorkspaceId) {
			throw new TypeError("sessionId and targetWorkspaceId must be non-empty strings");
		}
		return { sessionId: val.sessionId, targetWorkspaceId: val.targetWorkspaceId };
	},
};

export const sessionMoveResultSchema: Schema<Record<string, unknown>> = {
	parse(input: unknown) {
		const val = record(input);
		if (val.ok !== true) throw new TypeError("session move result must be ok: true");
		return val;
	},
};

const T = (name: string) => `@local/dsh-archive-personal/types#${name}`;
const jsonParam = (name: string, typeSymbol: string, schema: Schema<unknown>, acceptsUndefined?: boolean): WorkspaceInvocationParam => ({
	name, wire: name, source: "json", ...(acceptsUndefined ? { acceptsUndefined: true } : {}), codec: strictCodec(typeSymbol, schema),
});

/** 宿主与客户端共用的核心 workspaceRegistry 远程方法描述符（DSH 0.4+）。 */
export function coreWorkspaceInvocations() {
	return [
		workspaceInvocation("unarchiveSession", [jsonParam("sessionId", "@deepseek-ai/dsh-session/types#SessionId", sessionIdSchema)], strictCodec(T("ArchivedSessionIds"), archivedSetSchema)),
		workspaceInvocation("deleteSession", [jsonParam("sessionId", "@deepseek-ai/dsh-session/types#SessionId", sessionIdSchema)], strictCodec(T("Deleted"), deletedSchema)),
		workspaceInvocation("deleteArchivedSessions", [jsonParam("target", T("ArchivedBatchTarget"), archivedBatchTargetSchema)], strictCodec(T("DeletedBatch"), deletedBatchSchema)),
		workspaceInvocation("archivedSessionMetadata", [], strictCodec(T("ArchivedSessionMetadata"), archivedSessionMetadataSchema)),
		workspaceInvocation("diagnoseOrphanSubagents", [], strictCodec(T("OrphanSubagentDiagnosis"), orphanDiagnosisSchema)),
		workspaceInvocation("cleanOrphanSubagents", [jsonParam("target", T("CleanOrphanTarget"), orphanCleanTargetSchema, true)], strictCodec(T("CleanOrphanResult"), orphanCleanResultSchema)),
		workspaceInvocation("moveSessionToWorkspace", [jsonParam("input", T("SessionMoveInput"), sessionMoveInputSchema)], strictCodec(T("SessionMoveResult"), sessionMoveResultSchema)),
	];
}
