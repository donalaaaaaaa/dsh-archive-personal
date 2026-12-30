import { spawn } from "node:child_process";

export type NativeCommandModule = {
	revealNativePath?: (path: string) => Promise<unknown>;
};

export type NativeSpawner = (file: string, args: string[]) => { unref(): void };

export async function revealPathInSystem(
	targetPath: string,
	injectedModule?: NativeCommandModule,
	spawner?: NativeSpawner,
): Promise<{ ok: boolean; via: "native-command" | "spawn" }> {
	try {
		const spec = "@deepseek-ai/dsh-native-command";
		const mod: NativeCommandModule = injectedModule ?? (await (import(spec) as Promise<NativeCommandModule>).catch(() => ({})));
		if (typeof mod.revealNativePath === "function") {
			await mod.revealNativePath(targetPath);
			return { ok: true, via: "native-command" };
		}
	} catch {}

	const spawnFn = spawner ?? ((file, args) => {
		if (process.env.DSH_ARCHIVE_MANAGER_MOCK_EXPLORER === "1") return { unref() {} };
		return spawn(file, args, { detached: true, stdio: "ignore" });
	});

	if (process.platform === "win32") spawnFn("explorer.exe", [targetPath]).unref();
	else if (process.platform === "darwin") spawnFn("open", [targetPath]).unref();
	else spawnFn("xdg-open", [targetPath]).unref();
	return { ok: true, via: "spawn" };
}
