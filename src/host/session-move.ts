import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve } from "node:path";
import zlib from "node:zlib";
import { resolveWorkspaceMainDirectory } from "../shared/contracts.js";
import { withReleasedSession } from "./session-lifecycle.js";

const ZSTD_MAGIC = 0xfd2fb528;
const CHECKSUM_OPTS = { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } };

export interface SessionMoveResult {
	ok: boolean;
	moved: boolean;
	alreadyCwd?: boolean;
	sessionId: string;
	toWorkspaceId: string;
	toWorkspaceTitle?: string;
	toWorkspacePath?: string;
	message?: string;
}

export interface WorkspaceEntityLike {
	id: string;
	title?: string;
	path?: string;
	defaultEnvironmentId?: string;
	sessionIds: string[];
	attachSession(sessionId: string): Promise<void>;
	detachSession(sessionId: string): Promise<void>;
}

export interface SessionMoveContext {
	workspaceRegistry?: {
		list(): WorkspaceEntityLike[];
		environments?: { mainDirectory?(environmentId: string): string };
		readSessionHeader?(id: string): Promise<{ id?: string; cwd?: string; origin?: string; version?: number } | undefined>;
		sessionPaths?: Map<string, string>;
		headers?: Map<string, unknown>;
		invalidSessionPaths?: Map<string, unknown>;
		missingSessionPaths?: Set<string>;
	};
	sessionPersistence?: {
		name?: string;
		root?: string;
		config?: { root?: string };
		stat?(id: string): Promise<{ header?: { id?: string; cwd?: string; origin?: string; version?: number } | undefined }>;
		open?(id: string, access: "read"): Promise<{
			header?: { id?: string; cwd?: string; origin?: string; version?: number };
			read?(offset: number): Promise<{ events: unknown[] }>;
			close(): Promise<void>;
		}>;
		locate?(header: { id: string; cwd?: string }): { kind: string; path: string } | undefined;
	};
	sessionProjectionCache?: {
		write?(session: { id: string; header: unknown; inheritedEventCount: number; readonlyView(): unknown }): Promise<void>;
	};
	sessionData?: {
		open?(id: string, options: { mode: "read" }): Promise<{ header: unknown; inheritedEventCount?: number }>;
	};
	sessions?: { get?(sessionId: string): { running?: boolean; status?: string } | undefined };
	agents?: { get?(sessionId: string): { status?: string; busy?: boolean } | undefined };
	sessionController?: { resolveAgent?(sessionId: string): Promise<{ agent?: unknown; error?: unknown }> };
	workingDirectory?: { set?(agent: unknown, path: string): Promise<unknown>; get?(session: unknown): string | undefined };
	logger?: { info?(msg: string): void; warn?(msg: string, ...args: unknown[]): void; error?(msg: string, ...args: unknown[]): void };
}

function normalizePath(p: string | undefined): string | undefined {
	if (typeof p !== "string" || p.trim() === "") return undefined;
	const norm = normalize(resolve(p)).replace(/[\\/]+$/, "");
	return process.platform === "win32" ? norm.toLowerCase() : norm;
}

function rawWorkspaceSessionIds(ws: WorkspaceEntityLike): readonly string[] {
	const raw = (ws as unknown as { record?: { sessionIds?: readonly string[] } }).record?.sessionIds;
	return Array.isArray(raw) ? raw : (Array.isArray(ws.sessionIds) ? ws.sessionIds : []);
}

function getInvalidSessionState(entry?: unknown, id?: string): unknown {
	if (!entry || !id || typeof entry !== "object") return undefined;
	const e = entry as { get?: (k: string) => unknown; has?: (k: string) => boolean };
	if (typeof e.get === "function") return e.get(id);
	if (typeof e.has === "function" && e.has(id)) return true;
	return undefined;
}

function restoreInvalidSessionState(entry?: unknown, id?: string, state?: unknown): void {
	if (!entry || !id || typeof entry !== "object") return;
	const e = entry as { delete?: (k: string) => unknown; set?: (k: string, v: unknown) => unknown; add?: (k: string) => unknown };
	if (state === undefined) e.delete?.(id);
	else if (typeof e.set === "function") e.set(id, state);
	else if (typeof e.add === "function") e.add(id);
}

