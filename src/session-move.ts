import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve } from "node:path";
import zlib from "node:zlib";

const ZSTD_MAGIC = 0xfd2fb528;
const CHECKSUM_OPTS = { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } };

export interface SessionMoveResult {
	ok: boolean; moved: boolean; alreadyCwd?: boolean; sessionId: string;
	toWorkspaceId: string; toWorkspaceTitle?: string; toWorkspacePath?: string; message?: string;
}
export interface WorkspaceEntityLike {
	id: string; title?: string; path: string; sessionIds: string[];
	attachSession(sessionId: string): Promise<void>; detachSession(sessionId: string): Promise<void>;
}
export interface SessionMoveContext {
	workspaceRegistry?: {
		list(): WorkspaceEntityLike[];
		readSessionHeader?(id: string): Promise<{ id?: string; cwd?: string; origin?: string; version?: number } | undefined>;
		sessionPaths?: Map<string, string>; headers?: Map<string, unknown>;
		invalidSessionPaths?: Map<string, unknown>; missingSessionPaths?: Set<string>;
	};
	sessionPersistence?: {
		name?: string; root?: string; config?: { root?: string };
		stat?(id: string): Promise<{ header?: { id?: string; cwd?: string; origin?: string; version?: number } | undefined }>;
		open?(id: string, access: "read"): Promise<{ header?: { id?: string; cwd?: string; origin?: string; version?: number }; read?(offset: number): Promise<{ events: unknown[] }>; close(): Promise<void> }>;
		locate?(header: { id: string; cwd?: string }): { kind: string; path: string } | undefined;
	};
	sessionProjectionCache?: { coldSnapshot?(sessionId: string): Promise<unknown> };
	sessions?: { get?(id: string): { running?: boolean; status?: string } | undefined };
	agents?: { get?(id: string): { status?: string; busy?: boolean } | undefined };
	logger?: { info?(m: string): void; warn?(m: string, ...a: unknown[]): void; error?(m: string, ...a: unknown[]): void };
}

function normalizePath(p: string | undefined): string | undefined {
	if (typeof p !== "string" || !p.trim()) return undefined;
	const norm = normalize(resolve(p)).replace(/[\\/]+$/, "");
	return process.platform === "win32" ? norm.toLowerCase() : norm;
}

function rawWorkspaceSessionIds(ws: WorkspaceEntityLike): readonly string[] {
	const raw = (ws as unknown as { record?: { sessionIds?: readonly string[] } }).record?.sessionIds;
	return Array.isArray(raw) ? raw : (Array.isArray(ws.sessionIds) ? ws.sessionIds : []);
}

function getInvalidState(entry?: unknown, id?: string): unknown {
	if (!entry || !id || typeof entry !== "object") return undefined;
	const e = entry as { get?: (k: string) => unknown; has?: (k: string) => boolean };
	return typeof e.get === "function" ? e.get(id) : (typeof e.has === "function" && e.has(id) ? true : undefined);
}

function restoreInvalidState(entry?: unknown, id?: string, state?: unknown): void {
	if (!entry || !id || typeof entry !== "object") return;
	const e = entry as { delete?: (k: string) => unknown; set?: (k: string, v: unknown) => unknown; add?: (k: string) => unknown };
	if (state === undefined) e.delete?.(id);
	else if (typeof e.set === "function") e.set(id, state);
	else if (typeof e.add === "function") e.add(id);
}

