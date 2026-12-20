// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
function normalizeFavoriteStarMode(value) {
  if (value === "all" || value === "favorites" || value === "none") return value;
  return value === false ? "none" : "all";
}
function managerSettingsPath() {
  const custom = process.env.DSH_HOME;
  const home = typeof custom === "string" && custom.trim() !== "" ? custom.trim() : join(homedir(), ".dsh");
  return join(home, "archive-manager", "settings.json");
}
let writeQueue = Promise.resolve();
let cachedRead;
function enqueueWrite(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(() => {
  }, () => {
  });
  return next;
}
async function replaceTextFile(file, next) {
  await mkdir(dirname(file), { recursive: true });
  const nonce = randomUUID();
  const tmp = `${file}.${process.pid}.${nonce}.tmp`;
  const backup = `${file}.${process.pid}.${nonce}.bak`;
  await writeFile(tmp, next, "utf8");
  try {
    await rename(tmp, file);
    return;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code !== "EEXIST" && code !== "EPERM" && code !== "EACCES") {
      await unlink(tmp).catch(() => {
      });
      throw error;
    }
  }
  await unlink(backup).catch(() => {
  });
  await rename(file, backup);
  try {
    await rename(tmp, file);
  } catch (error) {
    await rename(backup, file).catch(() => {
    });
    await unlink(tmp).catch(() => {
    });
    throw error;
  }
  await unlink(backup).catch(() => {
  });
}
function defaultSettings() {
  return { entryLocation: "settings", sidebarEntry: false, sidebarFavoriteStar: "all", autoCheckUpdates: true, updateChannel: "stable" };
}
async function readSettings() {
  const path = managerSettingsPath();
  try {
    const info = await stat(path);
    const stamp = `${info.size}:${info.mtimeMs}`;
    if (cachedRead && cachedRead.path === path && cachedRead.stamp === stamp) {
      return { ...cachedRead.value };
    }
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return defaultSettings();
    const item = parsed;
    const entryLocation = item.entryLocation === "both" || item.entryLocation === "sidebar" || item.entryLocation === "settings" ? item.entryLocation : item.sidebarEntry === true ? "both" : "settings";
    const value = {
      entryLocation,
      sidebarEntry: entryLocation !== "settings",
      sidebarFavoriteStar: normalizeFavoriteStarMode(item.sidebarFavoriteStar),
      autoCheckUpdates: typeof item.autoCheckUpdates === "boolean" ? item.autoCheckUpdates : true,
      updateChannel: item.updateChannel === "prerelease" ? "prerelease" : "stable"
    };
    cachedRead = { path, stamp, value };
    return { ...value };
  } catch {
    if (cachedRead?.path === path) cachedRead = void 0;
    return defaultSettings();
  }
}
async function writeSettings(next) {
  const path = managerSettingsPath();
  const location = next.entryLocation ?? (next.sidebarEntry ? "both" : "settings");
  const normalized = {
    entryLocation: location,
    sidebarEntry: location !== "settings",
    sidebarFavoriteStar: normalizeFavoriteStarMode(next.sidebarFavoriteStar),
    autoCheckUpdates: typeof next.autoCheckUpdates === "boolean" ? next.autoCheckUpdates : true,
    updateChannel: next.updateChannel === "prerelease" ? "prerelease" : "stable"
  };
  await replaceTextFile(path, `${JSON.stringify(normalized, null, 2)}
`);
  cachedRead = void 0;
}
function updateSettings(mutator) {
  return enqueueWrite(async () => {
    const current = await readSettings();
    const result = mutator(current);
    await writeSettings(current);
    return result;
  });
}
const getEntryLocation = async () => (await readSettings()).entryLocation ?? "settings";
function setEntryLocation(location) {
  if (location !== "both" && location !== "sidebar" && location !== "settings") {
    throw new TypeError("entryLocation must be one of 'both', 'sidebar', or 'settings'");
  }
  return updateSettings((current) => {
    current.entryLocation = location;
    current.sidebarEntry = location !== "settings";
    return location;
  });
}
const getSidebarEntry = async () => {
  const current = await readSettings();
  return current.sidebarEntry ?? current.entryLocation !== "settings";
};
function setSidebarEntry(enabled) {
  if (typeof enabled !== "boolean") throw new TypeError("sidebarEntry must be a boolean");
  return updateSettings((current) => {
    const location = enabled ? current.entryLocation === "settings" ? "both" : current.entryLocation ?? "both" : "settings";
    current.entryLocation = location;
    current.sidebarEntry = enabled;
    return enabled;
  });
}
const getSidebarFavoriteStarMode = async () => normalizeFavoriteStarMode((await readSettings()).sidebarFavoriteStar);
function setSidebarFavoriteStarMode(mode) {
  if (mode !== "all" && mode !== "favorites" && mode !== "none") {
    throw new TypeError("sidebarFavoriteStar mode must be 'all', 'favorites', or 'none'");
  }
  return updateSettings((current) => {
    current.sidebarFavoriteStar = mode;
    return mode;
  });
}
const getSidebarFavoriteStar = async () => await getSidebarFavoriteStarMode() !== "none";
async function setSidebarFavoriteStar(value) {
  if (typeof value !== "boolean" && value !== "all" && value !== "favorites" && value !== "none") {
    throw new TypeError("sidebarFavoriteStar must be 'all', 'favorites', 'none', or a boolean");
  }
  if (typeof value === "boolean") {
    await setSidebarFavoriteStarMode(value ? "all" : "none");
    return value;
  }
  return setSidebarFavoriteStarMode(value);
}
const getAutoCheckUpdates = async () => (await readSettings()).autoCheckUpdates !== false;
function setAutoCheckUpdates(enabled) {
  if (typeof enabled !== "boolean") throw new TypeError("autoCheckUpdates must be a boolean");
  return updateSettings((current) => {
    current.autoCheckUpdates = enabled;
    return enabled;
  });
}
const getUpdateChannel = async () => (await readSettings()).updateChannel === "prerelease" ? "prerelease" : "stable";
function setUpdateChannel(channel) {
  if (channel !== "stable" && channel !== "prerelease") {
    throw new TypeError("updateChannel must be 'stable' or 'prerelease'");
  }
  return updateSettings((current) => {
    current.updateChannel = channel;
    return channel;
  });
}
export {
  getAutoCheckUpdates,
  getEntryLocation,
  getSidebarEntry,
  getSidebarFavoriteStar,
  getSidebarFavoriteStarMode,
  getUpdateChannel,
  managerSettingsPath,
  normalizeFavoriteStarMode,
  readSettings,
  setAutoCheckUpdates,
  setEntryLocation,
  setSidebarEntry,
  setSidebarFavoriteStar,
  setSidebarFavoriteStarMode,
  setUpdateChannel,
  writeSettings
};
