import type { Context } from "@deepseek-ai/cordis";
import type { Session, SessionHeader, SessionEvent } from "@deepseek-ai/dsh-session";
import type { WorkspaceRegistry, WorkspaceRecord, WorkspaceDomainState } from "@deepseek-ai/dsh-workspace";
import type { CheckpointRecord } from "@deepseek-ai/dsh-session-projection-cache";
import type { KvTable } from "@deepseek-ai/dsh-storage-domain";
import type { TypertContribution } from "@deepseek-ai/dsh-typert-registry";

/** DSH 0.4+ 宿主边界类型适配：只保留 0.4 代际真实接口，移除 0.2/0.3 历史兼容分支。 */
export type Header = Omit<SessionHeader, "id"> & { id: string; header?: Header };
export type WorkspaceRow = Omit<WorkspaceRecord, "sessionIds"> & {
	sessionIds: string[];
	path?: string;
	defaultEnvironmentId?: string;
};
export type WorkspaceState = Omit<WorkspaceDomainState, "workspaceIds" | "archivedSessionIds" | "pinnedSessionIds"> & {
	workspaceIds: string[];
	archivedSessionIds: string[];
	pinnedSessionIds: string[];
};
export interface StoredSource { meta: Header; events: SessionEvent[]; inheritedEventCount?: number }

export interface PersistenceCompat {
	name: string;
	root?: string;
	config?: { root?: string };
	locate(header: Header): { kind: string; path: string } | undefined;
	list(): Promise<{ header: Header }[]>;
	stat(id: string): Promise<{ header: Header } | undefined>;
	findLog?(id: string): Promise<unknown>;
	open(id: string, mode: "read"): Promise<{
		header: Header;
		inheritedEventCount: number;
		read(offset: number): Promise<{ events: SessionEvent[] }>;
		close(): Promise<void>;
	}>;
}

export interface SessionsCompat {
	get(id: string): Session | undefined;
	list(): Session[];
	flush(session: Session): Promise<void>;
	liveEntryFor(session: Session): unknown;
	detachEntered(entry: unknown): void;
	enter(session: Session): () => void;
	announce(session: Session): void;
}

export interface CacheSnapshot { asOfSeq: number; values: object }

export interface CacheCompat {
	checkpointRowsForHeader?(header: Header, options?: { acceptLowerFormatVersion?: boolean }): Record<string, { ver?: number; seq?: number; val?: unknown }> | undefined;
	write?(session: { id: string; header: Header; inheritedEventCount: number; readonlyView(): ReadonlySessionDataCompat }): Promise<void>;
	requireTable(): Pick<KvTable<string, CheckpointRecord>, "delete">;
}

export interface SessionProjectionsCompat {
	getProjectionsFromCache?(
		header: Header,
		keys?: readonly string[] | ReadonlySet<string>,
		options?: { acceptLowerFormatVersion?: boolean },
	): CacheSnapshot | undefined;
}

export interface ReadonlySessionDataCompat {
	header: Header;
	inheritedEventCount: number;
	persistedEventCount?: number;
	getStates(keys?: readonly string[]): unknown;
}

export interface SessionDataCompat {
	open?(id: string, options: { mode: "read" }): Promise<ReadonlySessionDataCompat>;
	getStatesFromCache?(header: Header, keys?: readonly string[], options?: { acceptLowerFormatVersion?: boolean }): CacheSnapshot | undefined;
}

interface HostServices {
	sessions: SessionsCompat;
	sessionPersistence: PersistenceCompat;
	sessionProjectionCache: CacheCompat;
	sessionProjections: SessionProjectionsCompat | undefined;
	sessionData: SessionDataCompat | undefined;
	spillStore: { root?: string };
	typert: { register(value: TypertContribution): unknown };
}

export interface HostContext extends Omit<Context, "get" | "sessionPersistence" | "emit"> {
	get<K extends keyof HostServices>(name: K): HostServices[K];
	sessionPersistence: PersistenceCompat;
	emit(event: "api-session/removed", sessionId: string): void;
}

/** DSH 0.4 WorkspaceRegistry 扩展点：Omit 宿主自有 deleteSession/environments 避免返回类型冲突。 */
export interface WorkspaceCompat extends Omit<WorkspaceRegistry, "archiveSession" | "unarchiveSession" | "deleteSession" | "environments"> {
	ctx: HostContext;
	host: { sessionPath?(id: string): string | undefined; candidateMatches?(id: string, path: string): boolean };
	headers: Map<string, Header>;
	sessionPaths?: Map<string, string>;
	missingSessionPaths?: Set<string>;
	invalidSessionPaths?: Set<string> | Map<string, string>;
	entities: Map<string, { record: WorkspaceRow; attachSession(id: string): Promise<unknown> }>;
	environments?: { mainDirectory?(environmentId: string): string };
	requireTable(): KvTable<string, WorkspaceRow>;
	requireState(): WorkspaceState;
	setState(state: WorkspaceState): Promise<void>;
	enqueueOperation<T>(operation: () => Promise<T>): Promise<T>;
	readSessionHeader(id: string): Promise<Header>;
	sessionKnown(id: string): Promise<boolean>;
	indexHeader?(header: Header): Promise<void>;
	indexHeaders(items: Header[]): Promise<void>;
	listStoredHeaders(): Promise<Header[]>;
}

export type WorkspaceConstructor = { new(ctx: Context): WorkspaceCompat };
