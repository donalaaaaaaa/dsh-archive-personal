import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { SessionId } from "@deepseek-ai/dsh-session";
import {
	ArchiveToolError,
	MAX_PLANS_PER_SESSION,
	PLAN_TTL_MS,
	classifyCandidate,
	decodeCursor,
	encodeCursor,
	isAutomationSessionId,
	parseArchiveHistoryArgs,
	parseArchiveListArgs,
	parseArchiveRestoreArgs,
	parseArchiveSessionsArgs,
	sortIdleCandidates,
	stableSerialize,
	type ArchiveExclusionReason,
} from "./archive-policy.js";
import {
	buildCandidateFacts,
	buildWorkspaceOwnershipIndex,
	lifecycleRefForHeader,
	readProtectionSnapshot,
	resolveUniqueWorkspaceOwner,
	type StoredHeaderLike,
} from "./archive-facts.js";
import { ArchiveJournal, summarizeBatch } from "./archive-journal.js";

export interface ArchiveCaller {
	readonly sessionId: string;
	readonly principalRef: string;
	readonly workspaceId?: string;
	readonly agent?: unknown;
	readonly callId?: unknown;
}

type SessionAccessLevel = "read-only" | "workspace-write" | "full-access" | "unknown";
interface PermissionPresetsServiceLike { current?(session: unknown): string }
interface SandboxPolicyServiceLike { resolve?(request?: { session?: unknown }): { mode?: string } | undefined; overrideOf?(session: unknown): string | undefined }
interface PreviewPlanBase {
	readonly planId: string;
	readonly kind: "archive" | "restore";
	readonly principalRef: string;
	readonly callerSessionId: string;
	readonly workspaceId: string;
	readonly createdAt: number;
	readonly expiresAt: number;
	claimedBatchId?: string;
	claimedSubsetKey?: string;
}
interface ArchivePreviewPlan extends PreviewPlanBase {
	readonly kind: "archive";
	readonly days: number;
	readonly asOf: number;
	readonly candidates: readonly { readonly sessionId: string; readonly lifecycleRef: string; readonly updatedAt: number }[];
}
interface RestorePreviewPlan extends PreviewPlanBase {
	readonly kind: "restore";
	readonly sourceBatchId: string | null;
	readonly candidates: readonly { readonly sessionId: string; readonly lifecycleRef: string }[];
}
interface ActiveAttributionToken {
	readonly opId: string;
	readonly kind: "archive" | "restore";
	readonly sessionId: string;
	recheck?: () => Promise<string | undefined>;
	archivedObserved: boolean;
	unarchivingObserved: boolean;
}
interface ApprovalServiceLike {
	readonly config?: { readonly policy?: string };
	overrideOf?(session: unknown): string | undefined;
	request?(req: { agent: unknown; toolName: string; callId?: unknown; reason?: string; signal?: AbortSignal }): Promise<string>;
}
interface RegistryLike {
	list(): readonly { readonly id: string; readonly title?: string; readonly sessionIds?: readonly string[] }[];
	readonly archivedSessionIds: readonly string[];
	readonly pinnedSessionIds: readonly string[];
	archiveSession(id: unknown): Promise<void>;
	unarchiveSession(id: unknown): Promise<unknown>;
	favoriteSessionsReadOnly?(): Promise<{ favoriteSessionIds: string[] }>;
	archivedWorkspacesReadOnly?(): Promise<{ archivedWorkspaces: { workspaceId: string }[] }>;
}
interface HostContextLike {
	get(name: string): unknown;
	on?(event: string, listener: (...args: never[]) => unknown): () => void;
	logger?: { warn?(message: string): void };
}

const hashPayload = (value: unknown) => createHash("sha256").update(stableSerialize(value)).digest("hex").slice(0, 32);
const incExcluded = (map: Partial<Record<ArchiveExclusionReason, number>>, reason: ArchiveExclusionReason) => { map[reason] = (map[reason] ?? 0) + 1; };

function hasArchiveAttributionEvents(reg: RegistryLike | undefined): boolean {
	if (!reg) return false;
	let archiveSawReal = false, archiveHasEvent = false, archiveCallsFollowUp = false, followUpHasEvent = false, unarchiveSawReal = false, unarchiveHasEvent = false;
	let cursor: object | null = reg as object;
	while (cursor) {
		const archiveDesc = Object.getOwnPropertyDescriptor(cursor, "archiveSession");
		if (typeof archiveDesc?.value === "function") {
			const src = Function.prototype.toString.call(archiveDesc.value);
			if (src.includes("enqueueOperation")) archiveSawReal = true;
			if (src.includes("workspace/session-archived")) archiveHasEvent = true;
			if (src.includes("admitArchiveFollowUp")) archiveCallsFollowUp = true;
		}
		const followUpDesc = Object.getOwnPropertyDescriptor(cursor, "admitArchiveFollowUp");
		if (typeof followUpDesc?.value === "function" && Function.prototype.toString.call(followUpDesc.value).includes("workspace/session-archived")) followUpHasEvent = true;
		const unarchiveDesc = Object.getOwnPropertyDescriptor(cursor, "unarchiveSession");
		if (typeof unarchiveDesc?.value === "function") {
			const src = Function.prototype.toString.call(unarchiveDesc.value);
			if (src.includes("enqueueOperation")) unarchiveSawReal = true;
			if (src.includes("workspace/session-unarchiving")) unarchiveHasEvent = true;
		}
		cursor = Object.getPrototypeOf(cursor);
	}
	return (!archiveSawReal || archiveHasEvent || (archiveCallsFollowUp && followUpHasEvent)) && (!unarchiveSawReal || unarchiveHasEvent);
}