/** DSH 0.4+ 移动后刷新投影缓存：使用 sessionData.open(mode:'read') + cache.write。 */
async function refreshMovedSessionCache(ctx: SessionMoveContext, sessionId: string, fallbackHeader: unknown): Promise<void> {
	const cache = ctx.sessionProjectionCache;
	if (!cache || typeof cache.write !== "function" || typeof ctx.sessionData?.open !== "function") return;
	try {
		const data = await ctx.sessionData.open(sessionId, { mode: "read" });
		await cache.write({
			id: sessionId,
			header: data.header ?? fallbackHeader,
			inheritedEventCount: data.inheritedEventCount ?? 0,
			readonlyView: () => data,
		});
	} catch (err) {
		ctx.logger?.warn?.(`archive-manager: post-move projection cache refresh failed: ${String(err)}`);
	}
}

function scanFirstZstdFrame(buf: Buffer): { start: number; end: number } {
	if (buf.length < 4) throw new Error("会话工件数据过短，无法读取 zstd 头部");
	if (buf.readUInt32LE(0) !== ZSTD_MAGIC) throw new Error("会话工件不是合法的 zstd 格式");
	let offset = 4;
	if (offset >= buf.length) throw new Error("会话工件 zstd 帧不完整");
	const descriptor = buf.readUInt8(offset++);
	if ((descriptor & 0x18) !== 0) throw new Error("zstd 帧包含保留位");
	const contentSizeFlag = descriptor >>> 6;
	const singleSegment = (descriptor & 0x20) !== 0;
	const checksum = (descriptor & 0x04) !== 0;
	const dictionaryFlag = descriptor & 0x03;
	const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
	const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
	const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
	if (buf.length - offset < remainingHeaderBytes) throw new Error("zstd 头部被截断");
	offset += remainingHeaderBytes;

	for (;;) {
		if (buf.length - offset < 3) throw new Error("zstd 块结构截断");
		const blockHeader = buf.readUIntLE(offset, 3);
		offset += 3;
		const lastBlock = (blockHeader & 1) !== 0;
		const blockType = (blockHeader >>> 1) & 0x03;
		const blockSize = blockHeader >>> 3;
		if (blockType === 0x03) throw new Error("zstd 包含未知保留块类型");
		const payloadBytes = blockType === 0x01 ? 1 : blockSize;
		if (buf.length - offset < payloadBytes) throw new Error("zstd 块负载被截断");
		offset += payloadBytes;
		if (lastBlock) break;
	}
	if (checksum) {
		if (buf.length - offset < 4) throw new Error("zstd 校验和被截断");
		offset += 4;
	}
	return { start: 0, end: offset };
}

export function rewriteSessionArtifactCwd(sourceBuffer: Buffer, targetCwd: string, isZstd: boolean): Buffer {
	if (isZstd) {
		const frame0Boundary = scanFirstZstdFrame(sourceBuffer);
		const decompressedHeader = zlib.zstdDecompressSync(sourceBuffer.subarray(0, frame0Boundary.end)).toString("utf8");
		const nlIndex = decompressedHeader.indexOf("\n");
		const headerObj = JSON.parse(nlIndex >= 0 ? decompressedHeader.slice(0, nlIndex) : decompressedHeader);
		headerObj.cwd = targetCwd;
		const newFrame0 = zlib.zstdCompressSync(Buffer.from(JSON.stringify(headerObj) + "\n", "utf8"), CHECKSUM_OPTS);
		return Buffer.concat([newFrame0, sourceBuffer.subarray(frame0Boundary.end)]);
	}
	const text = sourceBuffer.toString("utf8");
	const nlIndex = text.indexOf("\n");
	const headerObj = JSON.parse(nlIndex >= 0 ? text.slice(0, nlIndex) : text);
	headerObj.cwd = targetCwd;
	const rest = nlIndex >= 0 ? text.slice(nlIndex + 1) : "";
	return Buffer.from(JSON.stringify(headerObj) + "\n" + rest, "utf8");
}

