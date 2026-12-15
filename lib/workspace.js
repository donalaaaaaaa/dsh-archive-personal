// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { symbols } from "@deepseek-ai/cordis";
import { bindTypertRemote, Remote } from "@deepseek-ai/dsh-typert-protocol";
import { WorkspaceRegistry } from "@deepseek-ai/dsh-workspace";
import { sessionDir } from "@deepseek-ai/dsh-spill-local";
import { defineDomain } from "@deepseek-ai/dsh-storage-domain";
import { lstat, readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import zlib from "node:zlib";
import { confirmColdCacheWrite, readCachedStates, supportsColdCacheRebuild } from "./cache-rebuild.js";
import { cacheIdentity, cacheRebuildInput, cacheRebuildInvocations } from "./cache-rebuild-contract.js";
import {
  archivedBatchTargetSchema,
  coreWorkspaceInvocations,
  encodeJsonlSegment,
  errorCode,
  errorMessage,
  sessionMoveInputSchema
} from "./contracts.js";
import {
  buildIndexedConversation,
  discoveryInvocations,
  exportMarkdownInputSchema,
  extractConversation,
  extractConversationFromJsonl,
  findIndexedContentMatch,
  formatConversationMarkdown,
  previewConversation,
  previewInputSchema,
  sanitizeExportFilename,
  searchInputSchema
} from "./archive-discovery.js";
import { favoriteInputSchema, favoriteInvocations, favoriteStateSchema } from "./archive-organizer.js";
import { moveSessionToWorkspace } from "./session-move.js";
const favoriteDomainSpec = defineDomain({
  name: "archive_manager_favorites",
  version: 1,
  tables: {},
  global: {
    schema: favoriteStateSchema,
    initial: { favoriteSessionIds: [] }
  }
});
const ZSTD_MAGIC = 4247762216;
const MAX_INDEXED_SESSIONS = 4096;
const MAX_INDEXED_CODE_UNITS = 48e6;
const MAX_SINGLE_CONVERSATION_UNITS = 2e6;
const ARCHIVE_REMOTE_METHODS = [
  "unarchiveSession",
  "deleteSession",
  "deleteArchivedSessions",
  "archivedSessionMetadata",
  "favoriteSessions",
  "setSessionFavorite",
  "searchArchivedContent",
  "searchSessionContent",
  "previewArchivedSession",
  "previewSession",
  "exportSessionMarkdown",
  "diagnoseOrphanSubagents",
  "diagnoseSessionCaches",
  "rebuildSessionCaches",
  "cleanOrphanSubagents",
  "moveSessionToWorkspace"
];
const ARCHIVE_MANAGER_TYPERT = {
  package: "@local/dsh-archive-personal",
  face: "host",
  schemas: [],
  model: { services: [], events: [], objects: [] },
  invocations: [...cacheRebuildInvocations(), ...favoriteInvocations(), ...discoveryInvocations(), ...coreWorkspaceInvocations()]
};
class PersistenceStillPresentError extends Error {
  constructor(sessionId) {
    super(`session "${sessionId}" is still present in persistence after artifact removal`);
    this.name = "PersistenceStillPresentError";
  }
}
class ColdConversationIndex {
  entries = /* @__PURE__ */ new Map();
  totalUnits = 0;
  peek(sessionId) {
    return this.entries.get(sessionId);
  }
  touch(sessionId, entry) {
    this.entries.delete(sessionId);
    this.entries.set(sessionId, entry);
    return entry.indexed;
  }
  set(sessionId, locatedPath, fingerprint, openRef, indexed) {
    this.delete(sessionId);
    if (indexed.codeUnits > MAX_SINGLE_CONVERSATION_UNITS) return;
    while (this.entries.size >= MAX_INDEXED_SESSIONS || this.entries.size > 0 && this.totalUnits + indexed.codeUnits > MAX_INDEXED_CODE_UNITS) {
      const oldest = this.entries.keys().next().value;
      if (oldest === void 0) break;
      this.delete(oldest);
    }
    this.entries.set(sessionId, { locatedPath, fingerprint, openRef, indexed });
    this.totalUnits += indexed.codeUnits;
  }
  delete(sessionId) {
    const existing = this.entries.get(sessionId);
    if (!existing) return;
    this.entries.delete(sessionId);
    this.totalUnits = Math.max(0, this.totalUnits - existing.indexed.codeUnits);
  }
}
const coldConversations = /* @__PURE__ */ new WeakMap();
const missingCacheSources = /* @__PURE__ */ new WeakMap();
const rawKey = (instance) => Reflect.get(instance, symbols.original) ?? instance;
function getColdConversationCache(instance) {
  const key = rawKey(instance);
  let cache = coldConversations.get(key);
  if (!cache) {
    cache = new ColdConversationIndex();
    coldConversations.set(key, cache);
  }
  return cache;
}
function isJsonlBackend(persistence) {
  return persistence.name === "session-persistence-jsonl" || persistence.name === "sessionPersistence" && persistence.constructor.name === "JsonlSessionPersistence";
}
function jsonlSessionDirectory(persistence, header, location) {
  if (!isJsonlBackend(persistence) || location.kind !== "jsonl") return;
  const root = persistence.root ?? persistence.config?.root;
  if (typeof root !== "string" || !isAbsolute(root) || !isAbsolute(location.path)) return;
  if (!/^session(?:\.v[1-9][0-9]*)?\.jsonl(?:\.zstd)?$/.test(basename(location.path)) || typeof header.id !== "string" || !header.id) return;
  let project = "_no-cwd";
  if (header.cwd !== void 0) {
    if (typeof header.cwd !== "string" || !header.cwd) return;
    const readable = encodeJsonlSegment(header.cwd.replace(/[\\/:]+/g, "-")).replace(/^-+/, "") || "root";
    project = `--${readable.slice(0, 251)}--`;
  }
  const directory = join(resolve(root), project, encodeJsonlSegment(header.id));
  return location.path === join(directory, basename(location.path)) ? directory : void 0;
}
async function pathExists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (errorCode(error) === "ENOENT") return false;
    throw error;
  }
}
async function estimatePathSize(path, maxDepth = 4) {
  try {
    const s = await lstat(path);
    if (s.isSymbolicLink()) return 0;
    if (s.isFile()) return s.size;
    if (s.isDirectory() && maxDepth > 0) {
      const entries = await readdir(path, { withFileTypes: true });
      const sizes = await Promise.all(entries.map(async (entry) => {
        if (entry.isSymbolicLink()) return 0;
        const child = join(path, entry.name);
        if (entry.isFile()) {
          try {
            const st = await lstat(child);
            return st.isFile() ? st.size : 0;
          } catch {
            return 0;
          }
        }
        return entry.isDirectory() && maxDepth > 1 ? estimatePathSize(child, maxDepth - 1) : 0;
      }));
      return sizes.reduce((sum, n) => sum + n, 0);
    }
  } catch {
  }
  return 0;
}
async function mapWithConcurrency(items, concurrency, worker) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
    for (let i = cursor++; i < items.length; i = cursor++) results[i] = await worker(items[i], i);
  }));
  return results;
}
async function tryFastExtractFromDisk(filePath) {
  try {
    if (filePath.endsWith(".zstd")) {
      const buf = await readFile(filePath);
      if (buf.length < 4 || buf.readUInt32LE(0) !== ZSTD_MAGIC) return null;
      return extractConversationFromJsonl(zlib.zstdDecompressSync(buf).toString("utf8"));
    }
    return filePath.endsWith(".jsonl") ? extractConversationFromJsonl(await readFile(filePath, "utf8")) : null;
  } catch {
    return null;
  }
}
function markRemoteMethod(instance, method) {
  Remote(method)(function() {
  }, {
    private: false,
    static: false,
    name: method,
    kind: "method",
    metadata: void 0,
    addInitializer(fn) {
      fn.call(instance);
    },
    access: { has: (v) => method in v, get: (v) => Reflect.get(v, method) }
  });
}
function registerHostRemote(ctx) {
  const existing = ctx.get("typert");
  if (existing !== void 0) {
    existing.register(ARCHIVE_MANAGER_TYPERT);
    return;
  }
  ctx.inject(["typert"], (t) => {
    t.typert.register(ARCHIVE_MANAGER_TYPERT);
  });
}
function bindArchiveManagerRemote(ctx) {
  const typert = ctx.get("typert");
  if (typeof typert?.register !== "function") throw new Error("archive-manager: typert is unavailable");
  try {
    const dispose = typert.register(ARCHIVE_MANAGER_TYPERT);
    return typeof dispose === "function" ? () => {
      dispose();
    } : () => {
    };
  } catch (error) {
    if (!errorMessage(error).includes("already registered")) throw error;
    return () => {
    };
  }
}
function isSessionNotFoundError(error, sessionId) {
  if (!error || typeof error !== "object") return false;
  if ("name" in error && String(error.name) === "SessionPersistenceNotFoundError") return true;
  if ("code" in error && String(error.code) === "ENOENT") return true;
  const msg = "message" in error ? String(error.message) : "";
  return Boolean(sessionId && msg.includes(`session "${sessionId}" not found`) || msg.endsWith("not found") && msg.includes("session"));
}
function buildChildrenIndex(headers) {
  const map = /* @__PURE__ */ new Map();
  for (const h of headers) {
    if (h.origin === "subagent" && typeof h.parentSession === "string" && h.parentSession) {
      let list = map.get(h.parentSession);
      if (!list) {
        list = [];
        map.set(h.parentSession, list);
      }
      list.push(h);
    }
  }
  return map;
}
var ArchiveWorkspaceRegistry = class extends WorkspaceRegistry {
  static inject = ["storageDomain", "sessionPersistence", "sessionProjectionCache", "typert"];
  constructor(ctx) {
    super(ctx);
    this.typertRemote = bindTypertRemote(this, this.name);
    for (const method of ARCHIVE_REMOTE_METHODS) markRemoteMethod(this, method);
    registerHostRemote(this.ctx);
  }
  async readScopedIndexed(sessionId, archivedOnly, archivedSet) {
    if (archivedOnly) {
      const has = () => archivedSet ? archivedSet.has(sessionId) : this.requireState().archivedSessionIds.includes(sessionId);
      if (!has()) throw new Error("\u4F1A\u8BDD\u5DF2\u4E0D\u5728\u5F52\u6863\u4E2D\uFF0C\u8BF7\u5237\u65B0\u5217\u8868");
      const indexed2 = await this.readIndexedConversation(sessionId);
      if (!has()) throw new Error("\u4F1A\u8BDD\u5DF2\u4E0D\u5728\u5F52\u6863\u4E2D\uFF0C\u8BF7\u5237\u65B0\u5217\u8868");
      return indexed2;
    }
    const knownAlready = this.headers?.has(sessionId) || this.ctx.get("sessions")?.get(sessionId) !== void 0;
    if (!knownAlready && !await this.sessionKnown(sessionId)) throw new Error("\u4F1A\u8BDD\u4E0D\u5B58\u5728\uFF0C\u8BF7\u5237\u65B0\u5217\u8868");
    const indexed = await this.readIndexedConversation(sessionId);
    if (!knownAlready && !await this.sessionKnown(sessionId)) throw new Error("\u4F1A\u8BDD\u5DF2\u79FB\u9664\uFF0C\u8BF7\u5237\u65B0\u5217\u8868");
    return indexed;
  }
  /** 冷会话增量索引：指纹命中直接返回，未命中走 JSONL 快速通道，仅在需要时回退 persistence.open。 */
  async readIndexedConversation(sessionId) {
    const live = this.ctx.get("sessions")?.get(sessionId);
    if (typeof live?.snapshotEvents === "function") return buildIndexedConversation(extractConversation(live.snapshotEvents()));
    const persistence = this.ctx.get("sessionPersistence");
    if (!persistence || typeof persistence.open !== "function") throw new Error("\u5F53\u524D\u5BBF\u4E3B\u4E0D\u652F\u6301\u53EA\u8BFB\u4F1A\u8BDD\uFF0C\u8BF7\u6253\u5F00\u5B8C\u6574\u4F1A\u8BDD\u67E5\u770B");
    const cache = getColdConversationCache(this);
    const existing = cache.peek(sessionId);
    let locatedPath;
    let fingerprint;
    if (existing && existing.openRef === persistence.open) {
      try {
        const st = await lstat(existing.locatedPath);
        if (st.isFile()) {
          const fp = `${existing.locatedPath}|${st.size}|${st.mtimeMs}`;
          if (fp === existing.fingerprint) return cache.touch(sessionId, existing);
          locatedPath = existing.locatedPath;
          fingerprint = fp;
        }
      } catch {
        cache.delete(sessionId);
      }
    }
    if (fingerprint === void 0 && typeof persistence.locate === "function") {
      try {
        const header = this.headers?.get(sessionId) ?? await this.readSessionHeaderDirect(sessionId);
        const loc = header ? persistence.locate(header) : void 0;
        if (loc && typeof loc.path === "string") {
          const st = await lstat(loc.path);
          if (st.isFile()) {
            locatedPath = loc.path;
            fingerprint = `${loc.path}|${st.size}|${st.mtimeMs}`;
          }
        }
      } catch {
        fingerprint = void 0;
      }
    }
    let messages = locatedPath && isJsonlBackend(persistence) ? await tryFastExtractFromDisk(locatedPath) : null;
    if (messages === null) messages = extractConversation((await this.readStoredProjectionSource(persistence, sessionId)).events);
    const indexed = buildIndexedConversation(messages);
    if (locatedPath && fingerprint) cache.set(sessionId, locatedPath, fingerprint, persistence.open, indexed);
    return indexed;
  }
  async searchContentBatch(input, archivedOnly) {
    const { sessionIds, query } = searchInputSchema.parse(input);
    const archivedSet = archivedOnly ? new Set(this.requireState().archivedSessionIds) : void 0;
    const outcomes = await mapWithConcurrency(sessionIds, 32, async (sessionId) => {
      try {
        const indexed = await this.readScopedIndexed(sessionId, archivedOnly, archivedSet);
        const match = findIndexedContentMatch(indexed, query);
        return { ok: true, hit: match ? { sessionId, ...match } : null };
      } catch (error) {
        return { ok: false, failure: { sessionId, message: errorMessage(error).slice(0, 500) } };
      }
    });
    const items = [];
    const failures = [];
    for (const row of outcomes) {
      if (!row.ok) failures.push(row.failure);
      else if (row.hit) items.push(row.hit);
    }
    return { items, failures };
  }
  searchSessionContent(input) {
    return this.searchContentBatch(input, false);
  }
  searchArchivedContent(input) {
    return this.searchContentBatch(input, true);
  }
  async previewArchivedSession(input) {
    const { sessionId, query, beforeSeq, afterSeq } = previewInputSchema.parse(input);
    return { sessionId, ...previewConversation((await this.readScopedIndexed(sessionId, true)).messages, query ?? "", { beforeSeq, afterSeq }) };
  }
  async previewSession(input) {
    const { sessionId, query, beforeSeq, afterSeq } = previewInputSchema.parse(input);
    return { sessionId, ...previewConversation((await this.readScopedIndexed(sessionId, false)).messages, query ?? "", { beforeSeq, afterSeq }) };
  }
  async exportSessionMarkdown(input) {
    const { sessionId } = exportMarkdownInputSchema.parse(input);
    const messages = (await this.readScopedIndexed(sessionId, false)).messages;
    let header;
    try {
      header = this.headers?.get(sessionId) ?? await this.readSessionHeader(sessionId);
    } catch {
      header = this.headers?.get(sessionId);
    }
    const live = this.ctx.get("sessions")?.get(sessionId);
    const cached = header ? readCachedStates(this.ctx, header)?.values : void 0;
    const headerTitle = header?.title;
    const title = typeof live?.title === "string" && live.title.trim() || typeof cached?.title === "string" && cached.title.trim() || typeof headerTitle === "string" && headerTitle.trim() || sessionId;
    const updatedAt = typeof cached?.updatedAt === "number" || typeof cached?.updatedAt === "string" ? cached.updatedAt : void 0;
    let archived;
    try {
      archived = this.requireState().archivedSessionIds.includes(sessionId);
    } catch {
    }
    return {
      sessionId,
      title,
      filename: sanitizeExportFilename(title, sessionId),
      messageCount: messages.length,
      markdown: formatConversationMarkdown(messages, { sessionId, title, cwd: header?.cwd, archived, createdAt: header?.createdAt, updatedAt })
    };
  }
  async favoriteDomain() {
    if (!this.favoriteDomainPromise) {
      this.favoriteDomainPromise = this.ctx.storageDomain.open(favoriteDomainSpec).then((domain) => {
        this.ctx.effect(() => () => domain.close(), "archive-manager: \u6536\u85CF\u5B58\u50A8\u5173\u95ED");
        return domain;
      }).catch((error) => {
        this.favoriteDomainPromise = void 0;
        throw error;
      });
    }
    return this.favoriteDomainPromise;
  }
  /** 并发收集所有 project 目录下的会话目录段 Set，将 O(U*P) 次 lstat 降为 P 次并发 readdir + O(1) 查表。 */
  async snapshotStorageSegments() {
    const persistence = this.ctx.get("sessionPersistence");
    const root = persistence?.root ?? persistence?.config?.root;
    if (typeof root !== "string" || !isAbsolute(root)) return void 0;
    try {
      const projects = (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory() || e.isSymbolicLink());
      const segments = /* @__PURE__ */ new Set();
      let unreadable = false;
      await Promise.all(projects.map(async (proj) => {
        try {
          for (const name of await readdir(join(root, proj.name))) segments.add(name);
        } catch (error) {
          if (errorCode(error) !== "ENOENT") unreadable = true;
        }
      }));
      return unreadable ? "unreadable" : segments;
    } catch (error) {
      return errorCode(error) === "ENOENT" ? /* @__PURE__ */ new Set() : "unreadable";
    }
  }
  async favoriteSessions() {
    return this.enqueueOperation(async () => {
      const domain = await this.favoriteDomain();
      const state = favoriteStateSchema.parse(domain.global.get());
      const sessions = this.ctx.get("sessions");
      let segments;
      let loaded = false;
      const kept = [];
      for (const id of state.favoriteSessionIds) {
        if (sessions?.get(id) !== void 0 || this.headers?.has(id)) {
          kept.push(id);
          continue;
        }
        if (!loaded) {
          segments = await this.snapshotStorageSegments();
          loaded = true;
        }
        if (!await this.sessionArtifactMissing(id, segments)) kept.push(id);
      }
      if (kept.length !== state.favoriteSessionIds.length) await domain.global.set({ favoriteSessionIds: kept });
      return { favoriteSessionIds: kept };
    });
  }
  async setSessionFavorite(input) {
    const { sessionId, favorite } = favoriteInputSchema.parse(input);
    return this.enqueueOperation(async () => {
      if (favorite && !await this.sessionKnown(sessionId)) throw new Error("\u4F1A\u8BDD\u4E0D\u5B58\u5728\uFF0C\u65E0\u6CD5\u6536\u85CF");
      const domain = await this.favoriteDomain();
      const ids = new Set(favoriteStateSchema.parse(domain.global.get()).favoriteSessionIds);
      if (favorite) ids.add(sessionId);
      else ids.delete(sessionId);
      const next = favoriteStateSchema.parse({ favoriteSessionIds: [...ids] });
      await domain.global.set(next);
      return next;
    });
  }
  async sessionArtifactMissing(sessionId, storageSnapshot) {
    const persistence = this.ctx.get("sessionPersistence");
    if (!persistence) return false;
    if (typeof persistence.findLog === "function") {
      try {
        if (await persistence.findLog(sessionId) !== void 0) return false;
      } catch {
        return false;
      }
    }
    const root = persistence.root ?? persistence.config?.root;
    if (typeof root === "string" && isAbsolute(root)) {
      if (storageSnapshot === "unreadable") return false;
      const segment = encodeJsonlSegment(sessionId);
      if (storageSnapshot instanceof Set) {
        if (storageSnapshot.has(segment)) return false;
      } else {
        try {
          for (const proj of (await readdir(root, { withFileTypes: true })).filter((p) => p.isDirectory() || p.isSymbolicLink())) {
            if (await pathExists(join(root, proj.name, segment))) return false;
          }
        } catch (error) {
          if (errorCode(error) !== "ENOENT") return false;
        }
      }
    }
    if (typeof persistence.stat !== "function") return false;
    try {
      return await persistence.stat(sessionId) === void 0;
    } catch (error) {
      this.ctx.logger.warn(`archive-manager: could not stat archived session "${sessionId}": ${String(error)}`);
      return false;
    }
  }
  async pruneUnknownArchivedSessionIds(headerOut) {
    return this.enqueueOperation(async () => {
      const state = this.requireState();
      if (!state.archivedSessionIds.length) return [];
      const listed = /* @__PURE__ */ new Map();
      for (const item of await this.listStoredHeaders()) {
        const h = item.header ?? item;
        if (typeof h?.id === "string") {
          listed.set(h.id, h);
          headerOut?.set(h.id, h);
        }
      }
      const sessions = this.ctx.get("sessions");
      let segments;
      let loaded = false;
      const kept = [];
      const seen = /* @__PURE__ */ new Set();
      for (const id of state.archivedSessionIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (sessions?.get(id) !== void 0 || listed.has(id)) {
          kept.push(id);
          continue;
        }
        if (!loaded) {
          segments = await this.snapshotStorageSegments();
          loaded = true;
        }
        if (await this.sessionArtifactMissing(id, segments)) {
          this.forgetIndexedSession(id);
          try {
            await this.ctx.get("sessionProjectionCache")?.requireTable().delete(id);
          } catch (e) {
            this.ctx.logger.warn(`archive-manager: cleanup projection cache for missing session "${id}" failed: ${String(e)}`);
          }
          continue;
        }
        kept.push(id);
      }
      if (kept.length === state.archivedSessionIds.length && kept.every((id, i) => id === state.archivedSessionIds[i])) return kept;
      await this.setState({ ...state, archivedSessionIds: kept });
      return kept;
    });
  }
  async archivedSessionMetadata() {
    const listedHeaders = /* @__PURE__ */ new Map();
    await this.pruneUnknownArchivedSessionIds(listedHeaders);
    const resolved = await mapWithConcurrency(this.requireState().archivedSessionIds, 8, async (sessionId) => {
      try {
        const header = listedHeaders.get(sessionId) ?? this.headers?.get(sessionId) ?? await this.readSessionHeader(sessionId);
        if (typeof header.createdAt === "number" && Number.isFinite(header.createdAt)) return { sessionId, createdAt: header.createdAt };
      } catch (error) {
        this.ctx.logger.warn(`archive-manager: could not read creation time for archived session "${sessionId}": ${String(error)}`);
      }
      return null;
    });
    return { items: resolved.filter((item) => item !== null) };
  }
  async cacheRebuildEligible(header) {
    if (header.origin !== void 0 || header.id.startsWith("im:") || this.ctx.get("sessions")?.get(header.id) !== void 0) return false;
    const activity = await this.ctx.waterfall("workspace/session-activity", { sessionId: header.id }, () => Promise.resolve([]));
    return activity.length === 0 && this.ctx.get("sessions")?.get(header.id) === void 0;
  }
  usableSessionListCache(header) {
    const snapshot = readCachedStates(this.ctx, header);
    return snapshot !== void 0 && Object.hasOwn(snapshot.values, "title");
  }
  /** 先做纯同步缓存过滤，再对极少数缺缓存的会话并发执行异步 waterfall。 */
  async diagnoseSessionCaches() {
    if (!this.ctx.get("sessionProjectionCache")) throw new Error("Official session projection cache is unavailable");
    if (!supportsColdCacheRebuild(this.ctx)) return { count: 0, items: [] };
    const headers = this.headers?.size ? Array.from(this.headers.values()) : await this.listStoredHeaders();
    const sessions = this.ctx.get("sessions");
    const missing = missingCacheSources.get(rawKey(this));
    const candidates = headers.filter((h) => h.origin === void 0 && !h.id.startsWith("im:") && sessions?.get(h.id) === void 0 && !this.usableSessionListCache(h));
    const checked = await mapWithConcurrency(candidates, 8, async (header) => {
      if (!await this.cacheRebuildEligible(header)) return null;
      const identity = cacheIdentity(header);
      if (missing?.get(header.id) === identity) {
        let skip = false;
        try {
          const srcMissing = await this.cacheSourceMissing(header.id, identity);
          if (srcMissing === true || srcMissing === void 0 && !await this.readSessionHeaderDirect(header.id)) skip = true;
        } catch {
        }
        if (skip) return null;
        missing.delete(header.id);
      }
      return { sessionId: header.id, identity };
    });
    const items = checked.filter((item) => item !== null);
    return { count: items.length, items };
  }
  markMissingCacheSource(sessionId, identity) {
    const key = rawKey(this);
    const map = missingCacheSources.get(key) ?? /* @__PURE__ */ new Map();
    map.set(sessionId, identity);
    missingCacheSources.set(key, map);
  }
  async cacheSourceMissing(sessionId, identity) {
    const persistence = this.ctx.sessionPersistence;
    if (typeof persistence?.findLog !== "function") return void 0;
    const missing = await persistence.findLog(sessionId) === void 0;
    const expected = identity ?? (this.headers?.get(sessionId) ? cacheIdentity(this.headers.get(sessionId)) : void 0);
    if (missing && expected) this.markMissingCacheSource(sessionId, expected);
    return missing;
  }
  async readSessionHeaderDirect(sessionId) {
    const persistence = this.ctx.sessionPersistence;
    if (typeof persistence?.stat === "function") return (await persistence.stat(sessionId))?.header;
    return (await this.listStoredHeaders()).find((h) => h.id === sessionId);
  }
  async rebuildSessionCaches(input) {
    const { items } = cacheRebuildInput.parse(input);
    const result = { rebuiltSessionIds: [], skippedSessionIds: [], failures: [] };
    if (!supportsColdCacheRebuild(this.ctx)) {
      result.skippedSessionIds.push(...items.map((item) => item.sessionId));
      return result;
    }
    for (const item of new Map(items.map((r) => [r.sessionId, r])).values()) {
      await this.enqueueOperation(async () => {
        let stage = "lookup";
        try {
          const cache = this.ctx.get("sessionProjectionCache");
          const readHeader = async () => {
            const header2 = await this.readSessionHeaderDirect(item.sessionId);
            if (header2) return header2;
            const missing = await this.cacheSourceMissing(item.sessionId, item.identity);
            if (missing === false) throw new Error("The source log exists, but its session header could not be read.");
            if (missing) (result.missingSourceSessionIds ??= []).push(item.sessionId);
            return void 0;
          };
          if (!cache) {
            stage = "save";
            throw new Error("Official session projection cache is unavailable");
          }
          const header = await readHeader();
          if (!header || cacheIdentity(header) !== item.identity || this.usableSessionListCache(header) || !await this.cacheRebuildEligible(header)) {
            result.skippedSessionIds.push(item.sessionId);
            return;
          }
          stage = "read";
          let source;
          try {
            source = await this.readStoredProjectionSource(this.ctx.sessionPersistence, item.sessionId);
          } catch (readError) {
            const confirmed = await this.cacheSourceMissing(item.sessionId, item.identity);
            if (confirmed === true || confirmed !== false && isSessionNotFoundError(readError, item.sessionId)) {
              this.markMissingCacheSource(item.sessionId, item.identity);
              (result.missingSourceSessionIds ??= []).push(item.sessionId);
              result.skippedSessionIds.push(item.sessionId);
              return;
            }
            throw readError;
          }
          stage = "lookup";
          const current = await readHeader();
          if (!current || cacheIdentity(current) !== item.identity || cacheIdentity(source.meta) !== item.identity || !await this.cacheRebuildEligible(current)) {
            result.skippedSessionIds.push(item.sessionId);
            return;
          }
          stage = "save";
          await confirmColdCacheWrite(cache, source);
          result.rebuiltSessionIds.push(item.sessionId);
        } catch (error) {
          result.failures.push({ sessionId: item.sessionId, stage, message: errorMessage(error).slice(0, 500) });
        }
      });
    }
    return result;
  }
  async readStoredProjectionSource(persistence, sessionId) {
    const handle = await persistence.open(sessionId, "read");
    try {
      const { events } = await handle.read(0);
      return { meta: handle.header, inheritedEventCount: handle.inheritedEventCount, events };
    } finally {
      await handle.close();
    }
  }
  async unarchiveSession(sessionId) {
    await super.unarchiveSession(sessionId);
    return { archivedSessionIds: [...this.requireState().archivedSessionIds] };
  }
  async deleteArchivedSessions(target) {
    return this.enqueueOperation(async () => {
      const requestedSessionIds = this.archivedSessionIdsForTarget(target);
      const deletedSessionIds = [];
      const skippedSessionIds = [];
      const failures = [];
      let childrenIndex;
      try {
        childrenIndex = buildChildrenIndex(await this.listStoredHeaders());
      } catch (error) {
        this.ctx.logger.warn(`archive-manager: batch descendant listing failed; each cascade will retry: ${String(error)}`);
      }
      for (const sessionId of requestedSessionIds) {
        try {
          const res = await this.deleteSessionCore(sessionId, childrenIndex);
          (res?.skipped ? skippedSessionIds : deletedSessionIds).push(sessionId);
        } catch (error) {
          failures.push({ sessionId, message: errorMessage(error).slice(0, 400) });
        }
      }
      return { requestedSessionIds, deletedSessionIds, skippedSessionIds, failures };
    });
  }
  async cleanupUnknownArchivedSession(sessionId) {
    getColdConversationCache(this).delete(sessionId);
    await this.ctx.get("sessionProjectionCache")?.requireTable().delete(sessionId);
    await this.cleanSpill(sessionId);
    await this.removeFromWorkspaceAccounts(sessionId);
    const state = this.requireState();
    if (state.archivedSessionIds.includes(sessionId)) {
      await this.setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter((id) => id !== sessionId) });
    }
  }
  archivedSessionIdsForTarget(input) {
    const target = archivedBatchTargetSchema.parse(input);
    const state = this.requireState();
    const archived = [...new Set(state.archivedSessionIds)];
    if (target.scope === "all") return archived;
    if (target.scope === "sessions") {
      const sel = new Set(target.sessionIds);
      return archived.filter((id) => sel.has(id));
    }
    if (target.scope === "workspace") {
      const ws = this.requireTable().get(target.workspaceId);
      if (!ws) throw new Error(`unknown workspace "${target.workspaceId}"`);
      const acc2 = new Set(ws.sessionIds);
      return archived.filter((id) => acc2.has(id));
    }
    const acc = /* @__PURE__ */ new Set();
    const table = this.requireTable();
    for (const wsId of state.workspaceIds) for (const id of table.get(wsId)?.sessionIds ?? []) acc.add(id);
    return archived.filter((id) => !acc.has(id));
  }
  async deleteSession(sessionId) {
    return this.enqueueOperation(async () => {
      await this.deleteSessionCore(sessionId);
      return { deleted: true };
    });
  }
  async deleteSessionCore(sessionId, childrenIndex, precheckedHeader) {
    if (!precheckedHeader && !await this.sessionKnown(sessionId)) {
      await this.cleanupUnknownArchivedSession(sessionId);
      return { deleted: true, skipped: true };
    }
    const sessions = this.ctx.get("sessions");
    const live = sessions?.get(sessionId);
    if (live !== void 0) {
      if (live.header !== void 0) this.headers?.set(sessionId, live.header);
      try {
        await sessions.flush(live);
      } catch (e) {
        this.ctx.logger.warn(`archive-manager: could not flush live session "${sessionId}" before deletion: ${String(e)}`);
      }
      try {
        sessions.detachEntered(sessions.liveEntryFor(live));
      } catch (e) {
        this.ctx.logger.warn(`archive-manager: could not detach live session "${sessionId}" before deletion: ${String(e)}`);
      }
    } else if (sessions !== void 0) {
      await this.publishColdSessionRemoval(sessionId, sessions);
    }
    await this.ctx.get("sessionProjectionCache")?.requireTable().delete(sessionId);
    await this.deleteDescendants(sessionId, childrenIndex);
    await this.cleanSpill(sessionId);
    await this.removeTranscriptDirectory(sessionId, precheckedHeader);
    const state = this.requireState();
    if (state.archivedSessionIds.includes(sessionId)) {
      await this.setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter((id) => id !== sessionId) });
    }
    await this.removeFromWorkspaceAccounts(sessionId);
    this.forgetIndexedSession(sessionId);
    try {
      this.ctx.emit("api-session/removed", sessionId);
    } catch (e) {
      this.ctx.logger.warn(`archive-manager: session "${sessionId}" deleted but removal notification failed: ${String(e)}`);
    }
    return { deleted: true };
  }
  forgetIndexedSession(sessionId) {
    getColdConversationCache(this).delete(sessionId);
    this.headers?.delete(sessionId);
    this.sessionPaths?.delete(sessionId);
    this.invalidSessionPaths?.delete(sessionId);
  }
  async publishColdSessionRemoval(sessionId, sessions) {
    const persistence = this.ctx.get("sessionPersistence");
    if (typeof persistence?.prepare !== "function") return;
    try {
      const preparation = await persistence.prepare(sessionId);
      const detach = sessions.enter(preparation.session);
      try {
        sessions.announce(preparation.session);
      } finally {
        detach();
        preparation[Symbol.dispose]();
      }
    } catch (e) {
      this.ctx.logger.warn(`archive-manager: could not publish removal for stored session "${sessionId}": ${String(e)}`);
    }
  }
  async removeTranscriptDirectory(sessionId, precheckedHeader) {
    const persistence = this.ctx.get("sessionPersistence");
    if (typeof persistence?.locate !== "function") {
      throw new Error(`cannot delete session "${sessionId}": the session persistence backend does not expose locate() to resolve its transcript artifact`);
    }
    const header = precheckedHeader ?? this.headers?.get(sessionId) ?? await this.readSessionHeader(sessionId);
    const location = persistence.locate(header);
    if (typeof location?.path !== "string") {
      throw new Error(`cannot delete session "${sessionId}": the session persistence backend could not resolve its transcript artifact`);
    }
    let target = { path: location.path, kind: "transcript artifact" };
    try {
      const directory = jsonlSessionDirectory(persistence, header, location);
      if (directory !== void 0) {
        target = { path: directory, kind: "session directory" };
        for (const p of [dirname(directory), directory]) {
          let st;
          try {
            st = await lstat(p);
          } catch (e) {
            if (errorCode(e) === "ENOENT") continue;
            throw e;
          }
          if (st.isSymbolicLink()) throw new Error(`refusing to delete through symbolic link "${p}"`);
          if (!st.isDirectory()) throw new Error(`expected session storage directory "${p}"`);
        }
      } else if (isJsonlBackend(persistence)) {
        this.ctx.logger.warn(`archive-manager: session "${sessionId}": JSONL directory ownership could not be verified; falling back to artifact-only deletion at "${location.path}" (parent directory retained)`);
      }
      const existed = await pathExists(target.path);
      await rm(target.path, { recursive: true, force: true });
      if (typeof persistence.stat === "function") {
        try {
          if (await persistence.stat(sessionId) !== void 0) throw new PersistenceStillPresentError(sessionId);
        } catch (error) {
          if (error instanceof PersistenceStillPresentError) throw error;
          if (!existed || await pathExists(target.path)) {
            throw new Error(`cannot verify removal of session "${sessionId}": stat failed and "${target.path}" was not a present artifact removed by this deletion`);
          }
          this.ctx.logger.warn(`archive-manager: session "${sessionId}" stat check after artifact removal failed; removal confirmed because "${target.path}" existed before rm and is gone now: ${String(error)}`);
        }
      }
    } catch (error) {
      const detail = `cannot delete session "${sessionId}": cleanup of ${target.kind} "${target.path}" failed; bookkeeping retained for retry: ${String(error)}`;
      this.ctx.logger.warn(`archive-manager: ${detail}`);
      throw new Error(detail, { cause: error });
    }
  }
  async removeFromWorkspaceAccounts(sessionId) {
    const table = this.requireTable();
    for (const wsId of this.requireState().workspaceIds) {
      const rec = table.get(wsId);
      if (!rec?.sessionIds.includes(sessionId)) continue;
      const next = await table.update(wsId, (cur) => ({ ...cur, sessionIds: cur.sessionIds.filter((id) => id !== sessionId), updatedAt: (/* @__PURE__ */ new Date()).toISOString() }));
      const entity = this.entities?.get(wsId);
      if (entity) entity.record = next;
    }
  }
  async deleteDescendants(sessionId, childrenIndex) {
    try {
      const descendants = [];
      const collected = /* @__PURE__ */ new Set();
      for (const s of this.ctx.get("sessions")?.list() ?? []) {
        if (s.header.parentSession === sessionId && s.header.origin === "subagent") {
          descendants.push(s.header);
          collected.add(s.id);
        }
      }
      const index = childrenIndex ?? buildChildrenIndex(await this.listStoredHeaders());
      for (const h of index.get(sessionId) ?? []) if (!collected.has(h.id)) {
        descendants.push(h);
        collected.add(h.id);
      }
      for (const child of descendants) {
        try {
          if (await this.sessionKnown(child.id)) await this.deleteSessionCore(child.id, index);
        } catch (e) {
          this.ctx.logger.warn(`archive-manager: cascade delete of subagent session "${child.id}" (child of "${sessionId}") failed: ${String(e)}`);
        }
      }
    } catch (e) {
      this.ctx.logger.warn(`archive-manager: descendant enumeration for deleted session "${sessionId}" failed: ${String(e)}`);
    }
  }
  async cleanSpill(sessionId) {
    try {
      const root = this.ctx.get("spillStore")?.root;
      if (typeof root === "string") await rm(sessionDir(root, sessionId), { recursive: true, force: true });
    } catch (e) {
      this.ctx.logger.warn(`archive-manager: spill cleanup for deleted session "${sessionId}" failed: ${String(e)}`);
    }
  }
  async scanOrphanContext() {
    const storedHeaders = await this.listStoredHeaders();
    const headerById = new Map(storedHeaders.map((h) => [h.id, h]));
    const liveSessions = this.ctx.get("sessions")?.list?.() ?? [];
    const knownIds = /* @__PURE__ */ new Set([...liveSessions.map((s) => s.id), ...headerById.keys()]);
    const candidates = storedHeaders.filter((h) => h.origin === "subagent" && typeof h.parentSession === "string" && h.parentSession.length > 0 && !knownIds.has(h.parentSession));
    return { storedHeaders, headerById, knownIds, candidates };
  }
  async isOrphanSubagent(header, knownIds, storageSnapshot, parentMissingCache, skipSelfCheck = false) {
    if (header.origin !== "subagent" || typeof header.parentSession !== "string" || !header.parentSession) return false;
    const sessions = this.ctx.get("sessions");
    if (sessions?.get?.(header.id) !== void 0 || knownIds.has(header.parentSession) || sessions?.get?.(header.parentSession) !== void 0) return false;
    let parentMissing = parentMissingCache?.get(header.parentSession);
    if (parentMissing === void 0) {
      parentMissing = await this.sessionArtifactMissing(header.parentSession, storageSnapshot);
      parentMissingCache?.set(header.parentSession, parentMissing);
    }
    return parentMissing && (skipSelfCheck || !await this.sessionArtifactMissing(header.id, storageSnapshot));
  }
  async diagnoseOrphanSubagents() {
    const persistence = this.ctx.get("sessionPersistence");
    if (typeof persistence?.list !== "function") return { count: 0, items: [], totalSizeBytes: 0 };
    const { knownIds, candidates } = await this.scanOrphanContext();
    if (!candidates.length) return { count: 0, items: [], totalSizeBytes: 0 };
    const storageSnapshot = await this.snapshotStorageSegments();
    const parentMissingCache = /* @__PURE__ */ new Map();
    const spillRoot = this.ctx.get("spillStore")?.root;
    const checked = await mapWithConcurrency(candidates, 8, async (header) => {
      if (!await this.isOrphanSubagent(header, knownIds, storageSnapshot, parentMissingCache, true)) return null;
      let sizeBytes = 0;
      try {
        const loc = typeof persistence.locate === "function" ? persistence.locate(header) : void 0;
        if (typeof loc?.path === "string") sizeBytes = await estimatePathSize(jsonlSessionDirectory(persistence, header, loc) ?? loc.path);
        if (typeof spillRoot === "string") sizeBytes += await estimatePathSize(sessionDir(spillRoot, header.id));
      } catch {
        sizeBytes = 0;
      }
      return { sessionId: header.id, parentSessionId: header.parentSession, createdAt: typeof header.createdAt === "number" ? header.createdAt : 0, sizeBytes };
    });
    const orphans = checked.filter((item) => item !== null);
    return { count: orphans.length, items: orphans, totalSizeBytes: orphans.reduce((sum, item) => sum + item.sizeBytes, 0) };
  }
  async cleanOrphanSubagents(target) {
    return this.enqueueOperation(async () => {
      const cleanedSessionIds = [];
      const skippedSessionIds = [];
      const failures = [];
      const { storedHeaders, headerById, knownIds, candidates } = await this.scanOrphanContext();
      const candidateIds = target?.sessionIds ?? candidates.map((h) => h.id);
      if (!candidateIds.length) return { cleanedSessionIds, skippedSessionIds, failures };
      const childrenIndex = buildChildrenIndex(storedHeaders);
      const storageSnapshot = await this.snapshotStorageSegments();
      const parentMissingCache = /* @__PURE__ */ new Map();
      const explicit = target?.sessionIds !== void 0;
      for (const sessionId of candidateIds) {
        try {
          const fromStored = headerById.get(sessionId);
          const header = fromStored ?? this.headers?.get(sessionId);
          if (!header || !await this.isOrphanSubagent(header, knownIds, storageSnapshot, parentMissingCache, fromStored !== void 0)) {
            if (explicit) skippedSessionIds.push(sessionId);
            continue;
          }
          await this.deleteSessionCore(sessionId, childrenIndex, fromStored);
          cleanedSessionIds.push(sessionId);
        } catch (error) {
          failures.push({ sessionId, message: errorMessage(error) });
        }
      }
      return { cleanedSessionIds, skippedSessionIds, failures };
    });
  }
  async moveSessionToWorkspace(input) {
    const { sessionId, targetWorkspaceId } = sessionMoveInputSchema.parse(input);
    return this.enqueueOperation(async () => {
      getColdConversationCache(this).delete(sessionId);
      const moved = await moveSessionToWorkspace({
        workspaceRegistry: this,
        sessionPersistence: this.ctx.get("sessionPersistence"),
        sessionProjectionCache: this.ctx.get("sessionProjectionCache"),
        sessions: this.ctx.get("sessions"),
        agents: this.ctx.get("agents"),
        logger: this.ctx.logger
      }, sessionId, targetWorkspaceId);
      getColdConversationCache(this).delete(sessionId);
      return moved;
    });
  }
};
const workspaceOverlay = Symbol.for("dsh-archive-manager.workspace-overlay");
const remoteMethodDescriptor = "@deepseek-ai/dsh-typert-protocol/remote-methods";
function markOverlayMethods(registry, methods) {
  const raw = rawKey(registry);
  const proto = Object.getPrototypeOf(raw);
  if (!proto) return () => {
  };
  const before = Object.getOwnPropertyDescriptor(proto, remoteMethodDescriptor);
  const marked = new Set((Reflect.get(before?.value ?? {}, "methods") ?? []).map((m) => String(m.method ?? "")));
  for (const method of methods) if (!marked.has(method)) markRemoteMethod(raw, method);
  return () => {
    if (!before) delete proto[remoteMethodDescriptor];
    else Object.defineProperty(proto, remoteMethodDescriptor, before);
  };
}
function installArchiveWorkspace(registry) {
  const target = registry;
  if (target[workspaceOverlay] === true || registry instanceof ArchiveWorkspaceRegistry) return () => {
  };
  const raw = rawKey(registry);
  const hadRemote = Reflect.get(raw, "typertRemote") !== void 0;
  if (!hadRemote) {
    const name = Reflect.get(raw, "name");
    Reflect.set(raw, "typertRemote", bindTypertRemote(raw, typeof name === "string" ? name : "workspaceRegistry"));
  }
  const originalUnarchive = target.unarchiveSession;
  const unarchiveDesc = Object.getOwnPropertyDescriptor(target, "unarchiveSession");
  const restored = [];
  const copied = [];
  for (const name of Object.getOwnPropertyNames(ArchiveWorkspaceRegistry.prototype)) {
    if (name === "constructor") continue;
    const method = Reflect.get(ArchiveWorkspaceRegistry.prototype, name);
    if (typeof method !== "function") continue;
    restored.push({ name, hadOwn: Object.hasOwn(target, name), previous: target[name] });
    if (name === "unarchiveSession") {
      Object.defineProperty(target, name, {
        configurable: unarchiveDesc?.configurable ?? true,
        enumerable: unarchiveDesc?.enumerable ?? true,
        writable: true,
        value: async function(sessionId) {
          await originalUnarchive.call(this, sessionId);
          return { archivedSessionIds: [...this.requireState().archivedSessionIds] };
        }
      });
    } else target[name] = method;
    copied.push(name);
  }
  const restoreMarkers = markOverlayMethods(registry, ARCHIVE_REMOTE_METHODS.filter((m) => copied.includes(m)));
  target[workspaceOverlay] = true;
  return () => {
    if (target[workspaceOverlay] !== true) return;
    restoreMarkers();
    if (!hadRemote) Reflect.deleteProperty(raw, "typertRemote");
    for (const item of restored.reverse()) {
      if (item.name === "unarchiveSession" && unarchiveDesc) Object.defineProperty(target, item.name, unarchiveDesc);
      else if (item.hadOwn) target[item.name] = item.previous;
      else delete target[item.name];
    }
    delete target[workspaceOverlay];
  };
}
export {
  ArchiveWorkspaceRegistry,
  bindArchiveManagerRemote,
  ArchiveWorkspaceRegistry as default,
  installArchiveWorkspace
};
