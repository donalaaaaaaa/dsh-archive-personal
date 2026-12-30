// 轻量发布预检：校验 DSH 0.4+ 单包产物结构完整性。
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const required = [
	"package.json",
	"cordis.patch.yml",
	"lib/host/index.js",
	"lib/host/install.js",
	"lib/host/workspace.js",
	"lib/host/session-move.js",
	"lib/host/session-lifecycle.js",
	"lib/host/archive-policy.js",
	"lib/host/archive-facts.js",
	"lib/host/archive-journal.js",
	"lib/host/archive-service.js",
	"lib/host/archive-tools.js",
	"lib/host/plugin-updater.js",
	"lib/host/explorer-path-policy.js",
	"lib/host/native-explorer.js",
	"lib/shared/contracts.js",
	"lib/shared/settings.js",
	"lib/shared/discovery.js",
	"lib/shared/organizer.js",
	"lib/shared/experience.js",
	"lib/shared/api-base.js",
	"lib/shared/i18n.js",
	"lib/client.js",
	"assets/icon.svg",
	"LICENSE",
	"NOTICE",
	"README.md",
	"README.en.md",
	"CHANGELOG.md",
	"CHANGELOG.zh-CN.md",
];

let failed = false;
for (const rel of required) {
	try {
		await access(resolve(root, rel));
		console.log(`ok: ${rel}`);
	} catch {
		console.error(`missing: ${rel}`);
		failed = true;
	}
}

if (failed) process.exit(1);
console.log("package structure OK");