function isWorkspaceSessionOwnedError(error: unknown): { owned: boolean; ownerId?: string } {
	if (!error || typeof error !== "object") return { owned: false };
	const code = "code" in error ? error.code : undefined;
	const name = "name" in error ? error.name : undefined;
	if (code === "WORKSPACE_SESSION_OWNED" || name === "WorkspaceSessionOwnedError") {
		const ownerId = "ownerId" in error && typeof error.ownerId === "string" ? error.ownerId : undefined;
		return { owned: true, ownerId };
	}
	return { owned: false };
}

async function transferWorkspaceOwnership(
	targetWorkspace: WorkspaceEntityLike,
	sourceWorkspaces: WorkspaceEntityLike[],
	cleanSessionId: string,
	attemptedSources: WorkspaceEntityLike[],
	onTargetAttached: () => void,
): Promise<void> {
	try {
		await targetWorkspace.attachSession(cleanSessionId);
	} catch (error) {
		const owned = isWorkspaceSessionOwnedError(error);
		if (!owned.owned || sourceWorkspaces.length === 0) throw error;
		if (!owned.ownerId || !sourceWorkspaces.some((ws) => ws.id === owned.ownerId)) throw error;
		// DSH 0.4 单一归属约束：先解绑来源工作区，再挂接目标工作区。
		for (const ws of sourceWorkspaces) {
			attemptedSources.push(ws);
			await ws.detachSession(cleanSessionId);
		}
		await targetWorkspace.attachSession(cleanSessionId);
	}
	if (!rawWorkspaceSessionIds(targetWorkspace).includes(cleanSessionId)) {
		throw new Error("目标工作区未保留会话关联，已取消移动。");
	}
	onTargetAttached();
	for (const ws of sourceWorkspaces) {
		if (attemptedSources.includes(ws)) continue;
		attemptedSources.push(ws);
		await ws.detachSession(cleanSessionId);
	}
}

async function rollbackWorkspaceOwnership(
	targetWorkspace: WorkspaceEntityLike,
	attemptedSources: WorkspaceEntityLike[],
	cleanSessionId: string,
	targetAttached: boolean,
	targetHadSession: boolean,
	rollbackErrors: unknown[],
): Promise<void> {
	let targetDetached = false;
	const tryDetachTarget = async (): Promise<boolean> => {
		if (targetDetached || !targetAttached || targetHadSession || !rawWorkspaceSessionIds(targetWorkspace).includes(cleanSessionId)) return true;
		try {
			await targetWorkspace.detachSession(cleanSessionId);
			if (rawWorkspaceSessionIds(targetWorkspace).includes(cleanSessionId)) {
				rollbackErrors.push(new Error(`目标工作区未解除会话关联：${targetWorkspace.id}`));
				return false;
			}
			targetDetached = true;
			return true;
		} catch (restoreError) {
			rollbackErrors.push(restoreError);
			return false;
		}
	};

	const pendingSources: WorkspaceEntityLike[] = [];
	for (const ws of attemptedSources) {
		if (rawWorkspaceSessionIds(ws).includes(cleanSessionId)) continue;
		try {
			await ws.attachSession(cleanSessionId);
			if (!rawWorkspaceSessionIds(ws).includes(cleanSessionId)) throw new Error(`原工作区未恢复会话关联：${ws.id}`);
		} catch (restoreError) {
			const owned = isWorkspaceSessionOwnedError(restoreError);
			if (owned.owned && typeof owned.ownerId === "string" && owned.ownerId.trim().length > 0 && owned.ownerId === targetWorkspace.id && targetAttached && !targetHadSession) {
				pendingSources.push(ws);
				continue;
			}
			rollbackErrors.push(restoreError);
		}
	}

	if (pendingSources.length > 0) {
		if (rollbackErrors.length > 0) {
			rollbackErrors.push(new Error(`存在其它未恢复错误，保留目标工作区关联以免丢失，未能恢复原工作区：${pendingSources.map((ws) => ws.id).join(", ")}`));
			return;
		}
		if (!(await tryDetachTarget())) {
			rollbackErrors.push(new Error(`目标工作区未解绑，未能恢复原工作区关联：${pendingSources.map((ws) => ws.id).join(", ")}`));
			return;
		}
		for (const ws of pendingSources) {
			if (rawWorkspaceSessionIds(ws).includes(cleanSessionId)) continue;
			try {
				await ws.attachSession(cleanSessionId);
				if (!rawWorkspaceSessionIds(ws).includes(cleanSessionId)) throw new Error(`原工作区未恢复会话关联：${ws.id}`);
			} catch (restoreError) {
				rollbackErrors.push(restoreError);
			}
		}
		return;
	}

	if (!rollbackErrors.length) await tryDetachTarget();
}

