import { ArchiveToolError, isExternalImSessionId } from "./archive-policy.js";

/** 4 个安全归档 Agent 工具按需挂载与卸载（DSH 0.4+）。 */

interface ToolAgentLike {
	readonly id: string;
	readonly session?: {
		readonly id?: string;
		readonly header?: { readonly origin?: unknown; readonly delegationDepth?: unknown };
	};
	readonly options?: { readonly subagentDepth?: unknown };
	readonly ctx?: {
		effect?(fn: () => (() => void) | void, label?: string): () => void;
		tools?: { register(definition: unknown): () => void };
	};
}

interface ArchiveToolsServiceLike {
	resolveWorkspaceForSession(sessionId: string): string | undefined;
	list(caller: { sessionId: string; principalRef: string; workspaceId?: string; agent?: unknown }, args: unknown, signal?: AbortSignal): Promise<unknown>;
	archiveSessions(caller: { sessionId: string; principalRef: string; workspaceId?: string; agent?: unknown }, args: unknown, signal?: AbortSignal): Promise<unknown>;
	history(caller: { sessionId: string; principalRef: string; workspaceId?: string; agent?: unknown }, args: unknown, signal?: AbortSignal): Promise<unknown>;
	restore(caller: { sessionId: string; principalRef: string; workspaceId?: string; agent?: unknown }, args: unknown, signal?: AbortSignal): Promise<unknown>;
}

interface ToolsHostContext {
	get?(name: string): unknown;
	on?(event: string, listener: (...args: never[]) => unknown): () => void;
	logger?: { warn?(message: string): void };
}

export function isEligibleArchiveAgent(agent: unknown): agent is ToolAgentLike {
	if (!agent || typeof agent !== "object") return false;
	const candidate = agent as ToolAgentLike;
	const id = String(candidate.id ?? "");
	if (id.length === 0 || isExternalImSessionId(id)) return false;
	const header = candidate.session?.header;
	const origin = header?.origin;
	if (origin !== undefined && origin !== "" && origin !== "rewind") return false;
	if (typeof header?.delegationDepth === "number" && header.delegationDepth > 0) return false;
	if (typeof candidate.options?.subagentDepth === "number" && candidate.options.subagentDepth > 0) return false;
	return true;
}

const renderJson = (_args: unknown, value: unknown): { type: "text"; text: string }[] => [{ type: "text", text: JSON.stringify(value) }];

function serializeToolError(error: unknown) {
	if (error instanceof ArchiveToolError) {
		return {
			ok: false,
			error: { code: error.code, retryable: error.retryable, message: error.message, ...(error.batchId === undefined ? {} : { batchId: error.batchId }) },
		};
	}
	return { ok: false, error: { code: "UNSUPPORTED", retryable: false, message: "归档工具暂时不可用，请前往「设置 → 个人归档」手动操作。" } };
}