/** DSH 0.4 安全对话/定时归档服务：承接 archive_list / archive_sessions / archive_history / archive_restore。 */
export class ArchiveService {
	private readonly ctx: HostContextLike;
	private journalInstance: ArchiveJournal | undefined;
	private journalPromise: Promise<ArchiveJournal> | undefined;
	private readonly now: () => number;
	private readonly profileRef: string;
	private readonly als = new AsyncLocalStorage<ActiveAttributionToken>();
	private readonly plansBySession = new Map<string, (ArchivePreviewPlan | RestorePreviewPlan)[]>();
	private readonly inFlightRequests = new Map<string, Promise<unknown>>();
	private readonly unsubs: (() => void)[] = [];
	private disposed = false;
	private inFlight = 0;
	private drainResolvers: (() => void)[] = [];

	private constructor(ctx: HostContextLike, journal: ArchiveJournal | undefined, options: { now?: () => number; profileRef?: string }) {
		this.ctx = ctx;
		this.journalInstance = journal;
		this.now = options.now ?? Date.now;
		this.profileRef = options.profileRef ?? "default";
		this.installHooks();
	}

	static createLazy(ctx: HostContextLike, options: { now?: () => number; profileRef?: string } = {}): ArchiveService {
		return new ArchiveService(ctx, undefined, options);
	}

	static async create(ctx: HostContextLike, options: { now?: () => number; profileRef?: string } = {}): Promise<ArchiveService> {
		return new ArchiveService(ctx, await ArchiveJournal.open(ctx as { get(name: string): unknown }, { now: options.now }), options);
	}

	private async ensureJournal(): Promise<ArchiveJournal> {
		if (this.journalInstance) return this.journalInstance;
		if (!this.journalPromise) {
			this.journalPromise = ArchiveJournal.open(this.ctx as { get(name: string): unknown }, { now: this.now })
				.then((opened) => { this.journalInstance = opened; return opened; })
				.catch((error) => { this.journalPromise = undefined; throw error; });
		}
		return this.journalPromise;
	}

	private get journal(): ArchiveJournal {
		if (!this.journalInstance) throw new ArchiveToolError("AUDIT_UNAVAILABLE", "归档日志尚未初始化。");
		return this.journalInstance;
	}

	private installHooks(): void {
		if (typeof this.ctx.on !== "function") return;
		const stopActivity = this.ctx.on("workspace/session-activity", async (ev: { sessionId?: string }, next: () => Promise<string[]>) => {
			const store = this.als.getStore();
			if (store && store.kind === "archive" && store.sessionId === String(ev?.sessionId ?? "") && store.recheck) {
				const reason = await store.recheck();
				if (reason !== undefined) return [`archive-recheck:${reason}`];
			}
			return await next();
		});
		const stopArchived = this.ctx.on("workspace/session-archived", (ev: { sessionId?: string }) => {
			const sid = String(ev?.sessionId ?? "");
			const store = this.als.getStore();
			if (store && store.kind === "archive" && store.sessionId === sid) { store.archivedObserved = true; return; }
			void this.ensureJournal().then((j) => j.recordExternalArchive(sid)).catch((err) => this.ctx.logger?.warn?.(`archive-manager: failed to record external archive: ${String(err)}`));
		});
		const stopUnarchiving = this.ctx.on("workspace/session-unarchiving", (ev: { sessionId?: string }) => {
			const sid = String(ev?.sessionId ?? "");
			const store = this.als.getStore();
			if (store && store.kind === "restore" && store.sessionId === sid) { store.unarchivingObserved = true; return; }
			void this.ensureJournal().then((j) => j.recordExternalUnarchive(sid, "external_unarchiving")).catch((err) => this.ctx.logger?.warn?.(`archive-manager: failed to record external unarchive: ${String(err)}`));
		});
		for (const s of [stopActivity, stopArchived, stopUnarchiving]) if (typeof s === "function") this.unsubs.push(s);
	}

	private assertAlive(): void { if (this.disposed) throw new ArchiveToolError("UNSUPPORTED", "归档服务已卸载，请稍后重试。"); }

	private registry(): RegistryLike {
		const reg = this.ctx.get("workspaceRegistry") as RegistryLike | undefined;
		if (!reg || typeof reg.list !== "function") throw new ArchiveToolError("UNSUPPORTED", "宿主工作区注册表不可用。");
		return reg;
	}