export async function moveSessionToWorkspace(
	ctx: SessionMoveContext,
	sessionId: string,
	targetWorkspaceId: string,
): Promise<SessionMoveResult> {
	if (typeof sessionId !== "string" || sessionId.trim() === "") throw new TypeError("sessionId 必须是非空字符串");
	if (typeof targetWorkspaceId !== "string" || targetWorkspaceId.trim() === "") throw new TypeError("targetWorkspaceId 必须是非空字符串");
	const cleanSessionId = sessionId.trim();
	const cleanTargetWsId = targetWorkspaceId.trim();

	const registry = ctx.workspaceRegistry;
	if (!registry || typeof registry.list !== "function") throw new Error("工作区注册表服务不可用");
	const wsPathCache = new Map<WorkspaceEntityLike, string | undefined>();
	const resolveWsPath = (ws: WorkspaceEntityLike): string | undefined => {
		if (wsPathCache.has(ws)) return wsPathCache.get(ws);
		const resolved = resolveWorkspaceMainDirectory(registry, ws, (error, envId) => {
			ctx.logger?.warn?.(`archive-manager: 无法解析工作区 "${ws.id}" 的环境主目录 "${envId}": ${String(error)}`);
		});
		wsPathCache.set(ws, resolved);
		return resolved;
	};
	const workspaceList = registry.list();
	const targetWorkspace = workspaceList.find((w) => w.id === cleanTargetWsId || (w as { workspaceId?: string }).workspaceId === cleanTargetWsId)
		?? workspaceList.find((w) => resolveWsPath(w) === cleanTargetWsId);
	if (!targetWorkspace) throw new Error(`目标工作区不存在: ${cleanTargetWsId}`);
	const targetPath = resolveWsPath(targetWorkspace);
	if (!targetPath) throw new Error(`目标工作区路径不可用: ${cleanTargetWsId}`);

	const liveSession = ctx.sessions?.get?.(cleanSessionId);
	const agent = ctx.agents?.get?.(cleanSessionId);
	if (liveSession?.running === true || liveSession?.status === "running" || liveSession?.status === "ongoing" || agent?.busy === true || agent?.status === "running") {
		throw new Error("该会话正处于执行或运行状态，请等待完成后再移动。");
	}

	const persistence = ctx.sessionPersistence;
	let header: { id?: string; cwd?: string; origin?: string; version?: number } | undefined;
	if (typeof registry.readSessionHeader === "function") header = await registry.readSessionHeader(cleanSessionId);
	if (!header && typeof persistence?.stat === "function") header = (await persistence.stat(cleanSessionId))?.header;
	if (!header && typeof persistence?.open === "function") {
		try {
			const handle = await persistence.open(cleanSessionId, "read");
			header = handle.header;
			await handle.close();
		} catch {}
	}
	if (!header) throw new Error(`无法获取会话 ${cleanSessionId} 的元数据，请刷新后重试。`);
	if (header.origin === "subagent") throw new Error("子代理（subagent）会话不支持跨工作区移动。");
	if (header.origin === "side") throw new Error("旁路（side）会话不支持跨工作区移动。");

	const currentNormalizedCwd = normalizePath(header.cwd);
	const targetNormalizedCwd = normalizePath(targetPath);
	const sourceWorkspaces = registry.list().filter((ws) => {
		const isOther = (ws.id && targetWorkspace.id) ? ws.id !== targetWorkspace.id : normalizePath(resolveWsPath(ws)) !== targetNormalizedCwd;
		return isOther && rawWorkspaceSessionIds(ws).includes(cleanSessionId);
	});

	if (currentNormalizedCwd && targetNormalizedCwd && currentNormalizedCwd === targetNormalizedCwd) {
		const targetHadSession = rawWorkspaceSessionIds(targetWorkspace).includes(cleanSessionId);
		const previousPath = registry.sessionPaths?.get(cleanSessionId);
		const previousInvalidPath = getInvalidSessionState(registry.invalidSessionPaths, cleanSessionId);
		const wasMissing = registry.missingSessionPaths?.has(cleanSessionId);
		const attemptedSources: WorkspaceEntityLike[] = [];
		let targetAttached = false;
		try {
			await transferWorkspaceOwnership(targetWorkspace, sourceWorkspaces, cleanSessionId, attemptedSources, () => { targetAttached = true; });
		} catch (error) {
			const rollbackErrors: unknown[] = [];
			await rollbackWorkspaceOwnership(targetWorkspace, attemptedSources, cleanSessionId, targetAttached, targetHadSession, rollbackErrors);
			if (rollbackErrors.length) throw new AggregateError([error, ...rollbackErrors], `移动失败，且未能完整恢复工作区关联：${String(error)}`);
			if (previousPath === undefined) registry.sessionPaths?.delete(cleanSessionId);
			else registry.sessionPaths?.set(cleanSessionId, previousPath);
			restoreInvalidSessionState(registry.invalidSessionPaths, cleanSessionId, previousInvalidPath);
			if (!wasMissing) registry.missingSessionPaths?.delete(cleanSessionId);
			else registry.missingSessionPaths?.add(cleanSessionId);
			throw error;
		}
		registry.sessionPaths?.set(cleanSessionId, targetPath);
		await refreshMovedSessionCache(ctx, cleanSessionId, header);
		return { ok: true, moved: true, alreadyCwd: true, sessionId: cleanSessionId, toWorkspaceId: cleanTargetWsId, toWorkspaceTitle: targetWorkspace.title || cleanTargetWsId, toWorkspacePath: targetPath };
	}

	return withReleasedSession(ctx, cleanSessionId, async () => {
		const requireReleasedSession = () => {
			if (ctx.sessions?.get?.(cleanSessionId) || ctx.agents?.get?.(cleanSessionId)) {
				throw new Error("该会话仍被宿主持有，无法跨目录移动。请先关闭该会话再重试。");
			}
		};
		requireReleasedSession();
		if (!persistence || typeof persistence.locate !== "function") throw new Error("当前持久化后端不支持物理定位，无法跨工作区移动会话。");
		const sourceLoc = persistence.locate({ id: cleanSessionId, cwd: header.cwd });
		const targetLoc = persistence.locate({ id: cleanSessionId, cwd: targetPath });
		if (!sourceLoc?.path || !targetLoc?.path) throw new Error("持久化后端无法定位会话工件路径。");

		const sourceLogPath = sourceLoc.path;
		const targetLogPath = targetLoc.path;
		const sourceSessionDir = dirname(sourceLogPath);
		const targetSessionDir = dirname(targetLogPath);
		try { await stat(targetLogPath); throw new Error(`目标工作区已存在同名会话工件，拒绝覆盖: ${targetLogPath}`); }
		catch (e) { if (e instanceof Error && e.message.includes("拒绝覆盖")) throw e; }

		const persistenceRoot = persistence.root ?? persistence.config?.root;
		const backupRoot = persistenceRoot ? join(dirname(resolve(persistenceRoot)), "dsham-move-backup") : join(dirname(sourceSessionDir), ".dsham-move-backup");
		await mkdir(backupRoot, { recursive: true });
		const backupDir = join(backupRoot, `${encodeURIComponent(cleanSessionId).replace(/%/g, "~")}-${process.pid}-${Date.now()}`);

		const isZstd = sourceLogPath.endsWith(".zstd");
		const newBytes = rewriteSessionArtifactCwd(await readFile(sourceLogPath), targetPath, isZstd);
		// 首帧轻量校验（避免整文件解压）
		if (isZstd) {
			const f0End = scanFirstZstdFrame(newBytes).end;
			const f0Obj = JSON.parse(zlib.zstdDecompressSync(newBytes.subarray(0, f0End)).toString("utf8").split("\n")[0]);
			if (f0Obj.id !== cleanSessionId || f0Obj.cwd !== targetPath) throw new Error("迁移前校验失败：数据改写验证未通过。");
		} else {
			const f0Obj = JSON.parse(newBytes.toString("utf8").split("\n")[0]);
			if (f0Obj.id !== cleanSessionId || f0Obj.cwd !== targetPath) throw new Error("迁移前校验失败：明文首行改写验证未通过。");
		}

		requireReleasedSession();
		const targetHadSession = rawWorkspaceSessionIds(targetWorkspace).includes(cleanSessionId);
		const previousPath = registry.sessionPaths?.get(cleanSessionId);
		const previousInvalidPath = getInvalidSessionState(registry.invalidSessionPaths, cleanSessionId);
		const wasMissing = registry.missingSessionPaths?.has(cleanSessionId) ?? false;
		const attemptedSources: WorkspaceEntityLike[] = [];
		let targetAttached = false;
		let stageFile: string | null = null;
		let sourceDirMoved = false;

		try {
			await rename(sourceSessionDir, backupDir);
			sourceDirMoved = true;
			await mkdir(targetSessionDir, { recursive: true });
			stageFile = join(targetSessionDir, `.stage-${process.pid}-${Date.now()}`);
			await writeFile(stageFile, newBytes);
			await rename(stageFile, targetLogPath);
			stageFile = null;

			const readback = await readFile(targetLogPath);
			if (readback.length === 0) throw new Error("目标写入工件为空");

			const targetHeader = { ...header, cwd: targetPath };
			registry.sessionPaths?.set(cleanSessionId, targetPath);
			registry.headers?.set(cleanSessionId, targetHeader);
			registry.invalidSessionPaths?.delete(cleanSessionId);

			await transferWorkspaceOwnership(targetWorkspace, sourceWorkspaces, cleanSessionId, attemptedSources, () => { targetAttached = true; });
			await refreshMovedSessionCache(ctx, cleanSessionId, targetHeader);
		} catch (error) {
			const rollbackErrors: unknown[] = [];
			if (stageFile) await rm(stageFile, { force: true }).catch(() => {});
			await rm(targetSessionDir, { recursive: true, force: true }).catch(() => {});
			if (sourceDirMoved) {
				try { await mkdir(dirname(sourceSessionDir), { recursive: true }); await rename(backupDir, sourceSessionDir); }
				catch (restoreErr) { rollbackErrors.push(restoreErr); }
			}
			registry.headers?.set(cleanSessionId, header);
			if (previousPath === undefined) registry.sessionPaths?.delete(cleanSessionId);
			else registry.sessionPaths?.set(cleanSessionId, previousPath);
			restoreInvalidSessionState(registry.invalidSessionPaths, cleanSessionId, previousInvalidPath);
			if (!wasMissing) registry.missingSessionPaths?.delete(cleanSessionId);
			else registry.missingSessionPaths?.add(cleanSessionId);
			await rollbackWorkspaceOwnership(targetWorkspace, attemptedSources, cleanSessionId, targetAttached, targetHadSession, rollbackErrors);
			if (rollbackErrors.length) throw new AggregateError([error, ...rollbackErrors], `物理移动失败，且未能完整恢复工件或工作区关联：${String(error)}`);
			throw error;
		}

		await rm(backupDir, { recursive: true, force: true }).catch(() => {});
		return { ok: true, moved: true, alreadyCwd: false, sessionId: cleanSessionId, toWorkspaceId: cleanTargetWsId, toWorkspaceTitle: targetWorkspace.title || cleanTargetWsId, toWorkspacePath: targetPath };
	}, { targetPath });
}
