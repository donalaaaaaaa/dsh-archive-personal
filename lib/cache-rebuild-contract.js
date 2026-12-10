// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { record, strictCodec, workspaceInvocation } from "./contracts.js";
const cacheFailureStages = ["lookup", "read", "save", "request"];
function cacheIdentity(header) {
  return JSON.stringify([header.version, header.createdAt, header.cwd ?? null, header.isSeeded]);
}
const candidate = (input) => {
  const value = record(input);
  if (typeof value.sessionId !== "string" || !value.sessionId.length || value.sessionId.length > 1024 || typeof value.identity !== "string" || !value.identity.length || value.identity.length > 4096) {
    throw new TypeError("invalid cache rebuild candidate");
  }
  return { sessionId: value.sessionId, identity: value.identity };
};
const cacheRebuildInput = {
  parse(input) {
    const value = record(input);
    if (!Array.isArray(value.items) || !value.items.length || value.items.length > 20) {
      throw new TypeError("invalid cache rebuild batch (1\u201320 items required)");
    }
    return { items: value.items.map(candidate) };
  }
};
const cacheDiagnosisSchema = {
  parse(input) {
    const value = record(input);
    if (!Array.isArray(value.items) || value.count !== value.items.length) throw new TypeError("invalid cache diagnosis");
    return { count: value.items.length, items: value.items.map(candidate) };
  }
};
const cacheRebuildSchema = {
  parse(input) {
    const value = record(input);
    for (const key of ["rebuiltSessionIds", "skippedSessionIds"]) {
      if (!Array.isArray(value[key]) || value[key].some((id) => typeof id !== "string")) {
        throw new TypeError("invalid cache rebuild result");
      }
    }
    const missing = value.missingSourceSessionIds;
    if (missing !== void 0 && (!Array.isArray(missing) || new Set(missing).size !== missing.length || missing.some((id) => typeof id !== "string" || !value.skippedSessionIds.includes(id)))) {
      throw new TypeError("invalid missing cache sources");
    }
    if (!Array.isArray(value.failures) || value.failures.some((f) => !f || typeof f.sessionId !== "string" || typeof f.message !== "string" || f.stage !== void 0 && !cacheFailureStages.includes(f.stage))) {
      throw new TypeError("invalid cache rebuild failures");
    }
    return value;
  }
};
function cacheRebuildInvocations() {
  const T = (name) => `@local/dsh-archive-personal/types#${name}`;
  return [
    workspaceInvocation("diagnoseSessionCaches", [], strictCodec(T("CacheDiagnosis"), cacheDiagnosisSchema)),
    workspaceInvocation("rebuildSessionCaches", [{ name: "input", wire: "input", source: "json", codec: strictCodec(T("CacheRebuildInput"), cacheRebuildInput) }], strictCodec(T("CacheRebuildResult"), cacheRebuildSchema))
  ];
}
export {
  cacheDiagnosisSchema,
  cacheFailureStages,
  cacheIdentity,
  cacheRebuildInput,
  cacheRebuildInvocations,
  cacheRebuildSchema
};
