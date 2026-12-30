// DSH Personal Archive 1.0.0 build. See NOTICE.
function record(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError("\u53C2\u6570\u5FC5\u987B\u4E3A\u5BF9\u8C61");
  return value;
}
function errorMessage(error) {
  return String(error && typeof error === "object" && "message" in error ? error.message ?? error : error);
}
function errorCode(error) {
  return error && typeof error === "object" && "code" in error ? error.code : void 0;
}
function resolveWorkspaceMainDirectory(registry, workspace, onError) {
  if (!workspace || typeof workspace !== "object") return void 0;
  const rawEnvId = typeof workspace.defaultEnvironmentId === "string" ? workspace.defaultEnvironmentId : typeof workspace.record?.defaultEnvironmentId === "string" ? workspace.record.defaultEnvironmentId : void 0;
  const envId = rawEnvId !== void 0 ? rawEnvId.trim() : "";
  if (envId.length > 0 && typeof registry?.environments?.mainDirectory === "function") {
    try {
      const resolved = registry.environments.mainDirectory(envId);
      if (typeof resolved === "string") {
        const trimmed = resolved.trim();
        if (trimmed.length > 0) return trimmed;
      }
    } catch (error) {
      onError?.(error, envId);
    }
  }
  const fallbackPath = typeof workspace.path === "string" ? workspace.path : typeof workspace.record?.path === "string" ? workspace.record.path : void 0;
  if (fallbackPath !== void 0) {
    const trimmed = fallbackPath.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return void 0;
}
function encodeJsonlSegment(text) {
  if (text === ".") return "~002E";
  if (text === "..") return "~002E~002E";
  return text.replace(/[^A-Za-z0-9._-]/g, (ch) => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
}
function strictCodec(typeSymbol, schema) {
  return { mode: "strict", typeSymbol, create: () => schema, schema };
}
function workspaceInvocation(method, parameters, result) {
  return {
    id: `@local/dsh-archive-personal#workspaceRegistry/${method}`,
    service: "workspaceRegistry",
    namespace: "workspaceRegistry",
    method,
    invocation: { kind: "direct" },
    parameters,
    result,
    sourceLocation: { file: "@local/dsh-archive-personal/lib/host/workspace.js", line: 1, column: 1 }
  };
}
const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
const sessionIdSchema = {
  parse(value) {
    if (typeof value !== "string" || value.length === 0) {
      throw new TypeError(`sessionId must be a non-empty string, got ${String(value)}`);
    }
    return value;
  }
};
const archivedSetSchema = {
  parse(input) {
    const value = record(input);
    if (!isStringArray(value.archivedSessionIds)) throw new TypeError("archivedSessionIds must be a string array");
    return value;
  }
};
const deletedSchema = {
  parse(input) {
    const value = record(input);
    if (value.deleted !== true) throw new TypeError("deleted must be true");
    return value;
  }
};
const archivedBatchTargetSchema = {
  parse(input) {
    const value = record(input);
    if (value.scope === "all" || value.scope === "ungrouped") return value;
    if (value.scope === "workspace" && typeof value.workspaceId === "string" && value.workspaceId.length > 0) {
      return value;
    }
    if (value.scope === "sessions" && isStringArray(value.sessionIds) && value.sessionIds.length > 0 && value.sessionIds.every((id) => id.length > 0)) {
      return value;
    }
    throw new TypeError("target.scope must be all, ungrouped, workspace with a non-empty workspaceId, or sessions with non-empty sessionIds");
  }
};
const deletedBatchSchema = {
  parse(input) {
    const value = record(input);
    for (const key of ["requestedSessionIds", "deletedSessionIds", "skippedSessionIds"]) {
      if (!isStringArray(value[key])) throw new TypeError(`${key} must be a string array`);
    }
    if (!Array.isArray(value.failures) || value.failures.some((f) => typeof f !== "object" || f === null || typeof f.sessionId !== "string" || typeof f.message !== "string")) {
      throw new TypeError("failures must contain sessionId/message objects");
    }
    return value;
  }
};
const archivedSessionMetadataSchema = {
  parse(input) {
    const value = record(input);
    if (!Array.isArray(value.items)) throw new TypeError("result.items must be an array");
    if (value.items.some((item) => typeof item !== "object" || item === null || typeof item.sessionId !== "string" || typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt))) {
      throw new TypeError("items must contain sessionId/createdAt objects");
    }
    return value;
  }
};
const orphanDiagnosisSchema = {
  parse(input) {
    const val = record(input);
    if (typeof val.count !== "number" || !Array.isArray(val.items) || typeof val.totalSizeBytes !== "number") {
      throw new TypeError("invalid orphan subagent diagnosis");
    }
    return val;
  }
};
const orphanCleanTargetSchema = {
  parse(input) {
    if (input === void 0 || input === null) return {};
    const val = record(input);
    if (val.sessionIds !== void 0 && !isStringArray(val.sessionIds)) {
      throw new TypeError("sessionIds must be an array of strings");
    }
    return val;
  }
};
const orphanCleanResultSchema = {
  parse(input) {
    const val = record(input);
    if (!Array.isArray(val.cleanedSessionIds) || !Array.isArray(val.skippedSessionIds) || !Array.isArray(val.failures)) {
      throw new TypeError("invalid orphan subagent clean result");
    }
    return val;
  }
};
const sessionMoveInputSchema = {
  parse(input) {
    const val = record(input);
    if (typeof val.sessionId !== "string" || !val.sessionId || typeof val.targetWorkspaceId !== "string" || !val.targetWorkspaceId) {
      throw new TypeError("sessionId and targetWorkspaceId must be non-empty strings");
    }
    return { sessionId: val.sessionId, targetWorkspaceId: val.targetWorkspaceId };
  }
};
const sessionMoveResultSchema = {
  parse(input) {
    const val = record(input);
    if (val.ok !== true) throw new TypeError("session move result must be ok: true");
    return val;
  }
};
const T = (name) => `@local/dsh-archive-personal/types#${name}`;
const jsonParam = (name, typeSymbol, schema, acceptsUndefined) => ({
  name,
  wire: name,
  source: "json",
  ...acceptsUndefined ? { acceptsUndefined: true } : {},
  codec: strictCodec(typeSymbol, schema)
});
function coreWorkspaceInvocations() {
  return [
    workspaceInvocation("unarchiveSession", [jsonParam("sessionId", "@deepseek-ai/dsh-session/types#SessionId", sessionIdSchema)], strictCodec(T("ArchivedSessionIds"), archivedSetSchema)),
    workspaceInvocation("deleteSession", [jsonParam("sessionId", "@deepseek-ai/dsh-session/types#SessionId", sessionIdSchema)], strictCodec(T("Deleted"), deletedSchema)),
    workspaceInvocation("deleteArchivedSessions", [jsonParam("target", T("ArchivedBatchTarget"), archivedBatchTargetSchema)], strictCodec(T("DeletedBatch"), deletedBatchSchema)),
    workspaceInvocation("archivedSessionMetadata", [], strictCodec(T("ArchivedSessionMetadata"), archivedSessionMetadataSchema)),
    workspaceInvocation("diagnoseOrphanSubagents", [], strictCodec(T("OrphanSubagentDiagnosis"), orphanDiagnosisSchema)),
    workspaceInvocation("cleanOrphanSubagents", [jsonParam("target", T("CleanOrphanTarget"), orphanCleanTargetSchema, true)], strictCodec(T("CleanOrphanResult"), orphanCleanResultSchema)),
    workspaceInvocation("moveSessionToWorkspace", [jsonParam("input", T("SessionMoveInput"), sessionMoveInputSchema)], strictCodec(T("SessionMoveResult"), sessionMoveResultSchema))
  ];
}
export {
  archivedBatchTargetSchema,
  archivedSessionMetadataSchema,
  archivedSetSchema,
  coreWorkspaceInvocations,
  deletedBatchSchema,
  deletedSchema,
  encodeJsonlSegment,
  errorCode,
  errorMessage,
  orphanCleanResultSchema,
  orphanCleanTargetSchema,
  orphanDiagnosisSchema,
  record,
  resolveWorkspaceMainDirectory,
  sessionIdSchema,
  sessionMoveInputSchema,
  sessionMoveResultSchema,
  strictCodec,
  workspaceInvocation
};