	resolveWorkspaceForSession(sessionId: string): string | undefined {
		const reg = this.ctx.get("workspaceRegistry") as RegistryLike | undefined;
		if (!reg || typeof reg.list !== "function") return undefined;
		const owner = resolveUniqueWorkspaceOwner(buildWorkspaceOwnershipIndex(reg, new Set()), sessionId);
		return owner.unique ? owner.workspaceId : undefined;
	}

	private resolveSessionAccess(caller: ArchiveCaller): SessionAccessLevel {
		const session = (caller.agent as { session?: unknown } | undefined)?.session;
		const presets = this.ctx.get("permissionPresets") as PermissionPresetsServiceLike | undefined;
		if (session && typeof presets?.current === "function") {
			try {
				const current = presets.current(session);
				if (current === "danger-full-access") return "full-access";
				if (current === "read-only") return "read-only";
				if (current === "workspace-write" || current === "auto") return "workspace-write";
			} catch {}
		}
		const sandboxPolicy = this.ctx.get("sandboxPolicy") as SandboxPolicyServiceLike | undefined;
		if (sandboxPolicy) {
			try {
				const mode = typeof sandboxPolicy.resolve === "function"
					? sandboxPolicy.resolve(session ? { session } : {})?.mode
					: session && typeof sandboxPolicy.overrideOf === "function" ? sandboxPolicy.overrideOf(session) : undefined;
				if (mode === "danger-full-access") return "full-access";
				if (mode === "read-only") return "read-only";
				if (mode === "workspace-write") return "workspace-write";
			} catch {}
		}
		return "unknown";
	}

	private resolveTargetWorkspace(caller: ArchiveCaller, requestedWorkspaceId?: string): string {
		const access = this.resolveSessionAccess(caller);
		if (access === "full-access" && requestedWorkspaceId !== undefined) return requestedWorkspaceId;
		const trustedWs = caller.workspaceId ?? this.resolveWorkspaceForSession(caller.sessionId);
		if (!trustedWs) throw new ArchiveToolError("SCOPE_DENIED", "当前会话没有唯一的工作区归属，请指定 workspaceId（需 Full access）或在工作区会话中调用。");
		if (requestedWorkspaceId !== undefined && requestedWorkspaceId !== trustedWs) {
			throw new ArchiveToolError("SCOPE_DENIED", "当前权限仅允许操作会话所属的工作区；如需跨工作区操作，请切换到 Full access。");
		}
		return trustedWs;
	}

	private async readHeaders(): Promise<Map<string, StoredHeaderLike>> {
		const persistence = this.ctx.get("sessionPersistence") as { list?: () => Promise<{ header: StoredHeaderLike }[]> } | undefined;
		if (!persistence || typeof persistence.list !== "function") throw new ArchiveToolError("PROTECTION_UNAVAILABLE", "宿主会话持久化列表不可用，已阻止扫描。");
		const map = new Map<string, StoredHeaderLike>();
		for (const entry of await persistence.list()) if (entry?.header?.id) map.set(String(entry.header.id), entry.header);
		const sessions = this.ctx.get("sessions") as { list?: () => { id?: string; header?: StoredHeaderLike }[] } | undefined;
		if (typeof sessions?.list === "function") {
			for (const s of sessions.list()) if (s?.id && s.header && !map.has(String(s.id))) map.set(String(s.id), s.header);
		}
		return map;
	}

	private savePlan(plan: ArchivePreviewPlan | RestorePreviewPlan): void {
		const list = this.plansBySession.get(plan.callerSessionId) ?? [];
		list.push(plan);
		while (list.length > MAX_PLANS_PER_SESSION) list.shift();
		this.plansBySession.set(plan.callerSessionId, list);
	}

	private findPlan(caller: ArchiveCaller, planId: string, kind: "archive" | "restore"): ArchivePreviewPlan | RestorePreviewPlan {
		const plan = this.plansBySession.get(caller.sessionId)?.find((p) => p.planId === planId && p.kind === kind);
		if (!plan || plan.principalRef !== caller.principalRef) throw new ArchiveToolError("NOT_FOUND", "预览计划不存在或已失效，请重新预览。");
		if (this.resolveSessionAccess(caller) !== "full-access") {
			const trustedWs = caller.workspaceId ?? this.resolveWorkspaceForSession(caller.sessionId);
			if (!trustedWs || plan.workspaceId !== trustedWs) throw new ArchiveToolError("POLICY_CHANGED", "工作区已切换或当前权限不再允许操作该工作区，请重新预览。");
		}
		if (this.now() >= plan.expiresAt && !plan.claimedBatchId) throw new ArchiveToolError("PLAN_EXPIRED", "预览已过期，请重新预览。");
		return plan;
	}