function registerToolsForAgent(service: ArchiveToolsServiceLike, agent: ToolAgentLike): () => void {
	const tools = agent.ctx?.tools;
	if (!tools || typeof tools.register !== "function") return () => {};
	const disposers: (() => void)[] = [];
	const register = (definition: unknown) => {
		const dispose = tools.register(definition);
		if (typeof dispose === "function") disposers.push(dispose);
	};
	const callerOf = (exec: { agent?: unknown; callId?: unknown }) => {
		const sessionId = String(agent.session?.id ?? agent.id);
		const workspaceId = service.resolveWorkspaceForSession(sessionId);
		return {
			sessionId,
			principalRef: "owner",
			...(workspaceId === undefined ? {} : { workspaceId }),
			...(exec.callId === undefined ? {} : { callId: exec.callId }),
			agent: exec.agent ?? agent,
		};
	};
	const output = { schema: { type: "object", additionalProperties: true }, render: renderJson };
	const run = async (exec: { agent?: unknown; callId?: unknown; signal?: AbortSignal }, fn: (caller: ReturnType<typeof callerOf>) => Promise<unknown>) => {
		if (exec.agent !== agent || exec.signal?.aborted) return { ok: false, error: { code: "CANCELLED", retryable: false, message: "操作已取消。" } };
		try { return await fn(callerOf(exec)); }
		catch (error) { return serializeToolError(error); }
	};

	try {
		register({
			name: "archive_list",
			description: "只读查询工作区清单（state='workspaces'）、会话列表（unarchived | archived）或试算闲置归档候选（idle，默认）。idle 试算返回临时 planId（5 分钟有效），不会写入或归档任何会话。",
			parameters: {
				type: "object", additionalProperties: false,
				properties: {
					state: { type: "string", enum: ["idle", "unarchived", "archived", "workspaces"] },
					workspaceId: { type: "string" },
					days: { type: "integer" },
					limit: { type: "integer" },
					cursor: { type: "string" },
				},
			},
			output,
			isConcurrencySafe: () => true,
			execute: (args: unknown, exec: { agent?: unknown; callId?: unknown; signal?: AbortSignal }) => run(exec, (caller) => service.list(caller, args, exec.signal)),
		});
		register({
			name: "archive_sessions",
			description: "提交 archive_list(state='idle') 返回的 planId 进行安全批量归档（自动保护收藏、置顶、运行中、等待交互、活跃子代理、冷却期与定时任务会话，禁止强停和永久删除）。",
			parameters: {
				type: "object", additionalProperties: false, required: ["planId"],
				properties: { planId: { type: "string" }, sessionIds: { type: "array", items: { type: "string" } } },
			},
			output,
			isConcurrencySafe: () => false,
			execute: (args: unknown, exec: { agent?: unknown; callId?: unknown; signal?: AbortSignal }) => run(exec, (caller) => service.archiveSessions(caller, args, exec.signal)),
		});
		register({
			name: "archive_history",
			description: "查看由工具或定时任务创建的归档/恢复批次记录。传 batchId 可查看详情及仍可恢复的会话 ID（与 limit/cursor 互斥）。",
			parameters: {
				type: "object", additionalProperties: false,
				properties: { workspaceId: { type: "string" }, batchId: { type: "string" }, limit: { type: "integer" }, cursor: { type: "string" } },
			},
			output,
			isConcurrencySafe: () => true,
			execute: (args: unknown, exec: { agent?: unknown; callId?: unknown; signal?: AbortSignal }) => run(exec, (caller) => service.history(caller, args, exec.signal)),
		});
		register({
			name: "archive_restore",
			description: "预览或执行会话恢复（mode: preview | execute）。preview 需 batchId 或 sessionIds；execute 仅接受 preview 返回的 planId。",
			parameters: {
				type: "object", additionalProperties: false,
				properties: {
					mode: { type: "string", enum: ["preview", "execute"] },
					workspaceId: { type: "string" },
					batchId: { type: "string" },
					sessionIds: { type: "array", items: { type: "string" } },
					planId: { type: "string" },
				},
			},
			output,
			isConcurrencySafe: () => false,
			execute: (args: unknown, exec: { agent?: unknown; callId?: unknown; signal?: AbortSignal }) => run(exec, (caller) => service.restore(caller, args, exec.signal)),
		});
	} catch (error) {
		for (const dispose of disposers.reverse()) try { dispose(); } catch {}
		throw error;
	}
	return () => { for (const dispose of disposers.reverse()) try { dispose(); } catch {} };
}

export function installArchiveTools(ctx: ToolsHostContext, service: ArchiveToolsServiceLike): () => void {
	const mounted = new Map<object, () => void>();
	let alive = true;
	let stopCreated: (() => void) | undefined;
	let stopDisposed: (() => void) | undefined;

	const cleanup = () => {
		if (!alive) return;
		alive = false;
		try { stopCreated?.(); } catch {}
		stopCreated = undefined;
		try { stopDisposed?.(); } catch {}
		stopDisposed = undefined;
		for (const dispose of [...mounted.values()].reverse()) try { dispose(); } catch {}
		mounted.clear();
	};

	const mountAgent = (agent: unknown) => {
		if (!alive || !agent || typeof agent !== "object" || mounted.has(agent) || !isEligibleArchiveAgent(agent)) return;
		const register = () => registerToolsForAgent(service, agent);
		const dispose = typeof agent.ctx?.effect === "function" ? agent.ctx.effect(register, "dsh-archive-personal: archive tools") : register();
		mounted.set(agent, typeof dispose === "function" ? dispose : () => {});
	};

	try {
		const agents = ctx.get?.("agents") as { list?: () => readonly unknown[]; roots?: () => readonly unknown[] } | undefined;
		const existing = typeof agents?.roots === "function" ? agents.roots() : typeof agents?.list === "function" ? agents.list() : [];
		for (const agent of existing) mountAgent(agent);
		if (typeof ctx.on === "function") {
			stopCreated = ctx.on("agent/created", (ev: { agent?: unknown }) => { mountAgent(ev?.agent); });
			stopDisposed = ctx.on("agent/disposed", (ev: { agent?: unknown }) => { if (ev?.agent && typeof ev.agent === "object") mounted.delete(ev.agent); });
		}
	} catch (error) {
		cleanup();
		throw error;
	}
	return cleanup;
}
