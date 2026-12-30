// DSH 0.4+ 隔离验收传递依赖锁定表，防止不同 RC 宿主混版。
export function cordisTestDependencies(cordisVersion) {
	const bundles = {
		"4.3.0": {
			"@deepseek-ai/cordis": "4.3.0",
			"@deepseek-ai/schemastery": "3.21.0",
			"@deepseek-ai/cordis-plugin-group": "1.3.0",
			"@deepseek-ai/cordis-plugin-hmr": "1.3.0",
			"@deepseek-ai/cordis-plugin-include": "1.3.0",
			"@deepseek-ai/cordis-plugin-loader": "1.3.0",
			"@deepseek-ai/cordis-plugin-timer": "1.4.0",
		},
	};
	const bundle = bundles[cordisVersion];
	if (!bundle) throw new Error(`未登记的 Cordis 测试基线版本：${cordisVersion}`);
	return { ...bundle };
}

export function hostTestOverrides(version) {
	const supported = ["0.4.0-rc.1", "0.4.0-rc.2"];
	if (!supported.includes(version)) return {};
	const names = [
		"agent", "api-gateway", "brand", "client-connection", "client-locale", "client-store",
		"client-ui-conversation", "client-ui-primitives", "client-ui-renderer", "client-ui-settings",
		"client-ui-sidebar", "client-ui-slots", "client-ui-workspace", "compaction", "compaction-image-offload",
		"config-editor", "credentials", "deque", "error", "host-webserver", "llm", "ptc-runtime",
		"sandbox", "sandbox-policy", "scope", "session", "session-data", "session-data-persisted",
		"session-format", "session-format-catalog", "session-format-v0-to-v1", "session-format-v1-to-v2",
		"session-format-v2-to-v3", "session-format-v3-to-v4", "session-persistence", "session-persistence-jsonl",
		"session-projection", "session-projection-cache", "session-query", "session-store", "session-title",
		"settings", "spill", "spill-local", "storage", "storage-domain", "system-prompt", "timeout",
		"tool-todo", "tools", "typert-protocol", "typert-registry", "user-approval", "util-crypto",
		"util-values", "workspace", "client-shortcuts", "client-product-analytics",
	];
	return Object.fromEntries(names.map((name) => [`@deepseek-ai/dsh-${name}`, version]));
}