	private async authorizeWrite(caller: ArchiveCaller, toolName: string, reason: string, signal?: AbortSignal): Promise<void> {
		if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");
		const access = this.resolveSessionAccess(caller);
		if (access === "read-only") throw new ArchiveToolError("SCOPE_DENIED", "当前会话为只读权限，禁止执行归档或恢复操作。");
		if (access === "full-access") return;
		const approval = this.ctx.get("approval") as ApprovalServiceLike | undefined;
		if (!approval || typeof approval.request !== "function") {
			throw new ArchiveToolError("CONFIRMATION_REQUIRED", "当前宿主无法提供可信确认弹窗，请前往「设置 → 个人归档」手动操作。");
		}
		const session = (caller.agent as { session?: unknown } | undefined)?.session;
		const policy = (session ? approval.overrideOf?.(session) : undefined) ?? approval.config?.policy;
		if (policy !== "ask") {
			throw new ArchiveToolError("CONFIRMATION_REQUIRED", "当前会话处于非交互审批模式（never）且非 Full access 权限，无法代为批准写入。");
		}
		let outcome: string;
		try {
			outcome = await approval.request({
				agent: caller.agent ?? { id: caller.sessionId, session },
				toolName,
				...(caller.callId === undefined ? {} : { callId: caller.callId }),
				reason,
				...(signal ? { signal } : {}),
			});
		} catch {
			throw new ArchiveToolError("CONFIRMATION_REQUIRED", "当前无可用的交互确认窗口，请前往「设置 → 个人归档」手动操作。");
		}
		if (outcome === "allowed-once") return;
		if (outcome === "cancelled") throw new ArchiveToolError("CANCELLED", "用户已取消操作。");
		if (outcome === "rejected") throw new ArchiveToolError("DECLINED", "用户已拒绝本次操作。");
		throw new ArchiveToolError("CONFIRMATION_REQUIRED", "当前无可用的交互确认窗口，请前往「设置 → 个人归档」手动操作。");
	}

	private async runSerializedClaim<T>(requestKey: string, fn: () => Promise<T>): Promise<T> {
		const prev = this.inFlightRequests.get(requestKey) ?? Promise.resolve();
		const task = prev.then(() => fn(), () => fn());
		const tail = task.then(() => undefined, () => undefined);
		this.inFlightRequests.set(requestKey, tail);
		try { return await task; }
		finally { if (this.inFlightRequests.get(requestKey) === tail) this.inFlightRequests.delete(requestKey); }
	}

	private async runWithInFlight<T>(fn: () => Promise<T>): Promise<T> {
		this.assertAlive();
		this.inFlight++;
		try { return await fn(); }
		finally {
			this.inFlight--;
			if (this.inFlight === 0 && this.drainResolvers.length > 0) for (const r of this.drainResolvers.splice(0)) r();
		}
	}