function scanFirstZstdFrame(buf: Buffer): { start: number; end: number } {
	if (buf.length < 4) throw new Error("会话工件数据过短，无法读取 zstd 头部");
	if (buf.readUInt32LE(0) !== ZSTD_MAGIC) throw new Error("会话工件不是合法的 zstd 格式");
	let offset = 4;
	if (offset >= buf.length) throw new Error("会话工件 zstd 帧不完整");
	const desc = buf.readUInt8(offset++);
	if ((desc & 0x18) !== 0) throw new Error("zstd 帧包含保留位");
	const fcs = desc >>> 6; const single = (desc & 0x20) !== 0; const checksum = (desc & 0x04) !== 0; const dict = desc & 0x03;
	const headerBytes = (single ? 0 : 1) + (dict === 3 ? 4 : dict) + (fcs === 0 ? (single ? 1 : 0) : 1 << fcs);
	if (buf.length - offset < headerBytes) throw new Error("zstd 头部被截断");
	offset += headerBytes;
	for (;;) {
		if (buf.length - offset < 3) throw new Error("zstd 块结构截断");
		const bh = buf.readUIntLE(offset, 3); offset += 3;
		const bt = (bh >>> 1) & 0x03;
		if (bt === 0x03) throw new Error("zstd 包含未知保留块类型");
		const size = bt === 0x01 ? 1 : bh >>> 3;
		if (buf.length - offset < size) throw new Error("zstd 块负载被截断");
		offset += size;
		if ((bh & 1) !== 0) break;
	}
	if (checksum) { if (buf.length - offset < 4) throw new Error("zstd 校验和被截断"); offset += 4; }
	return { start: 0, end: offset };
}

/** 非破坏性改写首行 cwd：zstd 仅重压首帧；纯文本按字节 0x0a 切片，零整文件 UTF-8 编解码。 */
export function rewriteSessionArtifactCwd(sourceBuffer: Buffer, targetCwd: string, isZstd: boolean): Buffer {
	if (isZstd) {
		const { end } = scanFirstZstdFrame(sourceBuffer);
		const text = zlib.zstdDecompressSync(sourceBuffer.subarray(0, end)).toString("utf8");
		const nl = text.indexOf("\n");
		const header = JSON.parse(nl >= 0 ? text.slice(0, nl) : text);
		header.cwd = targetCwd;
		return Buffer.concat([zlib.zstdCompressSync(Buffer.from(`${JSON.stringify(header)}\n`, "utf8"), CHECKSUM_OPTS), sourceBuffer.subarray(end)]);
	}
	const nl = sourceBuffer.indexOf(0x0a);
	const header = JSON.parse((nl >= 0 ? sourceBuffer.subarray(0, nl) : sourceBuffer).toString("utf8"));
	header.cwd = targetCwd;
	const headBuf = Buffer.from(`${JSON.stringify(header)}\n`, "utf8");
	return nl >= 0 ? Buffer.concat([headBuf, sourceBuffer.subarray(nl + 1)]) : headBuf;
}

async function refreshColdSnapshot(ctx: SessionMoveContext, sessionId: string, fallbackHeader: unknown) {
	const cold = ctx.sessionProjectionCache?.coldSnapshot;
	if (typeof cold !== "function") return;
	try {
		if (cold.length === 1) { await cold(sessionId); return; }
		if (typeof ctx.sessionPersistence?.open !== "function") return;
		const handle = await ctx.sessionPersistence.open(sessionId, "read");
		try {
			const { events } = typeof handle.read === "function" ? await handle.read(0) : { events: [] };
			const inherited = (handle as unknown as { inheritedEventCount?: number }).inheritedEventCount ?? 0;
			await (cold as unknown as (m: unknown, c: number, ev: unknown[]) => Promise<unknown>)(handle.header ?? fallbackHeader, inherited, events ?? []);
		} finally { await handle.close(); }
	} catch (err) { ctx.logger?.warn?.(`archive-manager: post-move coldSnapshot failed: ${String(err)}`); }
}

async function rollbackWorkspaceLinks(sessionId: string, target: WorkspaceEntityLike, hadTarget: boolean, attachedTarget: boolean, sources: WorkspaceEntityLike[], errors: unknown[]) {
	for (const ws of sources) {
		if (rawWorkspaceSessionIds(ws).includes(sessionId)) continue;
		try { await ws.attachSession(sessionId); if (!rawWorkspaceSessionIds(ws).includes(sessionId)) throw new Error(`原工作区未恢复会话关联：${ws.id}`); }
		catch (err) { errors.push(err); }
	}
	if (!errors.length && attachedTarget && !hadTarget && rawWorkspaceSessionIds(target).includes(sessionId)) {
		try { await target.detachSession(sessionId); } catch (err) { errors.push(err); }
	}
}

