// Modified for DSH Personal Archive. See NOTICE.
import { record, strictCodec, workspaceInvocation } from "./contracts.js";
import type { Header } from "./host-compat.js";

export interface CacheCandidate { sessionId: string; identity: string }
export interface CacheDiagnosis { count: number; items: CacheCandidate[] }
export const cacheFailureStages = ["lookup", "read", "save", "request"] as const;
export type CacheFailureStage = typeof cacheFailureStages[number];
export interface CacheRebuildResult {
	rebuiltSessionIds: string[];
	skippedSessionIds: string[];
	missingSourceSessionIds?: string[];
	failures: { sessionId: string; message: string; stage?: CacheFailureStage }[];
}

export function cacheIdentity(header: Header): string {
	return JSON.stringify([header.version, header.createdAt, header.cwd ?? null, header.isSeeded]);
}

const candidate = (input: unknown): CacheCandidate => {
	const value = record(input);
	if (typeof value.sessionId !== "string" || !value.sessionId.length || value.sessionId.length > 1024 || typeof value.identity !== "string" || !value.identity.length || value.identity.length > 4096) {
		throw new TypeError("invalid cache rebuild candidate");
	}
	return { sessionId: value.sessionId, identity: value.identity };
};

export const cacheRebuildInput = {
	parse(input: unknown) {
		const value = record(input);
		if (!Array.isArray(value.items) || !value.items.length || value.items.length > 20) {
			throw new TypeError("invalid cache rebuild batch (1–20 items required)");
		}
		return { items: value.items.map(candidate) };
	},
};

export const cacheDiagnosisSchema = {
	parse(input: unknown): CacheDiagnosis {
		const value = record(input);
		if (!Array.isArray(value.items) || value.count !== value.items.length) throw new TypeError("invalid cache diagnosis");
		return { count: value.items.length, items: value.items.map(candidate) };
	},
};

export const cacheRebuildSchema = {
	parse(input: unknown): CacheRebuildResult {
		const value = record(input);
		for (const key of ["rebuiltSessionIds", "skippedSessionIds"]) {
			if (!Array.isArray(value[key]) || (value[key] as unknown[]).some((id) => typeof id !== "string")) {
				throw new TypeError("invalid cache rebuild result");
			}
		}
		const missing = value.missingSourceSessionIds;
		if (missing !== undefined && (!Array.isArray(missing) || new Set(missing).size !== missing.length || missing.some((id) => typeof id !== "string" || !(value.skippedSessionIds as unknown[]).includes(id)))) {
			throw new TypeError("invalid missing cache sources");
		}
		if (!Array.isArray(value.failures) || value.failures.some((f) => !f || typeof f.sessionId !== "string" || typeof f.message !== "string" || (f.stage !== undefined && !cacheFailureStages.includes(f.stage)))) {
			throw new TypeError("invalid cache rebuild failures");
		}
		return value as unknown as CacheRebuildResult;
	},
};

export function cacheRebuildInvocations() {
	const T = (name: string) => `@local/dsh-archive-personal/types#${name}`;
	return [
		workspaceInvocation("diagnoseSessionCaches", [], strictCodec(T("CacheDiagnosis"), cacheDiagnosisSchema)),
		workspaceInvocation("rebuildSessionCaches", [{ name: "input", wire: "input", source: "json", codec: strictCodec(T("CacheRebuildInput"), cacheRebuildInput) }], strictCodec(T("CacheRebuildResult"), cacheRebuildSchema)),
	];
}