	async list(caller: ArchiveCaller, rawArgs: unknown, signal?: AbortSignal) {
		this.assertAlive();
		if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");
		const args = parseArchiveListArgs(rawArgs);
		const reg = this.registry();
		const asOf = this.now();

		if (args.state === "workspaces") {
			const protection = await readProtectionSnapshot(reg, async () => new Set<string>());
			const ownership = buildWorkspaceOwnershipIndex(reg, protection.hiddenWorkspaceIds);
			const workspaces = [...ownership.workspaces.values()]
				.filter((ws) => !ws.hidden)
				.sort((a, b) => (a.workspaceId < b.workspaceId ? -1 : a.workspaceId > b.workspaceId ? 1 : 0))
				.map((ws) => {
					let archivedCount = 0, unarchivedCount = 0;
					for (const sid of ws.sessionIds) {
						const owner = resolveUniqueWorkspaceOwner(ownership, sid);
						if (!owner.unique || owner.workspaceId !== ws.workspaceId) continue;
						if (protection.archivedIds.has(sid)) archivedCount++;
						else unarchivedCount++;
					}
					return { workspaceId: ws.workspaceId, title: ws.title, unarchivedCount, archivedCount };
				});
			const binding = `${caller.principalRef}:${caller.sessionId}:workspaces`;
			const offset = args.cursor ? (decodeCursor(args.cursor, binding) ?? 0) : 0;
			const page = workspaces.slice(offset, offset + args.limit);
			const nextOffset = offset + page.length;
			return { ok: true, state: "workspaces" as const, asOf: new Date(asOf).toISOString(), items: page, nextCursor: nextOffset < workspaces.length ? encodeCursor({ offset: nextOffset, binding }) : null };
		}

		await this.ensureJournal();
		const protection = await readProtectionSnapshot(reg, () => this.journal.activeCooldownIds(asOf));
		const ownership = buildWorkspaceOwnershipIndex(reg, protection.hiddenWorkspaceIds);
		const workspaceId = this.resolveTargetWorkspace(caller, args.workspaceId);
		const wsEntry = ownership.workspaces.get(workspaceId);
		if (!wsEntry || wsEntry.hidden) throw new ArchiveToolError("NOT_FOUND", "当前工作区不可用或已隐藏归档。");
		const headers = await this.readHeaders();
		if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");

		if (args.state === "idle") {
			const days = args.days!;
			const excluded: Partial<Record<ArchiveExclusionReason, number>> = {};
			const eligibleItems: { sessionId: string; workspaceId: string; updatedAt: number; lifecycleRef: string }[] = [];
			const authorized = new Set([workspaceId]);
			for (const sid of wsEntry.sessionIds) {
				const header = headers.get(sid);
				const facts = buildCandidateFacts(this.ctx, sid, header, ownership, protection, { authorizedWorkspaceIds: authorized, callerSessionId: caller.sessionId });
				const res = classifyCandidate(facts, { asOf, days });
				if (res.eligible && facts.updatedAt !== undefined) eligibleItems.push({ sessionId: sid, workspaceId, updatedAt: facts.updatedAt, lifecycleRef: lifecycleRefForHeader(header) });
				else if (!res.eligible) incExcluded(excluded, res.reason);
			}
			const sorted = sortIdleCandidates(eligibleItems);
			const selected = sorted.slice(0, args.limit);
			const deferred = Math.max(0, sorted.length - selected.length);
			let planId: string | null = null;
			let expiresAt: string | null = null;
			let writeBlockedReason: string | undefined;
			if (selected.length > 0) {
				if (this.journal.isMonitoringPaused(asOf)) {
					writeBlockedReason = "监测曾中断，当前处于保守暂停冷却期，暂不创建写入计划。";
				} else {
					planId = `p_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
					const exp = asOf + PLAN_TTL_MS;
					expiresAt = new Date(exp).toISOString();
					this.savePlan({
						planId, kind: "archive", principalRef: caller.principalRef, callerSessionId: caller.sessionId, workspaceId, days, asOf, createdAt: asOf, expiresAt: exp,
						candidates: selected.map((i) => ({ sessionId: i.sessionId, lifecycleRef: i.lifecycleRef, updatedAt: i.updatedAt })),
					});
				}
			}
			return {
				ok: true, state: "idle" as const, workspaceId, asOf: new Date(asOf).toISOString(), days, eligible: sorted.length, deferred, excluded,
				items: selected.map((i) => ({ sessionId: i.sessionId, updatedAt: new Date(i.updatedAt).toISOString() })),
				planId, expiresAt, ...(writeBlockedReason ? { writeBlockedReason } : {}),
			};
		}

		const wantArchived = args.state === "archived";
		const rows: { sessionId: string; updatedAt: number }[] = [];
		for (const sid of wsEntry.sessionIds) {
			const owner = resolveUniqueWorkspaceOwner(ownership, sid);
			if (!owner.unique || owner.workspaceId !== workspaceId || protection.archivedIds.has(sid) !== wantArchived) continue;
			const header = headers.get(sid);
			const rawUpdated = typeof header?.updatedAt === "number" ? header.updatedAt : typeof header?.createdAt === "number" ? header.createdAt : 0;
			rows.push({ sessionId: sid, updatedAt: rawUpdated });
		}
		rows.sort((a, b) => b.updatedAt - a.updatedAt || (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0));
		const binding = `${caller.principalRef}:${caller.sessionId}:${workspaceId}:${args.state}`;
		const offset = args.cursor ? (decodeCursor(args.cursor, binding) ?? 0) : 0;
		const page = rows.slice(offset, offset + args.limit);
		const nextOffset = offset + page.length;
		return { ok: true, state: args.state, workspaceId, asOf: new Date(asOf).toISOString(), items: page.map((r) => ({ sessionId: r.sessionId, updatedAt: new Date(r.updatedAt).toISOString() })), nextCursor: nextOffset < rows.length ? encodeCursor({ offset: nextOffset, binding }) : null };
	}

	private assertWriteEventsSupported(): void {
		if (!hasArchiveAttributionEvents(this.ctx.get("workspaceRegistry") as RegistryLike | undefined)) {
			throw new ArchiveToolError("UNSUPPORTED", "当前宿主缺少归档/恢复事件契约，无法安全归因写入。");
		}
	}

	async archiveSessions(caller: ArchiveCaller, rawArgs: unknown, signal?: AbortSignal) {
		return this.runWithInFlight(async () => {
			await this.ensureJournal();
			this.assertWriteEventsSupported();
			const args = parseArchiveSessionsArgs(rawArgs);
			const plan = this.findPlan(caller, args.planId, "archive") as ArchivePreviewPlan;
			const candidateMap = new Map(plan.candidates.map((c) => [c.sessionId, c]));
			const chosenIds = args.sessionIds ?? plan.candidates.map((c) => c.sessionId);
			for (const sid of chosenIds) if (!candidateMap.has(sid)) throw new ArchiveToolError("INVALID_INPUT", "sessionIds 必须是本次预览候选的子集。");
			const subsetKey = [...chosenIds].sort().join(",");
			const requestKey = `chat:${this.profileRef}:${caller.principalRef}:archive:${plan.planId}`;
			const payloadHash = hashPayload({ planId: plan.planId, sessionIds: [...chosenIds].sort() });

			return this.runSerializedClaim(requestKey, async () => {
				const existingClaim = this.journal.findClaim(requestKey);
				if (existingClaim) {
					if (existingClaim.payloadHash !== payloadHash) throw new ArchiveToolError("CONFLICT", "该预览计划已被其他子集认领，请重新预览。");
					const batch = this.journal.getBatch(existingClaim.batchId);
					if (!batch) throw new ArchiveToolError("CONFLICT", "原批次已完成且历史已淘汰，禁止重复归档。");
					return { ok: true, ...summarizeBatch(batch) };
				}
				if (this.journal.isMonitoringPaused(this.now())) throw new ArchiveToolError("PROTECTION_UNAVAILABLE", "监测曾中断，当前处于保守暂停冷却期，已阻止归档。");
				await this.authorizeWrite(caller, "archive_sessions", `将归档工作区 ${plan.workspaceId} 中闲置满 ${plan.days} 天的 ${chosenIds.length} 条会话（可按批次恢复，不永久删除）。`, signal);
				if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");

				const batchId = `b_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
				const items = chosenIds.map((sid) => {
					const c = candidateMap.get(sid)!;
					return { sessionId: sid, lifecycleRef: c.lifecycleRef, observedUpdatedAt: c.updatedAt, days: plan.days };
				});
				const created = await this.journal.createBatch({
					batchId, action: "archive", source: isAutomationSessionId(caller.sessionId) ? "automation" : "chat",
					workspaceId: plan.workspaceId, principalRef: caller.principalRef, requestKey, payloadHash, items,
				});
				if (created.batchId !== batchId) return { ok: true, ...summarizeBatch(created) };
				plan.claimedBatchId = batchId;
				plan.claimedSubsetKey = subsetKey;

				const cancelled = await this.executeArchiveItems(batchId, items, { asOf: plan.asOf, authorizedWorkspaceIds: new Set([plan.workspaceId]), callerSessionId: caller.sessionId, signal });
				return { ok: true, ...summarizeBatch(await this.journal.finalizeBatch(batchId, cancelled)) };
			});
		});
	}

	private async executeArchiveItems(
		batchId: string,
		items: readonly { readonly sessionId: string; readonly lifecycleRef: string; readonly observedUpdatedAt?: number; readonly days?: number }[],
		options: { readonly asOf: number; readonly authorizedWorkspaceIds: ReadonlySet<string>; readonly callerSessionId?: string; readonly signal?: AbortSignal },
	): Promise<boolean> {
		const reg = this.registry();
		let cancelled = false;
		for (const item of items) {
			if (this.disposed || options.signal?.aborted) { cancelled = true; break; }
			try { await this.journal.markItemApplying(batchId, item.sessionId); }
			catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "无法写入批次执行记录，已停止操作。", { batchId }); }

			const token: ActiveAttributionToken = { opId: randomUUID(), kind: "archive", sessionId: item.sessionId, archivedObserved: false, unarchivingObserved: false };
			let skipReason: string | undefined;
			token.recheck = async () => {
				if (this.disposed || options.signal?.aborted) { skipReason = "cancelled"; return "cancelled"; }
				try {
					const protection = await readProtectionSnapshot(reg, () => this.journal.activeCooldownIds(this.now()));
					const ownership = buildWorkspaceOwnershipIndex(reg, protection.hiddenWorkspaceIds);
					const header = (await this.readHeaders()).get(item.sessionId);
					if (!header) { skipReason = "missing"; return "missing"; }
					if (lifecycleRefForHeader(header) !== item.lifecycleRef) { skipReason = "lifecycle_changed"; return "lifecycle_changed"; }
					const facts = buildCandidateFacts(this.ctx, item.sessionId, header, ownership, protection, { authorizedWorkspaceIds: options.authorizedWorkspaceIds, callerSessionId: options.callerSessionId });
					const res = classifyCandidate(facts, { asOf: options.asOf, days: item.days ?? 1 });
					if (!res.eligible) { skipReason = res.reason; return res.reason; }
					if (item.observedUpdatedAt !== undefined && facts.updatedAt !== item.observedUpdatedAt) { skipReason = "recent"; return "recent"; }
					return undefined;
				} catch {
					skipReason = "protection_unavailable";
					return "protection_unavailable";
				}
			};
			const safeSkip = async (reason: string) => { try { await this.journal.markItemSkipped(batchId, item.sessionId, reason); } catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "批次跳过状态落账失败，已停止操作。", { batchId }); } };
			const safeFail = async (reason: string) => { try { await this.journal.markItemFailed(batchId, item.sessionId, reason); } catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "批次失败状态落账失败，已停止操作。", { batchId }); } };

			try {
				await this.als.run(token, () => reg.archiveSession(SessionId(item.sessionId)));
			} catch (error) {
				if (skipReason === "cancelled") { await safeSkip("cancelled"); cancelled = true; break; }
				if (skipReason !== undefined) {
					await safeSkip(skipReason);
					if (skipReason === "protection_unavailable") break;
					continue;
				}
				if (error instanceof Error && error.name === "WorkspaceActiveSessionError") { await safeSkip("running"); continue; }
				await safeFail("host_rejected");
				continue;
			}
			if (token.archivedObserved) {
				try { await this.journal.markItemSucceeded(batchId, item.sessionId, { archiveNow: this.now() }); }
				catch { throw new ArchiveToolError("RESULT_UNKNOWN", "宿主已归档但批次落账失败，请先核对历史。", { batchId }); }
			} else {
				await safeSkip("already_archived");
			}
		}
		return cancelled;
	}

	async history(caller: ArchiveCaller, rawArgs: unknown, signal?: AbortSignal) {
		this.assertAlive();
		if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");
		await this.ensureJournal();
		const args = parseArchiveHistoryArgs(rawArgs);
		const workspaceId = this.resolveTargetWorkspace(caller, args.workspaceId);

		if (args.batchId !== undefined) {
			const batch = this.journal.getBatch(args.batchId);
			if (!batch || batch.workspaceId !== workspaceId) throw new ArchiveToolError("NOT_FOUND", "未找到当前工作区可见的该批次记录。");
			const reg = this.registry();
			const headers = await this.readHeaders();
			const archivedIds = new Set(reg.archivedSessionIds.map(String));
			const restorableIds = batch.action === "archive"
				? this.journal.restorableIdsForBatch(batch.batchId, (id) => headers.has(id) ? lifecycleRefForHeader(headers.get(id)) : undefined, archivedIds)
				: [];
			return {
				ok: true, ...summarizeBatch(batch), workspaceId: batch.workspaceId, source: batch.source, startedAt: batch.startedAt, finishedAt: batch.finishedAt, restorableIds,
				...(this.journal.historyEvicted ? { historyIncomplete: true } : {}),
			};
		}

		const batches = this.journal.listBatches(workspaceId);
		const binding = `${caller.principalRef}:${caller.sessionId}:${workspaceId}:history`;
		const offset = args.cursor ? (decodeCursor(args.cursor, binding) ?? 0) : 0;
		const limit = args.limit ?? 10;
		const page = batches.slice(offset, offset + limit);
		const nextOffset = offset + page.length;
		const reg = this.registry();
		const headers = await this.readHeaders();
		const archivedIds = new Set(reg.archivedSessionIds.map(String));
		return {
			ok: true,
			items: page.map((b) => {
				const s = summarizeBatch(b);
				const restorableIds = b.action === "archive"
					? this.journal.restorableIdsForBatch(b.batchId, (id) => headers.has(id) ? lifecycleRefForHeader(headers.get(id)) : undefined, archivedIds)
					: [];
				return { batchId: b.batchId, workspaceId: b.workspaceId, action: b.action, source: b.source, startedAt: b.startedAt, status: b.status, succeededCount: s.succeeded.length, restorableCount: restorableIds.length };
			}),
			nextCursor: nextOffset < batches.length ? encodeCursor({ offset: nextOffset, binding }) : null,
			...(this.journal.historyEvicted ? { historyIncomplete: true } : {}),
		};
	}

	async restore(caller: ArchiveCaller, rawArgs: unknown, signal?: AbortSignal) {
		this.assertAlive();
		if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");
		await this.ensureJournal();
		const args = parseArchiveRestoreArgs(rawArgs);

		if (args.mode === "preview") {
			const workspaceId = this.resolveTargetWorkspace(caller, args.workspaceId);
			const reg = this.registry();
			const headers = await this.readHeaders();
			const archivedIds = new Set(reg.archivedSessionIds.map(String));
			const ownership = buildWorkspaceOwnershipIndex(reg, new Set());
			const restorable: { sessionId: string; lifecycleRef: string }[] = [];
			const skipped: { sessionId: string; reason: string }[] = [];
			let sourceBatchId: string | null = null;

			if (args.batchId !== undefined) {
				const batch = this.journal.getBatch(args.batchId);
				if (!batch || batch.workspaceId !== workspaceId || batch.action !== "archive") throw new ArchiveToolError("NOT_FOUND", "未找到当前工作区可恢复的归档批次。");
				sourceBatchId = batch.batchId;
				const confirmedSucceeded = batch.items.filter((i) => i.state === "succeeded").map((i) => i.sessionId);
				const confirmedSet = new Set(confirmedSucceeded);
				for (const sid of args.sessionIds ?? confirmedSucceeded) {
					if (!confirmedSet.has(sid)) { skipped.push({ sessionId: sid, reason: "not_in_batch" }); continue; }
					if (!archivedIds.has(sid)) { skipped.push({ sessionId: sid, reason: "not_archived" }); continue; }
					const owner = resolveUniqueWorkspaceOwner(ownership, sid);
					if (!owner.unique || owner.workspaceId !== workspaceId) { skipped.push({ sessionId: sid, reason: "scope" }); continue; }
					const ref = headers.has(sid) ? lifecycleRefForHeader(headers.get(sid)) : "missing";
					if (!this.journal.canRestoreFromBatch(batch.batchId, sid, ref)) { skipped.push({ sessionId: sid, reason: "generation_invalidated" }); continue; }
					restorable.push({ sessionId: sid, lifecycleRef: ref });
				}
			} else {
				for (const sid of args.sessionIds ?? []) {
					const owner = resolveUniqueWorkspaceOwner(ownership, sid);
					if (!owner.unique || owner.workspaceId !== workspaceId) { skipped.push({ sessionId: sid, reason: "scope" }); continue; }
					if (!archivedIds.has(sid)) { skipped.push({ sessionId: sid, reason: "not_archived" }); continue; }
					restorable.push({ sessionId: sid, lifecycleRef: headers.has(sid) ? lifecycleRefForHeader(headers.get(sid)) : "missing" });
				}
			}

			const nowMs = this.now();
			let planId: string | null = null;
			let expiresAt: string | null = null;
			if (restorable.length > 0) {
				planId = `rp_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
				const exp = nowMs + PLAN_TTL_MS;
				expiresAt = new Date(exp).toISOString();
				this.savePlan({ planId, kind: "restore", principalRef: caller.principalRef, callerSessionId: caller.sessionId, workspaceId, sourceBatchId, createdAt: nowMs, expiresAt: exp, candidates: restorable });
			}
			return { ok: true, planId, expiresAt, sourceBatchId, restorableIds: restorable.map((r) => r.sessionId), skipped };
		}

		return this.runWithInFlight(async () => {
			this.assertWriteEventsSupported();
			const plan = this.findPlan(caller, args.planId, "restore") as RestorePreviewPlan;
			const requestKey = `chat:${this.profileRef}:${caller.principalRef}:restore:${plan.planId}`;
			const payloadHash = hashPayload({ planId: plan.planId });
			return this.runSerializedClaim(requestKey, async () => {
				const existingClaim = this.journal.findClaim(requestKey);
				if (existingClaim) {
					const batch = this.journal.getBatch(existingClaim.batchId);
					if (!batch) throw new ArchiveToolError("CONFLICT", "原恢复请求已完成但历史已淘汰。");
					return { ok: true, ...summarizeBatch(batch) };
				}
				await this.authorizeWrite(caller, "archive_restore", `将恢复工作区 ${plan.workspaceId} 中的 ${plan.candidates.length} 条已归档会话（不打开会话、不移动目录）。`, signal);
				if (signal?.aborted) throw new ArchiveToolError("CANCELLED", "操作已取消。");

				const batchId = `b_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
				const created = await this.journal.createBatch({
					batchId, action: "restore", source: isAutomationSessionId(caller.sessionId) ? "automation" : "chat",
					workspaceId: plan.workspaceId, principalRef: caller.principalRef, requestKey, payloadHash,
					...(plan.sourceBatchId === null ? {} : { sourceBatchId: plan.sourceBatchId }),
					items: plan.candidates.map((c) => ({ sessionId: c.sessionId, lifecycleRef: c.lifecycleRef })),
				});
				if (created.batchId !== batchId) return { ok: true, ...summarizeBatch(created) };
				plan.claimedBatchId = batchId;

				const reg = this.registry();
				let cancelled = false;
				for (const c of plan.candidates) {
					if (this.disposed || signal?.aborted) { cancelled = true; break; }
					try { await this.journal.markItemApplying(batchId, c.sessionId); }
					catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "无法写入恢复记录，已停止操作。", { batchId }); }
					const headers = await this.readHeaders();
					if (!new Set(reg.archivedSessionIds.map(String)).has(c.sessionId)) { await this.journal.markItemSkipped(batchId, c.sessionId, "not_archived"); continue; }
					if (plan.sourceBatchId !== null) {
						const ref = headers.has(c.sessionId) ? lifecycleRefForHeader(headers.get(c.sessionId)) : "missing";
						if (!this.journal.canRestoreFromBatch(plan.sourceBatchId, c.sessionId, ref)) { await this.journal.markItemSkipped(batchId, c.sessionId, "generation_invalidated"); continue; }
					}
					const token: ActiveAttributionToken = { opId: randomUUID(), kind: "restore", sessionId: c.sessionId, archivedObserved: false, unarchivingObserved: false };
					try {
						await this.als.run(token, () => reg.unarchiveSession(SessionId(c.sessionId)));
					} catch {
						try { await this.journal.markItemFailed(batchId, c.sessionId, "host_rejected"); }
						catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "恢复失败状态落账失败，已停止操作。", { batchId }); }
						continue;
					}
					if (token.unarchivingObserved && !reg.archivedSessionIds.map(String).includes(c.sessionId)) {
						try { await this.journal.markItemSucceeded(batchId, c.sessionId, { archiveNow: this.now(), isRestore: true }); }
						catch { throw new ArchiveToolError("RESULT_UNKNOWN", "宿主已恢复但批次落账失败，请先核对历史。", { batchId }); }
					} else {
						try { await this.journal.markItemSkipped(batchId, c.sessionId, "not_archived"); }
						catch { throw new ArchiveToolError("AUDIT_UNAVAILABLE", "恢复跳过状态落账失败，已停止操作。", { batchId }); }
					}
				}
				return { ok: true, ...summarizeBatch(await this.journal.finalizeBatch(batchId, cancelled)) };
			});
		});
	}

	async dispose(): Promise<void> {
		if (this.disposed) return;
		this.disposed = true;
		this.plansBySession.clear();
		if (this.inFlight > 0) await new Promise<void>((resolve) => this.drainResolvers.push(resolve));
		for (const stop of this.unsubs.splice(0).reverse()) try { stop(); } catch {}
		if (this.journalInstance) await this.journalInstance.close();
	}
}