export async function moveSessionToWorkspace(ctx: SessionMoveContext, sessionId: string, targetWorkspaceId: string): Promise<SessionMoveResult> {
	if (typeof sessionId !== "string" || !sessionId.trim()) throw new TypeError("sessionId 必须是非空字符串");
	if (typeof targetWorkspaceId !== "string" || !targetWorkspaceId.trim()) throw new TypeError("targetWorkspaceId 必须是非空字符串");
	const cleanId = sessionId.trim(); const cleanWsId = targetWorkspaceId.trim();
	const registry = ctx.workspaceRegistry;
	if (!registry || typeof registry.list !== "function") throw new Error("工作区注册表服务不可用");
	const allWorkspaces = registry.list();
	const targetWs = allWorkspaces.find((w) => w.id === cleanWsId || (w as { workspaceId?: string }).workspaceId === cleanWsId || w.path === cleanWsId);
	if (!targetWs) throw new Error(`目标工作区不存在: ${cleanWsId}`);
	const targetPath = targetWs.path ?? (targetWs as unknown as { record?: { path?: string } }).record?.path;

	const live = ctx.sessions?.get?.(cleanId); const agent = ctx.agents?.get?.(cleanId);
	if (live?.running || live?.status === "running" || live?.status === "ongoing" || agent?.busy || agent?.status === "running") {
		throw new Error("该会话正处于执行或运行状态，请等待完成后再移动。");
	}

	const persistence = ctx.sessionPersistence;
	let header = typeof registry.readSessionHeader === "function" ? await registry.readSessionHeader(cleanId) : undefined;
	if (!header && typeof persistence?.stat === "function") header = (await persistence.stat(cleanId))?.header;
	if (!header && typeof persistence?.open === "function") {
		try { const h = await persistence.open(cleanId, "read"); header = h.header; await h.close(); } catch {}
	}
	if (!header) throw new Error(`无法获取会话 ${cleanId} 的元数据，请刷新后重试。`);
	if (header.origin === "subagent") throw new Error("子代理（subagent）会话不支持跨工作区移动。");

	const curCwd = normalizePath(header.cwd); const tgtCwd = normalizePath(targetPath);
	const tgtNorm = normalizePath(targetWs.path) ?? tgtCwd;
	const sources = allWorkspaces.filter((ws) => ((ws.id && targetWs.id) ? ws.id !== targetWs.id : normalizePath(ws.path) !== tgtNorm) && rawWorkspaceSessionIds(ws).includes(cleanId));
	const hadTarget = rawWorkspaceSessionIds(targetWs).includes(cleanId);
	const prevPath = registry.sessionPaths?.get(cleanId);
	const prevInvalid = getInvalidState(registry.invalidSessionPaths, cleanId);
	const wasMissing = registry.missingSessionPaths?.has(cleanId) ?? false;

	const restoreIndexes = (restoreHeader: boolean) => {
		if (restoreHeader && header) registry.headers?.set(cleanId, header);
		if (prevPath === undefined) registry.sessionPaths?.delete(cleanId); else registry.sessionPaths?.set(cleanId, prevPath);
		restoreInvalidState(registry.invalidSessionPaths, cleanId, prevInvalid);
		if (wasMissing) registry.missingSessionPaths?.add(cleanId); else registry.missingSessionPaths?.delete(cleanId);
	};
	const linkWorkspaces = async (attempted: WorkspaceEntityLike[], onAttached: () => void) => {
		await targetWs.attachSession(cleanId);
		if (!rawWorkspaceSessionIds(targetWs).includes(cleanId)) throw new Error("目标工作区未保留会话关联，已取消移动。");
		onAttached();
		for (const ws of sources) { attempted.push(ws); await ws.detachSession(cleanId); }
	};

	if (curCwd && tgtCwd && curCwd === tgtCwd) {
		const attempted: WorkspaceEntityLike[] = []; let attached = false;
		try { await linkWorkspaces(attempted, () => { attached = true; }); }
		catch (err) {
			const rbErrs: unknown[] = [];
			await rollbackWorkspaceLinks(cleanId, targetWs, hadTarget, attached, attempted, rbErrs);
			if (rbErrs.length) throw new AggregateError([err, ...rbErrs], `移动失败，且未能完整恢复工作区关联：${String(err)}`);
			restoreIndexes(false); throw err;
		}
		registry.sessionPaths?.set(cleanId, targetPath);
		await refreshColdSnapshot(ctx, cleanId, header);
		return { ok: true, moved: true, alreadyCwd: true, sessionId: cleanId, toWorkspaceId: cleanWsId, toWorkspaceTitle: targetWs.title || cleanWsId, toWorkspacePath: targetPath };
	}

	const requireReleased = () => {
		if (ctx.sessions?.get?.(cleanId) || ctx.agents?.get?.(cleanId)) throw new Error("该会话仍被宿主持有，无法跨目录移动。请先关闭该会话再重试。");
	};
	requireReleased();
	if (!persistence || typeof persistence.locate !== "function") throw new Error("当前持久化后端不支持物理定位，无法跨工作区移动会话。");
	const srcLoc = persistence.locate({ id: cleanId, cwd: header.cwd });
	const tgtLoc = persistence.locate({ id: cleanId, cwd: targetPath });
	if (!srcLoc?.path || !tgtLoc?.path) throw new Error("持久化后端无法定位会话工件路径。");
	const srcDir = dirname(srcLoc.path); const tgtDir = dirname(tgtLoc.path);
	if (await stat(tgtLoc.path).then(() => true, () => false)) throw new Error(`目标工作区已存在同名会话工件，拒绝覆盖: ${tgtLoc.path}`);

	const root = persistence.root ?? persistence.config?.root;
	const backupRoot = root ? join(dirname(resolve(root)), "dsham-move-backup") : join(dirname(srcDir), ".dsham-move-backup");
	await mkdir(backupRoot, { recursive: true });
	const backupDir = join(backupRoot, `${encodeURIComponent(cleanId).replace(/%/g, "~")}-${process.pid}-${Date.now()}`);

	const isZstd = srcLoc.path.endsWith(".zstd");
	const newBytes = rewriteSessionArtifactCwd(await readFile(srcLoc.path), targetPath, isZstd);
	const headerText = isZstd
		? zlib.zstdDecompressSync(newBytes.subarray(0, scanFirstZstdFrame(newBytes).end)).toString("utf8")
		: newBytes.subarray(0, Math.min(newBytes.length, 65536)).toString("utf8");
	const f0 = JSON.parse(headerText.split("\n")[0]);
	if (f0.id !== cleanId || f0.cwd !== targetPath) throw new Error("迁移前校验失败：数据改写验证未通过。");
	requireReleased();

	const attempted: WorkspaceEntityLike[] = [];
	let attached = false; let stageFile: string | null = null; let movedSrc = false;
	try {
		await rename(srcDir, backupDir); movedSrc = true;
		await mkdir(tgtDir, { recursive: true });
		stageFile = join(tgtDir, `.stage-${process.pid}-${Date.now()}`);
		await writeFile(stageFile, newBytes);
		await rename(stageFile, tgtLoc.path); stageFile = null;
		if ((await stat(tgtLoc.path)).size === 0) throw new Error("目标写入工件为空");
		const nextHeader = { ...header, cwd: targetPath };
		registry.sessionPaths?.set(cleanId, targetPath);
		registry.headers?.set(cleanId, nextHeader);
		registry.invalidSessionPaths?.delete(cleanId);
		await linkWorkspaces(attempted, () => { attached = true; });
		await refreshColdSnapshot(ctx, cleanId, nextHeader);
	} catch (err) {
		const rbErrs: unknown[] = [];
		if (stageFile) await rm(stageFile, { force: true }).catch(() => {});
		await rm(tgtDir, { recursive: true, force: true }).catch(() => {});
		if (movedSrc) {
			try { await mkdir(dirname(srcDir), { recursive: true }); await rename(backupDir, srcDir); }
			catch (e) { rbErrs.push(e); }
		}
		restoreIndexes(true);
		await rollbackWorkspaceLinks(cleanId, targetWs, hadTarget, attached, attempted, rbErrs);
		if (rbErrs.length) throw new AggregateError([err, ...rbErrs], `物理移动失败，且未能完整恢复工件或工作区关联：${String(err)}`);
		throw err;
	}
	await rm(backupDir, { recursive: true, force: true }).catch(() => {});
	return { ok: true, moved: true, alreadyCwd: false, sessionId: cleanId, toWorkspaceId: cleanWsId, toWorkspaceTitle: targetWs.title || cleanWsId, toWorkspacePath: targetPath };
}
