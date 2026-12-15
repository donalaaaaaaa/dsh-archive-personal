import type { Context } from "@deepseek-ai/cordis";
import type { Session, SessionHeader, SessionEvent } from "@deepseek-ai/dsh-session";
import type { WorkspaceRegistry, WorkspaceRecord, WorkspaceDomainState } from "@deepseek-ai/dsh-workspace";
import type { CheckpointRecord } from "@deepseek-ai/dsh-session-projection-cache";
import type { KvTable } from "@deepseek-ai/dsh-storage-domain";
import type { TypertContribution } from "@deepseek-ai/dsh-typert-registry";

/** 宿主版本兼容层类型定义。 */
export type Header = Omit<SessionHeader, "id"> & { id: string; header?: Header };
export type WorkspaceRow = Omit<WorkspaceRecord, "sessionIds"> & { sessionIds: string[] };
export type WorkspaceState = Omit<WorkspaceDomainState, "workspaceIds" | "archivedSessionIds" | "pinnedSessionIds"> & {
	workspaceIds: string[];
	archivedSessionIds: string[];
	pinnedSessionIds: string[];
};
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
	prepare?(id: string): Promise<{ session: Session; [Symbol.dispose](): void }>;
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
interface CacheCompat {
	/** 0.2 代读取入口；0.3 起被 sessionData.getStatesFromCache 取代，故为可选。 */
	cachedSnapshot?(meta: Header): { asOfSeq: number; values: object } | undefined;
	/** 0.2 代冷重建入口；0.3 起官方不再提供，故为可选。 */
	coldSnapshot?(meta: Header, inheritedEventCount: number, events: SessionEvent[]): { asOfSeq: number; values: object };
	requireTable(): Pick<KvTable<string, CheckpointRecord>, "delete">;
}
/** 0.3 代起，投影缓存快照的解码移动到 sessionData 上执行。 */
export interface SessionDataCompat {
	getStatesFromCache?(header: Header, keys?: readonly string[], options?: { acceptLowerFormatVersion?: boolean }): { asOfSeq: number; states: object } | undefined;
}
interface HostServices {
	sessions: SessionsCompat;
	sessionPersistence: PersistenceCompat;
	sessionProjectionCache: CacheCompat;
	sessionData?: SessionDataCompat;
	spillStore: { root?: string };
	typert: { register(value: TypertContribution): unknown };
}
export interface HostContext extends Omit<Context, "get" | "sessionPersistence" | "emit"> {
	get<K extends keyof HostServices>(name: K): HostServices[K];
	sessionPersistence: PersistenceCompat;
	emit(event: "api-session/removed", sessionId: string): void;
}
export interface WorkspaceCompat extends Omit<WorkspaceRegistry, "archiveSession" | "unarchiveSession"> {
	ctx: HostContext;
	host: { sessionPath?(id: string): string | undefined; candidateMatches?(id: string, path: string): boolean };
	headers: Map<string, Header>;
	sessionPaths: Map<string, string>;
	missingSessionPaths?: Set<string>;
	invalidSessionPaths: Set<string> | Map<string, string>;
	entities: Map<string, { record: WorkspaceRow; attachSession(id: string): Promise<unknown> }>;
	requireTable(): KvTable<string, WorkspaceRow>;
	requireState(): WorkspaceState;
	setState(state: WorkspaceState): Promise<void>;
	enqueueOperation<T>(operation: () => Promise<T>): Promise<T>;
	readSessionHeader(id: string): Promise<Header>;
	sessionKnown(id: string): Promise<boolean>;
	indexHeader(header: Header): Promise<void>;
	indexHeaders(items: Header[]): Promise<void>;
	listStoredHeaders(): Promise<Header[]>;
}
export type WorkspaceConstructor = { new(ctx: Context): WorkspaceCompat };
