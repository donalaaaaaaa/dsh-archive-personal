import type { Context } from "@deepseek-ai/cordis";
import { bindArchiveManagerRemote, installArchiveWorkspace } from "./workspace.js";
import { installSessionLifecycle } from "./session-lifecycle.js";
import { ArchiveService } from "./archive-service.js";
import { installArchiveTools } from "./archive-tools.js";

/**
 * 根宿主安装入口（DSH 0.4+）。
 * 归档能力以无侵入 overlay 挂在官方 workspaceRegistry 上；4 个安全归档 Agent 工具按需延迟挂载。
 */
const inject = ["workspaceRegistry", "sessionPersistence", "typert"];

export interface HostInstallOptions {
	isArchiveToolsEnabled?: () => boolean;
	subscribeArchiveToolsEnabled?: (listener: () => void) => (() => void) | void;
}

type ToolsHostLike = {
	get?(name: string): unknown;
	on?(event: string, listener: (...args: never[]) => unknown): () => void;
	logger?: { warn?(message: string): void };
};

async function apply(ctx: Context, options?: HostInstallOptions) {
	const uninstallWorkspace = installArchiveWorkspace(ctx.workspaceRegistry);
	let alive = true;
	let unbindRemote = () => {};
	let uninstallLifecycle = () => {};
	let stopAgentsFiber: (() => void) | undefined;
	let stopServiceFiber: (() => void) | undefined;
	let unsubscribeArchiveTools: (() => void) | undefined;
	let disposeArchiveService: () => Promise<void> = async () => {};
	let storageCtxRef: Context | undefined;
	let service: ArchiveService | undefined;
	let agentCtxRef: ToolsHostLike | undefined;
	let stopTools: (() => void) | undefined;
	let toolsMounted = false;

	const isToolsEnabled = (): boolean => {
		if (typeof options?.isArchiveToolsEnabled !== "function") return true;
		try { return options.isArchiveToolsEnabled() !== false; }
		catch (error) { ctx.logger?.warn?.(`archive-manager: failed to read archiveToolsEnabled: ${String(error)}`); return true; }
	};

	const unmountTools = () => {
		const disposer = stopTools;
		stopTools = undefined;
		toolsMounted = false;
		if (typeof disposer === "function") {
			try { disposer(); }
			catch (error) { ctx.logger?.warn?.(`archive-manager: failed to dispose archive tools: ${String(error)}`); }
		}
	};

	const syncArchiveTools = () => {
		if (!alive || !storageCtxRef || !service || !agentCtxRef || !isToolsEnabled()) {
			unmountTools();
			return;
		}
		if (toolsMounted) return;
		try {
			stopTools = installArchiveTools(agentCtxRef, service);
			toolsMounted = true;
		} catch (err) {
			stopTools = undefined;
			toolsMounted = false;
			storageCtxRef.logger?.warn?.(`archive-manager: archive tools skipped: ${String(err)}`);
		}
	};

	const runUninstallLifecycle = () => {
		const fn = uninstallLifecycle;
		uninstallLifecycle = () => {};
		try { fn(); } catch {}
	};

	if (typeof ctx.inject === "function") {
		const agentsFiber = ctx.inject(["agents"], (agentCtx) => {
			const scopedAgentCtx = agentCtx as unknown as ToolsHostLike;
			agentCtxRef = scopedAgentCtx;
			uninstallLifecycle = installSessionLifecycle(agentCtx as unknown as { agents?: unknown });
			syncArchiveTools();
			return () => {
				if (agentCtxRef === scopedAgentCtx) {
					agentCtxRef = undefined;
					unmountTools();
				}
				runUninstallLifecycle();
			};
		});
		stopAgentsFiber = () => { try { (agentsFiber as unknown as { dispose?: () => void })?.dispose?.(); } catch {} };
	} else if (ctx.get?.("agents") || (ctx as unknown as { agents?: unknown }).agents) {
		agentCtxRef = ctx as unknown as ToolsHostLike;
		uninstallLifecycle = installSessionLifecycle(ctx as unknown as { agents?: unknown });
		syncArchiveTools();
	}

	const mountArchiveService = (hostCtx: Context) => {
		const localService = ArchiveService.createLazy(hostCtx as unknown as {
			get(name: string): unknown;
			on?(event: string, listener: (...args: never[]) => unknown): () => void;
			logger?: { warn?(message: string): void };
		});
		storageCtxRef = hostCtx;
		service = localService;
		syncArchiveTools();

		let disposePromise: Promise<void> | undefined;
		return () => {
			if (storageCtxRef === hostCtx) storageCtxRef = undefined;
			if (service === localService) { service = undefined; unmountTools(); }
			return (disposePromise ??= localService.dispose());
		};
	};

	if (typeof ctx.inject === "function") {
		const serviceFiber = ctx.inject(["storageDomain"], (storageCtx) => {
			const stop = mountArchiveService(storageCtx);
			disposeArchiveService = stop;
			return stop;
		});
		stopServiceFiber = () => { try { (serviceFiber as unknown as { dispose?: () => void })?.dispose?.(); } catch {} };
	}

	if (typeof options?.subscribeArchiveToolsEnabled === "function") {
		const unsub = options.subscribeArchiveToolsEnabled(syncArchiveTools);
		if (typeof unsub === "function") unsubscribeArchiveTools = () => { try { unsub(); } catch {} };
	}

	const dispose = async () => {
		alive = false;
		try { unbindRemote(); } finally {
			try { unsubscribeArchiveTools?.(); } finally {
				try { unmountTools(); } finally {
					try { stopAgentsFiber?.(); } finally {
						try { stopServiceFiber?.(); await disposeArchiveService(); } finally {
							try { runUninstallLifecycle(); } finally { uninstallWorkspace(); }
						}
					}
				}
			}
		}
	};
	try { unbindRemote = bindArchiveManagerRemote(ctx); }
	catch (error) { await dispose(); throw error; }
	return dispose;
}

export { apply, inject };
