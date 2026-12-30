import type * as React from "react";
import type {
	BatchProgress, BatchResult, ExportMarkdownResult, OrganizeKind, OrganizeOptions,
	PreviewInput, SessionSummary, Translate,
} from "../shared/contracts.js";
import type { ArchivePreviewResult } from "../shared/discovery.js";

interface TypedJsx {
	<K extends keyof React.JSX.IntrinsicElements>(type: K, props: React.JSX.IntrinsicElements[K] & { [key: `data-${string}`]: unknown }, key?: React.Key): React.ReactElement;
	<P>(type: React.JSXElementConstructor<P>, props: P, key?: React.Key): React.ReactElement;
}
interface ClientModules {
	"react": typeof React;
	"react-dom": typeof import("react-dom");
	"react/jsx-runtime": { jsx: TypedJsx; jsxs: TypedJsx; Fragment: typeof React.Fragment };
	"@deepseek-ai/dsh-client-ui-primitives": typeof import("@deepseek-ai/dsh-client-ui-primitives");
}
declare global {
	interface Window {
		__ModuleLoader__: { load(module: { id: string; factory(require: <K extends keyof ClientModules>(name: K) => ClientModules[K]): unknown }): void };
	}
}

export interface ClientSession extends SessionSummary {
	updatedAt: number;
	title: string;
	displayTitle: string;
	origin?: string;
	parentId?: string;
	blank?: boolean;
	completed?: boolean;
	archived?: boolean;
	running: boolean;
	runningSubagentCount?: number;
	pendingInteraction?: string;
	failed?: boolean;
}

export interface ClientList {
	ids: string[];
	byId: Record<string, ClientSession>;
	current?: string;
	phase: string;
	state?: "idle" | "loading" | "error";
	error?: unknown;
}

export interface ClientWorkspace {
	workspaceId: string;
	title: string;
	path: string;
	cwd?: string;
	sessionIds: string[];
	createdAt: string;
	updatedAt?: string;
}

export interface WorkspaceSnapshot {
	items: ClientWorkspace[];
	archivedSessionIds: string[];
	phase: string;
}

export interface Observable<T> { getSnapshot(): T; subscribe(listener: () => void): () => void }
export type BatchTarget = { scope: "all" | "ungrouped" } | { scope: "workspace"; workspaceId: string } | { scope: "sessions"; sessionIds: string[] };
export interface DeletedBatch {
	requestedSessionIds: string[];
	deletedSessionIds: string[];
	skippedSessionIds: string[];
	failures: { sessionId: string; message: string }[];
}
export interface ArchivedGroup {
	key: string;
	title: string;
	ids?: Set<string>;
	sessions: ClientSession[];
	cwd?: string;
	workspaceId?: string;
	createdAt?: string;
}
export interface FavoriteSync {
	subscribe(listener: () => void): () => void;
	getSnapshot(): { ready: boolean; ids: ReadonlySet<string>; pending: ReadonlySet<string> };
	adopt(favoriteSessionIds: readonly string[]): void;
}
export interface ArchiveViewState {
	query?: string;
	project?: string;
	sortBy?: string;
	archiveTab?: string;
	searchScope?: string;
	favoritesOnly?: boolean;
	dateFrom?: string;
	dateTo?: string;
	filtersOpen?: boolean;
	collapsedGroups?: ReadonlySet<string>;
	scrollPositions?: Partial<Record<"main" | "settings", { scope: string; top: number }>>;
}

export interface ArchiveProps {
	sessionStore: Observable<ClientList>;
	workspaceStore: Observable<WorkspaceSnapshot>;
	archiveSessions(ids: string[]): Promise<{ archivedSessionIdsAdded: string[]; failures?: { sessionId: string; message: string }[] }>;
	archiveSession?(id: string, options?: { stopActivity?: boolean }): Promise<unknown>;
	unarchiveSession(id: string): Promise<unknown>;
	deleteSession(id: string): Promise<unknown>;
	unarchiveSessions(target: BatchTarget): Promise<{ unarchivedSessionIds: string[]; failures?: { sessionId: string; message: string }[] }>;
	deleteArchivedSessions(target: BatchTarget): Promise<DeletedBatch>;
	archivedSessionMetadata(): Promise<{ items: { sessionId: string; createdAt: number }[] }>;
	openConversation(id: string): unknown;
	focusSessionWorkspace?(id: string): Promise<unknown>;
	viewState?: ArchiveViewState;
	close?(): void;
	t: Translate;
	searchSessionContent?: (input: { sessionIds: string[]; query: string }) => Promise<unknown>;
	searchArchivedContent?: (input: { sessionIds: string[]; query: string }) => Promise<unknown>;
	previewArchivedSession: (input: PreviewInput) => Promise<ArchivePreviewResult>;
	previewSession?: (input: PreviewInput) => Promise<ArchivePreviewResult>;
	exportSessionMarkdown?: (input: { sessionId: string }) => Promise<ExportMarkdownResult>;
	favoriteSessions(): Promise<{ favoriteSessionIds: string[] }>;
	setSessionFavorite(input: { sessionId: string; favorite: boolean }): Promise<{ favoriteSessionIds: string[] }>;
	favoriteSync?: FavoriteSync;
	diagnoseOrphanSubagents?(): Promise<{ count: number; items: { sessionId: string; parentSessionId: string; createdAt: number; sizeBytes: number }[]; totalSizeBytes: number }>;
	cleanOrphanSubagents?(target?: { sessionIds?: string[] }): Promise<{ cleanedSessionIds: string[]; skippedSessionIds: string[]; failures: { sessionId: string; message: string }[] }>;
	organizeBatch?: (kind: OrganizeKind, ids: readonly string[], options?: OrganizeOptions) => Promise<BatchResult>;
}

export interface SearchPage { items: { sessionId: string; snippet: string }[]; hasMore: boolean }
export type { Translate, BatchResult, BatchProgress, OrganizeKind, OrganizeOptions };
