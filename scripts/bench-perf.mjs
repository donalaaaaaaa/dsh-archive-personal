// Comprehensive before/after performance benchmark for DSH Personal Archive.
// Run: node scripts/bench-perf.mjs
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { ArchiveWorkspaceRegistry } from "../lib/workspace.js";
import { searchArchiveBatches, matchesUpdatedRange } from "../lib/archive-discovery.js";
import { moveSessionToWorkspace } from "../lib/session-move.js";

function encodeSegment(text) {
	return text.replace(/[^A-Za-z0-9._-]/g, (ch) => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}

function projectDirName(cwd) {
	const readable = encodeSegment(cwd.replace(/[\\/:]+/g, "-")).replace(/^-+/, "") || "root";
	return `--${readable.slice(0, 251)}--`;
}

function createJsonlSession(root, { id, cwd, createdAt, origin, parentSession, userText, assistantText, toolCount = 48, padSize = 700 }) {
	const proj = cwd ? projectDirName(cwd) : "_no-cwd";
	const dir = join(root, proj, encodeSegment(id));
	mkdirSync(dir, { recursive: true });
	const header = {
		type: "session/header",
		version: 1,
		id,
		createdAt,
		...(cwd ? { cwd } : {}),
		...(origin ? { origin } : {}),
		...(parentSession ? { parentSession } : {}),
	};
	const lines = [JSON.stringify(header)];
	const toolPayload = "x".repeat(padSize);
	let seq = 0;
	for (let i = 0; i < 6; i++) {
		lines.push(JSON.stringify({
			type: "user/message",
			seq: seq++,
			timestamp: createdAt + seq * 1000,
			data: { message: { role: "user", content: `${userText} turn-${i}`, source: { kind: "user" } } },
		}));
		for (let t = 0; t < Math.floor(toolCount / 6); t++) {
			lines.push(JSON.stringify({
				type: "tool/result",
				seq: seq++,
				timestamp: createdAt + seq * 1000,
				data: { callId: `c-${i}-${t}`, output: `${toolPayload} tool_noise_${i}_${t}` },
			}));
		}
		lines.push(JSON.stringify({
			type: "assistant/message",
			seq: seq++,
			timestamp: createdAt + seq * 1000,
			data: { message: { role: "assistant", content: [{ type: "text", text: `${assistantText} reply-${i}` }] } },
		}));
	}
	const file = join(dir, "session.jsonl");
	writeFileSync(file, lines.join("\n") + "\n", "utf8");
	return { header, file };
}

function createDiskPersistence(root, headerMap, fileMap) {
	const stats = { openCalls: 0, listCalls: 0, statCalls: 0, findLogCalls: 0 };
	const persistence = {
		name: "session-persistence-jsonl",
		root,
		stats,
		locate(header) {
			const proj = header.cwd ? projectDirName(header.cwd) : "_no-cwd";
			return { kind: "jsonl", path: join(root, proj, encodeSegment(header.id), "session.jsonl") };
		},
		async list() {
			stats.listCalls++;
			const out = [];
			for (const [id, header] of headerMap) {
				if (existsSync(fileMap.get(id))) out.push(header);
			}
			return out;
		},
		async stat(id) {
			stats.statCalls++;
			const header = headerMap.get(id);
			const file = fileMap.get(id);
			if (!header || !file || !existsSync(file)) return undefined;
			return { id, header };
		},
		async findLog(id) {
			stats.findLogCalls++;
			const file = fileMap.get(id);
			return file && existsSync(file) ? file : undefined;
		},
		async open(id) {
			stats.openCalls++;
			const file = fileMap.get(id);
			const header = headerMap.get(id);
			if (!file || !header || !existsSync(file)) throw new Error(`missing ${id}`);
			return {
				header,
				inheritedEventCount: 0,
				async read(fromSeq = 0) {
					const raw = await readFile(file, "utf8");
					const lines = raw.split("\n").filter(Boolean);
					const events = [];
					for (let i = 1; i < lines.length; i++) {
						const parsed = JSON.parse(lines[i]);
						if (parsed.seq >= fromSeq) events.push(parsed);
					}
					return { events };
				},
				async close() {},
			};
		},
		async delete(id) {
			const file = fileMap.get(id);
			if (file && existsSync(file)) await rm(file, { force: true });
			headerMap.delete(id);
			fileMap.delete(id);
		},
	};
	return persistence;
}

async function benchSearchAndMetadata() {
	const root = mkdtempSync(join(tmpdir(), "dsh-bench-search-"));
	const persistenceRoot = join(root, "sessions");
	mkdirSync(persistenceRoot, { recursive: true });
	const sessionCount = 160; // > 64 LRU slots to expose sequential scan thrashing
	const missingCount = 30;
	const projectCount = 10;
	const baseTime = 1760000000000;
	const archivedIds = [];
	const cwds = Array.from({ length: projectCount }, (_, i) => join(root, `ws-${i}`));
	for (const cwd of cwds) mkdirSync(cwd, { recursive: true });

	const headerMap = new Map();
	const fileMap = new Map();
	for (let i = 0; i < sessionCount; i++) {
		const id = `sess-${String(i).padStart(4, "0")}`;
		archivedIds.push(id);
		const isNeedleA = i % 20 === 0;
		const isNeedleB = i % 25 === 0;
		const { header, file } = createJsonlSession(persistenceRoot, {
			id,
			cwd: cwds[i % projectCount],
			createdAt: baseTime + i * 60_000,
			userText: isNeedleA ? `Investigate kubernetes ingress timeout ${id}` : `Routine workspace note ${id}`,
			assistantText: isNeedleB ? `Fixed postgresql deadlock transaction ${id}` : `Completed checklist item ${id}`,
			toolCount: 48,
			padSize: 700,
		});
		headerMap.set(id, header);
		fileMap.set(id, file);
	}
	for (let i = 0; i < missingCount; i++) {
		archivedIds.push(`missing-sess-${i}`);
	}

	const persistence = createDiskPersistence(persistenceRoot, headerMap, fileMap);
	const state = {
		workspaces: cwds.map((path, i) => ({ id: `w-${i}`, path, sessionIds: [] })),
		archivedSessionIds: [...archivedIds],
	};
	const registry = Object.create(ArchiveWorkspaceRegistry.prototype);
	Object.assign(registry, {
		ctx: {
			get(name) {
				if (name === "sessionPersistence") return persistence;
				if (name === "sessions") return { get: () => undefined, list: () => [] };
				if (name === "sessionProjectionCache") return {
					cachedSnapshot: () => undefined,
					requireTable: () => ({ delete: async () => {} }),
				};
				return undefined;
			},
			sessionPersistence: persistence,
			logger: { warn() {}, info() {}, debug() {} },
		},
		headers: new Map(),
		requireState: () => state,
		setState: async (next) => { Object.assign(state, next); },
		enqueueOperation: async (fn) => fn(),
		listStoredHeaders: async () => persistence.list(),
		readSessionHeader: async (id) => {
			const cached = registry.headers.get(id);
			if (cached) return cached;
			const all = await persistence.list();
			for (const h of all) registry.headers.set(h.id, h);
			const found = registry.headers.get(id);
			if (!found) throw new Error(`unknown ${id}`);
			return found;
		},
		forgetIndexedSession: (id) => { registry.headers.delete(id); },
	});

	// 1. Metadata load (includes pruning 30 missing IDs across 10 project dirs)
	const metaStart = performance.now();
	const meta = await registry.archivedSessionMetadata();
	const metaMs = performance.now() - metaStart;
	assert.equal(meta.items.length, sessionCount);

	const validIds = state.archivedSessionIds;

	// 2. Cold full-text search across all 160 sessions
	persistence.stats.openCalls = 0;
	const coldStart = performance.now();
	const coldRes = await searchArchiveBatches(validIds, "kubernetes timeout", (input) => registry.searchArchivedContent(input));
	const searchColdMs = performance.now() - coldStart;
	const coldOpens = persistence.stats.openCalls;
	assert.equal(coldRes.items.length, Math.ceil(sessionCount / 20));

	// 3. Repeat same query (exposes 64-slot LRU thrashing!)
	persistence.stats.openCalls = 0;
	const warm1Start = performance.now();
	const warm1Res = await searchArchiveBatches(validIds, "kubernetes timeout", (input) => registry.searchArchivedContent(input));
	const searchWarmRepeatMs = performance.now() - warm1Start;
	const warm1Opens = persistence.stats.openCalls;
	assert.equal(warm1Res.items.length, coldRes.items.length);

	// 4. Different query right after (real user refining search term)
	persistence.stats.openCalls = 0;
	const warm2Start = performance.now();
	const warm2Res = await searchArchiveBatches(validIds, "postgresql deadlock", (input) => registry.searchArchivedContent(input));
	const searchWarmNewQueryMs = performance.now() - warm2Start;
	const warm2Opens = persistence.stats.openCalls;
	assert.equal(warm2Res.items.length, Math.ceil(sessionCount / 25));

	rmSync(root, { recursive: true, force: true });
	return {
		archivedMetadataMs: Number(metaMs.toFixed(2)),
		searchCold160Ms: Number(searchColdMs.toFixed(2)),
		searchColdOpens: coldOpens,
		searchWarmRepeat160Ms: Number(searchWarmRepeatMs.toFixed(2)),
		searchWarmRepeatOpens: warm1Opens,
		searchWarmNewQuery160Ms: Number(searchWarmNewQueryMs.toFixed(2)),
		searchWarmNewQueryOpens: warm2Opens,
	};
}

async function benchCacheDiagnosis() {
	const count = 500;
	const headers = Array.from({ length: count }, (_, i) => ({
		id: `s-${i}`,
		createdAt: 1760000000000 + i,
		origin: undefined,
	}));
	const cachedSet = new Set(headers.slice(0, count - 5).map((h) => h.id));
	let waterfallCalls = 0;
	const registry = Object.create(ArchiveWorkspaceRegistry.prototype);
	Object.assign(registry, {
		ctx: {
			get(name) {
				if (name === "sessionProjectionCache") {
					return {
						cachedSnapshot: (h) => cachedSet.has(h.id) ? { values: { title: `Title ${h.id}` } } : undefined,
					};
				}
				if (name === "sessions") return { get: () => undefined };
				return undefined;
			},
			async waterfall() {
				waterfallCalls++;
				await new Promise((r) => setTimeout(r, 1));
				return [];
			},
			logger: { warn() {} },
		},
		headers: new Map(headers.map((h) => [h.id, h])),
		listStoredHeaders: async () => headers,
	});

	const start = performance.now();
	const diag = await registry.diagnoseSessionCaches();
	const elapsed = performance.now() - start;
	assert.equal(diag.count, 5);
	return {
		diagnoseCaches500Ms: Number(elapsed.toFixed(2)),
		diagnoseWaterfallCalls: waterfallCalls,
	};
}

async function benchOrphanDiagnosisAndClean() {
	const root = mkdtempSync(join(tmpdir(), "dsh-bench-orphan-"));
	const persistenceRoot = join(root, "sessions");
	mkdirSync(persistenceRoot, { recursive: true });
	const cwds = Array.from({ length: 8 }, (_, i) => join(root, `p-${i}`));
	for (const cwd of cwds) mkdirSync(cwd, { recursive: true });

	const headerMap = new Map();
	const fileMap = new Map();
	const baseTime = 1760000000000;
	for (let i = 0; i < 120; i++) {
		const id = `parent-${i}`;
		const { header, file } = createJsonlSession(persistenceRoot, {
			id,
			cwd: cwds[i % cwds.length],
			createdAt: baseTime + i * 1000,
			userText: "hi",
			assistantText: "ok",
			toolCount: 2,
			padSize: 64,
		});
		headerMap.set(id, header);
		fileMap.set(id, file);
	}
	for (let i = 0; i < 40; i++) {
		const id = `orphan-${i}`;
		const { header, file } = createJsonlSession(persistenceRoot, {
			id,
			cwd: cwds[i % cwds.length],
			createdAt: baseTime + 200_000 + i * 1000,
			origin: "subagent",
			parentSession: `deleted-parent-${i % 5}`,
			userText: "subtask",
			assistantText: "done",
			toolCount: 2,
			padSize: 64,
		});
		headerMap.set(id, header);
		fileMap.set(id, file);
	}

	const persistence = createDiskPersistence(persistenceRoot, headerMap, fileMap);
	const state = { workspaces: [], workspaceIds: [], archivedSessionIds: [] };
	const registry = Object.create(ArchiveWorkspaceRegistry.prototype);
	Object.assign(registry, {
		ctx: {
			get(name) {
				if (name === "sessionPersistence") return persistence;
				if (name === "sessions") return { get: () => undefined, list: () => [] };
				if (name === "sessionProjectionCache") return { requireTable: () => ({ delete: async () => {} }) };
				return undefined;
			},
			sessionPersistence: persistence,
			logger: { warn() {} },
		},
		headers: new Map(),
		table: { values: () => [], update: async () => {} },
		requireState: () => state,
		setState: async (next) => { Object.assign(state, next); },
		enqueueOperation: async (fn) => fn(),
		listStoredHeaders: async () => persistence.list(),
		sessionKnown: async (id) => (await persistence.stat(id)) !== undefined,
		readSessionHeader: async (id) => (await persistence.stat(id))?.header,
		forgetIndexedSession: (id) => { registry.headers.delete(id); },
	});

	const diagStart = performance.now();
	const diag = await registry.diagnoseOrphanSubagents();
	const diagMs = performance.now() - diagStart;
	assert.equal(diag.count, 40);

	const cleanStart = performance.now();
	const clean = await registry.cleanOrphanSubagents();
	const cleanMs = performance.now() - cleanStart;
	if (clean.cleanedSessionIds.length !== 40) {
		throw new Error(`clean failed: ${JSON.stringify(clean.failures.slice(0, 2))}`);
	}

	rmSync(root, { recursive: true, force: true });
	return {
		orphanDiagnoseMs: Number(diagMs.toFixed(2)),
		orphanCleanMs: Number(cleanMs.toFixed(2)),
	};
}

async function benchMoveLargeSession() {
	const root = mkdtempSync(join(tmpdir(), "dsh-bench-move-"));
	const persistenceRoot = join(root, "sessions");
	const srcCwd = join(root, "ws-src");
	const dstCwd = join(root, "ws-dst");
	mkdirSync(persistenceRoot, { recursive: true });
	mkdirSync(srcCwd, { recursive: true });
	mkdirSync(dstCwd, { recursive: true });

	const sessionId = "big-move-session";
	const { header, file } = createJsonlSession(persistenceRoot, {
		id: sessionId,
		cwd: srcCwd,
		createdAt: 1760000000000,
		userText: "big payload",
		assistantText: "big reply",
		toolCount: 600,
		padSize: 16_000, // ~10 MB jsonl
	});

	const headerMap = new Map([[sessionId, header]]);
	const fileMap = new Map([[sessionId, file]]);
	const persistence = createDiskPersistence(persistenceRoot, headerMap, fileMap);
	const makeWs = (id, path, sessionIds) => ({
		id,
		path,
		sessionIds,
		attachSession: async (sid) => { if (!sessionIds.includes(sid)) sessionIds.push(sid); },
		detachSession: async (sid) => { const idx = sessionIds.indexOf(sid); if (idx >= 0) sessionIds.splice(idx, 1); },
	});
	const wsSrc = makeWs("w-src", srcCwd, [sessionId]);
	const wsDst = makeWs("w-dst", dstCwd, []);
	const wsMap = new Map([["w-src", wsSrc], ["w-dst", wsDst]]);
	const state = {
		workspaces: [wsSrc, wsDst],
		archivedSessionIds: [],
	};
	const registry = {
		list: () => state.workspaces,
		get: (id) => wsMap.get(id),
		requireState: () => state,
		setState: async (next) => { Object.assign(state, next); },
		headers: new Map([[sessionId, header]]),
		sessionPaths: new Map([[sessionId, srcCwd]]),
		invalidSessionPaths: new Map(),
		indexHeader: (h) => registry.headers.set(h.id, h),
		forgetIndexedSession: (id) => registry.headers.delete(id),
	};

	const start = performance.now();
	const res = await moveSessionToWorkspace(
		{
			workspaceRegistry: registry,
			sessionPersistence: persistence,
			sessionProjectionCache: { coldSnapshot: async () => {} },
			sessions: { get: () => undefined, flush: async () => {}, store: new Map() },
			agents: { get: () => undefined, store: new Map() },
			logger: { warn() {} },
		},
		sessionId,
		"w-dst",
	);
	const moveMs = performance.now() - start;
	assert.equal(res.ok, true);

	rmSync(root, { recursive: true, force: true });
	return { move10MbJsonlMs: Number(moveMs.toFixed(2)) };
}

function benchClientFilterLoop() {
	const count = 2000;
	const timestamps = Array.from({ length: count }, (_, i) => 1760000000000 + i * 3600_000);
	const from = "2025-10-15";
	const to = "2025-12-15";
	let hits = 0;
	const start = performance.now();
	for (let iter = 0; iter < 50; iter++) {
		for (let i = 0; i < count; i++) {
			if (matchesUpdatedRange(timestamps[i], from, to)) hits++;
		}
	}
	const filterMs = performance.now() - start;
	assert.ok(hits > 0);
	return { dateFilter100kMs: Number(filterMs.toFixed(2)) };
}

const results = {
	node: process.version,
	...(await benchSearchAndMetadata()),
	...(await benchCacheDiagnosis()),
	...(await benchOrphanDiagnosisAndClean()),
	...(await benchMoveLargeSession()),
	...benchClientFilterLoop(),
};
console.log(JSON.stringify(results, null, 2));
