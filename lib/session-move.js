// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve } from "node:path";
import zlib from "node:zlib";
const ZSTD_MAGIC = 4247762216;
const CHECKSUM_OPTS = { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } };
function normalizePath(p) {
  if (typeof p !== "string" || !p.trim()) return void 0;
  const norm = normalize(resolve(p)).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? norm.toLowerCase() : norm;
}
function rawWorkspaceSessionIds(ws) {
  const raw = ws.record?.sessionIds;
  return Array.isArray(raw) ? raw : Array.isArray(ws.sessionIds) ? ws.sessionIds : [];
}
function getInvalidState(entry, id) {
  if (!entry || !id || typeof entry !== "object") return void 0;
  const e = entry;
  return typeof e.get === "function" ? e.get(id) : typeof e.has === "function" && e.has(id) ? true : void 0;
}
function restoreInvalidState(entry, id, state) {
  if (!entry || !id || typeof entry !== "object") return;
  const e = entry;
  if (state === void 0) e.delete?.(id);
  else if (typeof e.set === "function") e.set(id, state);
  else if (typeof e.add === "function") e.add(id);
}
function scanFirstZstdFrame(buf) {
  if (buf.length < 4) throw new Error("\u4F1A\u8BDD\u5DE5\u4EF6\u6570\u636E\u8FC7\u77ED\uFF0C\u65E0\u6CD5\u8BFB\u53D6 zstd \u5934\u90E8");
  if (buf.readUInt32LE(0) !== ZSTD_MAGIC) throw new Error("\u4F1A\u8BDD\u5DE5\u4EF6\u4E0D\u662F\u5408\u6CD5\u7684 zstd \u683C\u5F0F");
  let offset = 4;
  if (offset >= buf.length) throw new Error("\u4F1A\u8BDD\u5DE5\u4EF6 zstd \u5E27\u4E0D\u5B8C\u6574");
  const desc = buf.readUInt8(offset++);
  if ((desc & 24) !== 0) throw new Error("zstd \u5E27\u5305\u542B\u4FDD\u7559\u4F4D");
  const fcs = desc >>> 6;
  const single = (desc & 32) !== 0;
  const checksum = (desc & 4) !== 0;
  const dict = desc & 3;
  const headerBytes = (single ? 0 : 1) + (dict === 3 ? 4 : dict) + (fcs === 0 ? single ? 1 : 0 : 1 << fcs);
  if (buf.length - offset < headerBytes) throw new Error("zstd \u5934\u90E8\u88AB\u622A\u65AD");
  offset += headerBytes;
  for (; ; ) {
    if (buf.length - offset < 3) throw new Error("zstd \u5757\u7ED3\u6784\u622A\u65AD");
    const bh = buf.readUIntLE(offset, 3);
    offset += 3;
    const bt = bh >>> 1 & 3;
    if (bt === 3) throw new Error("zstd \u5305\u542B\u672A\u77E5\u4FDD\u7559\u5757\u7C7B\u578B");
    const size = bt === 1 ? 1 : bh >>> 3;
    if (buf.length - offset < size) throw new Error("zstd \u5757\u8D1F\u8F7D\u88AB\u622A\u65AD");
    offset += size;
    if ((bh & 1) !== 0) break;
  }
  if (checksum) {
    if (buf.length - offset < 4) throw new Error("zstd \u6821\u9A8C\u548C\u88AB\u622A\u65AD");
    offset += 4;
  }
  return { start: 0, end: offset };
}
function rewriteSessionArtifactCwd(sourceBuffer, targetCwd, isZstd) {
  if (isZstd) {
    const { end } = scanFirstZstdFrame(sourceBuffer);
    const text = zlib.zstdDecompressSync(sourceBuffer.subarray(0, end)).toString("utf8");
    const nl2 = text.indexOf("\n");
    const header2 = JSON.parse(nl2 >= 0 ? text.slice(0, nl2) : text);
    header2.cwd = targetCwd;
    return Buffer.concat([zlib.zstdCompressSync(Buffer.from(`${JSON.stringify(header2)}
`, "utf8"), CHECKSUM_OPTS), sourceBuffer.subarray(end)]);
  }
  const nl = sourceBuffer.indexOf(10);
  const header = JSON.parse((nl >= 0 ? sourceBuffer.subarray(0, nl) : sourceBuffer).toString("utf8"));
  header.cwd = targetCwd;
  const headBuf = Buffer.from(`${JSON.stringify(header)}
`, "utf8");
  return nl >= 0 ? Buffer.concat([headBuf, sourceBuffer.subarray(nl + 1)]) : headBuf;
}
async function refreshColdSnapshot(ctx, sessionId, fallbackHeader) {
  const cold = ctx.sessionProjectionCache?.coldSnapshot;
  if (typeof cold !== "function") return;
  try {
    if (cold.length === 1) {
      await cold(sessionId);
      return;
    }
    if (typeof ctx.sessionPersistence?.open !== "function") return;
    const handle = await ctx.sessionPersistence.open(sessionId, "read");
    try {
      const { events } = typeof handle.read === "function" ? await handle.read(0) : { events: [] };
      const inherited = handle.inheritedEventCount ?? 0;
      await cold(handle.header ?? fallbackHeader, inherited, events ?? []);
    } finally {
      await handle.close();
    }
  } catch (err) {
    ctx.logger?.warn?.(`archive-manager: post-move coldSnapshot failed: ${String(err)}`);
  }
}
async function rollbackWorkspaceLinks(sessionId, target, hadTarget, attachedTarget, sources, errors) {
  for (const ws of sources) {
    if (rawWorkspaceSessionIds(ws).includes(sessionId)) continue;
    try {
      await ws.attachSession(sessionId);
      if (!rawWorkspaceSessionIds(ws).includes(sessionId)) throw new Error(`\u539F\u5DE5\u4F5C\u533A\u672A\u6062\u590D\u4F1A\u8BDD\u5173\u8054\uFF1A${ws.id}`);
    } catch (err) {
      errors.push(err);
    }
  }
  if (!errors.length && attachedTarget && !hadTarget && rawWorkspaceSessionIds(target).includes(sessionId)) {
    try {
      await target.detachSession(sessionId);
    } catch (err) {
      errors.push(err);
    }
  }
}
async function moveSessionToWorkspace(ctx, sessionId, targetWorkspaceId) {
  if (typeof sessionId !== "string" || !sessionId.trim()) throw new TypeError("sessionId \u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
  if (typeof targetWorkspaceId !== "string" || !targetWorkspaceId.trim()) throw new TypeError("targetWorkspaceId \u5FC5\u987B\u662F\u975E\u7A7A\u5B57\u7B26\u4E32");
  const cleanId = sessionId.trim();
  const cleanWsId = targetWorkspaceId.trim();
  const registry = ctx.workspaceRegistry;
  if (!registry || typeof registry.list !== "function") throw new Error("\u5DE5\u4F5C\u533A\u6CE8\u518C\u8868\u670D\u52A1\u4E0D\u53EF\u7528");
  const allWorkspaces = registry.list();
  const targetWs = allWorkspaces.find((w) => w.id === cleanWsId || w.workspaceId === cleanWsId || w.path === cleanWsId);
  if (!targetWs) throw new Error(`\u76EE\u6807\u5DE5\u4F5C\u533A\u4E0D\u5B58\u5728: ${cleanWsId}`);
  const targetPath = targetWs.path ?? targetWs.record?.path;
  const live = ctx.sessions?.get?.(cleanId);
  const agent = ctx.agents?.get?.(cleanId);
  if (live?.running || live?.status === "running" || live?.status === "ongoing" || agent?.busy || agent?.status === "running") {
    throw new Error("\u8BE5\u4F1A\u8BDD\u6B63\u5904\u4E8E\u6267\u884C\u6216\u8FD0\u884C\u72B6\u6001\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u540E\u518D\u79FB\u52A8\u3002");
  }
  const persistence = ctx.sessionPersistence;
  let header = typeof registry.readSessionHeader === "function" ? await registry.readSessionHeader(cleanId) : void 0;
  if (!header && typeof persistence?.stat === "function") header = (await persistence.stat(cleanId))?.header;
  if (!header && typeof persistence?.open === "function") {
    try {
      const h = await persistence.open(cleanId, "read");
      header = h.header;
      await h.close();
    } catch {
    }
  }
  if (!header) throw new Error(`\u65E0\u6CD5\u83B7\u53D6\u4F1A\u8BDD ${cleanId} \u7684\u5143\u6570\u636E\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u8BD5\u3002`);
  if (header.origin === "subagent") throw new Error("\u5B50\u4EE3\u7406\uFF08subagent\uFF09\u4F1A\u8BDD\u4E0D\u652F\u6301\u8DE8\u5DE5\u4F5C\u533A\u79FB\u52A8\u3002");
  const curCwd = normalizePath(header.cwd);
  const tgtCwd = normalizePath(targetPath);
  const tgtNorm = normalizePath(targetWs.path) ?? tgtCwd;
  const sources = allWorkspaces.filter((ws) => (ws.id && targetWs.id ? ws.id !== targetWs.id : normalizePath(ws.path) !== tgtNorm) && rawWorkspaceSessionIds(ws).includes(cleanId));
  const hadTarget = rawWorkspaceSessionIds(targetWs).includes(cleanId);
  const prevPath = registry.sessionPaths?.get(cleanId);
  const prevInvalid = getInvalidState(registry.invalidSessionPaths, cleanId);
  const wasMissing = registry.missingSessionPaths?.has(cleanId) ?? false;
  const restoreIndexes = (restoreHeader) => {
    if (restoreHeader && header) registry.headers?.set(cleanId, header);
    if (prevPath === void 0) registry.sessionPaths?.delete(cleanId);
    else registry.sessionPaths?.set(cleanId, prevPath);
    restoreInvalidState(registry.invalidSessionPaths, cleanId, prevInvalid);
    if (wasMissing) registry.missingSessionPaths?.add(cleanId);
    else registry.missingSessionPaths?.delete(cleanId);
  };
  const linkWorkspaces = async (attempted2, onAttached) => {
    await targetWs.attachSession(cleanId);
    if (!rawWorkspaceSessionIds(targetWs).includes(cleanId)) throw new Error("\u76EE\u6807\u5DE5\u4F5C\u533A\u672A\u4FDD\u7559\u4F1A\u8BDD\u5173\u8054\uFF0C\u5DF2\u53D6\u6D88\u79FB\u52A8\u3002");
    onAttached();
    for (const ws of sources) {
      attempted2.push(ws);
      await ws.detachSession(cleanId);
    }
  };
  if (curCwd && tgtCwd && curCwd === tgtCwd) {
    const attempted2 = [];
    let attached2 = false;
    try {
      await linkWorkspaces(attempted2, () => {
        attached2 = true;
      });
    } catch (err) {
      const rbErrs = [];
      await rollbackWorkspaceLinks(cleanId, targetWs, hadTarget, attached2, attempted2, rbErrs);
      if (rbErrs.length) throw new AggregateError([err, ...rbErrs], `\u79FB\u52A8\u5931\u8D25\uFF0C\u4E14\u672A\u80FD\u5B8C\u6574\u6062\u590D\u5DE5\u4F5C\u533A\u5173\u8054\uFF1A${String(err)}`);
      restoreIndexes(false);
      throw err;
    }
    registry.sessionPaths?.set(cleanId, targetPath);
    await refreshColdSnapshot(ctx, cleanId, header);
    return { ok: true, moved: true, alreadyCwd: true, sessionId: cleanId, toWorkspaceId: cleanWsId, toWorkspaceTitle: targetWs.title || cleanWsId, toWorkspacePath: targetPath };
  }
  const requireReleased = () => {
    if (ctx.sessions?.get?.(cleanId) || ctx.agents?.get?.(cleanId)) throw new Error("\u8BE5\u4F1A\u8BDD\u4ECD\u88AB\u5BBF\u4E3B\u6301\u6709\uFF0C\u65E0\u6CD5\u8DE8\u76EE\u5F55\u79FB\u52A8\u3002\u8BF7\u5148\u5173\u95ED\u8BE5\u4F1A\u8BDD\u518D\u91CD\u8BD5\u3002");
  };
  requireReleased();
  if (!persistence || typeof persistence.locate !== "function") throw new Error("\u5F53\u524D\u6301\u4E45\u5316\u540E\u7AEF\u4E0D\u652F\u6301\u7269\u7406\u5B9A\u4F4D\uFF0C\u65E0\u6CD5\u8DE8\u5DE5\u4F5C\u533A\u79FB\u52A8\u4F1A\u8BDD\u3002");
  const srcLoc = persistence.locate({ id: cleanId, cwd: header.cwd });
  const tgtLoc = persistence.locate({ id: cleanId, cwd: targetPath });
  if (!srcLoc?.path || !tgtLoc?.path) throw new Error("\u6301\u4E45\u5316\u540E\u7AEF\u65E0\u6CD5\u5B9A\u4F4D\u4F1A\u8BDD\u5DE5\u4EF6\u8DEF\u5F84\u3002");
  const srcDir = dirname(srcLoc.path);
  const tgtDir = dirname(tgtLoc.path);
  if (await stat(tgtLoc.path).then(() => true, () => false)) throw new Error(`\u76EE\u6807\u5DE5\u4F5C\u533A\u5DF2\u5B58\u5728\u540C\u540D\u4F1A\u8BDD\u5DE5\u4EF6\uFF0C\u62D2\u7EDD\u8986\u76D6: ${tgtLoc.path}`);
  const root = persistence.root ?? persistence.config?.root;
  const backupRoot = root ? join(dirname(resolve(root)), "dsham-move-backup") : join(dirname(srcDir), ".dsham-move-backup");
  await mkdir(backupRoot, { recursive: true });
  const backupDir = join(backupRoot, `${encodeURIComponent(cleanId).replace(/%/g, "~")}-${process.pid}-${Date.now()}`);
  const isZstd = srcLoc.path.endsWith(".zstd");
  const newBytes = rewriteSessionArtifactCwd(await readFile(srcLoc.path), targetPath, isZstd);
  const headerText = isZstd ? zlib.zstdDecompressSync(newBytes.subarray(0, scanFirstZstdFrame(newBytes).end)).toString("utf8") : newBytes.subarray(0, Math.min(newBytes.length, 65536)).toString("utf8");
  const f0 = JSON.parse(headerText.split("\n")[0]);
  if (f0.id !== cleanId || f0.cwd !== targetPath) throw new Error("\u8FC1\u79FB\u524D\u6821\u9A8C\u5931\u8D25\uFF1A\u6570\u636E\u6539\u5199\u9A8C\u8BC1\u672A\u901A\u8FC7\u3002");
  requireReleased();
  const attempted = [];
  let attached = false;
  let stageFile = null;
  let movedSrc = false;
  try {
    await rename(srcDir, backupDir);
    movedSrc = true;
    await mkdir(tgtDir, { recursive: true });
    stageFile = join(tgtDir, `.stage-${process.pid}-${Date.now()}`);
    await writeFile(stageFile, newBytes);
    await rename(stageFile, tgtLoc.path);
    stageFile = null;
    if ((await stat(tgtLoc.path)).size === 0) throw new Error("\u76EE\u6807\u5199\u5165\u5DE5\u4EF6\u4E3A\u7A7A");
    const nextHeader = { ...header, cwd: targetPath };
    registry.sessionPaths?.set(cleanId, targetPath);
    registry.headers?.set(cleanId, nextHeader);
    registry.invalidSessionPaths?.delete(cleanId);
    await linkWorkspaces(attempted, () => {
      attached = true;
    });
    await refreshColdSnapshot(ctx, cleanId, nextHeader);
  } catch (err) {
    const rbErrs = [];
    if (stageFile) await rm(stageFile, { force: true }).catch(() => {
    });
    await rm(tgtDir, { recursive: true, force: true }).catch(() => {
    });
    if (movedSrc) {
      try {
        await mkdir(dirname(srcDir), { recursive: true });
        await rename(backupDir, srcDir);
      } catch (e) {
        rbErrs.push(e);
      }
    }
    restoreIndexes(true);
    await rollbackWorkspaceLinks(cleanId, targetWs, hadTarget, attached, attempted, rbErrs);
    if (rbErrs.length) throw new AggregateError([err, ...rbErrs], `\u7269\u7406\u79FB\u52A8\u5931\u8D25\uFF0C\u4E14\u672A\u80FD\u5B8C\u6574\u6062\u590D\u5DE5\u4EF6\u6216\u5DE5\u4F5C\u533A\u5173\u8054\uFF1A${String(err)}`);
    throw err;
  }
  await rm(backupDir, { recursive: true, force: true }).catch(() => {
  });
  return { ok: true, moved: true, alreadyCwd: false, sessionId: cleanId, toWorkspaceId: cleanWsId, toWorkspaceTitle: targetWs.title || cleanWsId, toWorkspacePath: targetPath };
}
export {
  moveSessionToWorkspace,
  rewriteSessionArtifactCwd
};
