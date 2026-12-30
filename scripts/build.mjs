// DSH Personal Archive 1.0.0 构建脚本：从分层 src/{shared,host,ui,client} 生成原子发布的 lib/。
import { randomUUID } from "node:crypto";
import { access, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDirectory = join(root, "src");
const outputDirectory = join(root, "lib");
const stagingDirectory = join(root, `.dsh-archive-personal-build-${randomUUID()}`);
const backupDirectory = join(root, `.dsh-archive-personal-build-backup-${randomUUID()}`);
let previousOutputMoved = false;
let published = false;

async function bundledLicenseNotice(metafile) {
	const directories = new Map();
	for (const input of Object.keys(metafile.inputs)) {
		const match = input.replaceAll("\\", "/").match(/^(.*node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+))\//);
		if (match === null || match[2].startsWith("@deepseek-ai/")) continue;
		if (!directories.has(match[2])) directories.set(match[2], match[1]);
	}
	const blocks = [];
	for (const [name, directory] of [...directories].sort(([left], [right]) => left < right ? -1 : 1)) {
		const file = (await readdir(directory)).find((entry) => /^licen[sc]e/i.test(entry));
		if (file === undefined) {
			const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
			blocks.push(`${name}\n\n${typeof manifest.license === "string" ? manifest.license : "see package.json"} (declared in package.json)`);
			continue;
		}
		blocks.push(`${name}\n\n${(await readFile(join(directory, file), "utf8")).trim()}`);
	}
	return ["/*!", `Third-party notices for the ${blocks.length} packages bundled into this file.`, "", blocks.join("\n\n"), "*/"].join("\n");
}

async function exists(path) {
	try { await access(path); return true; } catch { return false; }
}

async function listTsFiles(dir) {
	const entries = await readdir(dir, { withFileTypes: true });
	return entries.filter((e) => e.isFile() && e.name.endsWith(".ts")).map((e) => join(dir, e.name));
}

try {
	const nodeEntryPoints = [
		...(await listTsFiles(join(sourceDirectory, "shared"))),
		...(await listTsFiles(join(sourceDirectory, "host"))),
	];

	await build({
		entryPoints: nodeEntryPoints,
		outdir: stagingDirectory,
		outbase: sourceDirectory,
		bundle: false,
		banner: { js: "// DSH Personal Archive 1.0.0 build. See NOTICE." },
		format: "esm",
		platform: "node",
		target: "node22",
	});

	const clientBundle = await build({
		entryPoints: [join(sourceDirectory, "client", "index.ts")],
		bundle: true,
		format: "cjs",
		platform: "browser",
		target: "es2022",
		external: ["@deepseek-ai/dsh-client-ui-primitives"],
		write: false,
		minify: true,
		keepNames: true,
		legalComments: "none",
		metafile: true,
		define: { "process.env.NODE_ENV": "\"production\"" },
		alias: {
			react: join(sourceDirectory, "client", "shims", "react.ts"),
			"react/jsx-runtime": join(sourceDirectory, "client", "shims", "jsx.ts"),
			"react-dom": join(sourceDirectory, "client", "shims", "react-dom.ts"),
			"react-dom/client": join(sourceDirectory, "client", "shims", "react-dom.ts"),
		},
	});
	const clientSource = clientBundle.outputFiles[0].text;
	const thirdPartyNotices = await bundledLicenseNotice(clientBundle.metafile);
	await writeFile(join(stagingDirectory, "client.js"), `// DSH Personal Archive 1.0.0 client bundle. See NOTICE.
window.__ModuleLoader__.load({
  id: "@local/dsh-archive-personal",
  factory: function(require) {
    globalThis.__dshArchiveReact = require("react");
    globalThis.__dshArchiveJsx = require("react/jsx-runtime");
    globalThis.__dshArchiveReactDOM = require("react-dom");
    globalThis.__dshArchiveReactDOMClient = require("react-dom/client");
    var module = { exports: {} };
    var exports = module.exports;
    ${clientSource}
    return module.exports.startArchiveClient(require);
  }
});
${thirdPartyNotices}
`);

	if (process.env.DSH_ARCHIVE_MANAGER_TEST_FAIL_BEFORE_PUBLISH === "1") {
		throw new Error("测试：在发布构建产物前中断");
	}

	if (await exists(outputDirectory)) {
		await rename(outputDirectory, backupDirectory);
		previousOutputMoved = true;
	}

	try {
		await rename(stagingDirectory, outputDirectory);
		published = true;
	} catch (error) {
		if (previousOutputMoved) await rename(backupDirectory, outputDirectory);
		throw error;
	}

	if (published && previousOutputMoved) await rm(backupDirectory, { recursive: true, force: true });
} finally {
	await rm(stagingDirectory, { recursive: true, force: true });
	if (published && previousOutputMoved && await exists(backupDirectory)) {
		await rm(backupDirectory, { recursive: true, force: true });
	}
}

console.log("[dsh-archive-personal] 已从分层 src 生成 DSH 0.4+ Host 与零框架客户端产物");
