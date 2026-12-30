// DSH Personal Archive 1.0.0 build. See NOTICE.
import { spawn } from "node:child_process";
async function revealPathInSystem(targetPath, injectedModule, spawner) {
  try {
    const spec = "@deepseek-ai/dsh-native-command";
    const mod = injectedModule ?? await import(spec).catch(() => ({}));
    if (typeof mod.revealNativePath === "function") {
      await mod.revealNativePath(targetPath);
      return { ok: true, via: "native-command" };
    }
  } catch {
  }
  const spawnFn = spawner ?? ((file, args) => {
    if (process.env.DSH_ARCHIVE_MANAGER_MOCK_EXPLORER === "1") return { unref() {
    } };
    return spawn(file, args, { detached: true, stdio: "ignore" });
  });
  if (process.platform === "win32") spawnFn("explorer.exe", [targetPath]).unref();
  else if (process.platform === "darwin") spawnFn("open", [targetPath]).unref();
  else spawnFn("xdg-open", [targetPath]).unref();
  return { ok: true, via: "spawn" };
}
export {
  revealPathInSystem
};
