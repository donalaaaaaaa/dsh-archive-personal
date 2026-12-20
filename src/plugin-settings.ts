import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type EntryLocation = "both" | "sidebar" | "settings";
export type FavoriteStarMode = "all" | "favorites" | "none";

export interface ArchiveManagerSettings {
	entryLocation?: EntryLocation;
	sidebarEntry?: boolean;
	sidebarFavoriteStar?: boolean | FavoriteStarMode;
	autoCheckUpdates?: boolean;
	updateChannel?: "stable" | "prerelease";
}

export function normalizeFavoriteStarMode(value: unknown): FavoriteStarMode {
	if (value === "all" || value === "favorites" || value === "none") return value;
	return value === false ? "none" : "all";
}

export function managerSettingsPath(): string {
	const custom = process.env.DSH_HOME;
	const home = typeof custom === "string" && custom.trim() !== "" ? custom.trim() : join(homedir(), ".dsh");
	return join(home, "archive-manager", "settings.json");
}

let writeQueue = Promise.resolve();
let cachedRead: { path: string; stamp: string; value: ArchiveManagerSettings } | undefined;

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
	const next = writeQueue.then(task, task);
	writeQueue = next.then(() => {}, () => {});
	return next;
}

async function replaceTextFile(file: string, next: string): Promise<void> {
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
			await unlink(tmp).catch(() => {});
			throw error;
		}
	}
	await unlink(backup).catch(() => {});
	await rename(file, backup);
	try {
		await rename(tmp, file);
	} catch (error) {
		await rename(backup, file).catch(() => {});
		await unlink(tmp).catch(() => {});
		throw error;
	}
	await unlink(backup).catch(() => {});
}

function defaultSettings(): ArchiveManagerSettings {
	return { entryLocation: "settings", sidebarEntry: false, sidebarFavoriteStar: "all", autoCheckUpdates: true, updateChannel: "stable" };
}

export async function readSettings(): Promise<ArchiveManagerSettings> {
	const path = managerSettingsPath();
	try {
		const info = await stat(path);
		const stamp = `${info.size}:${info.mtimeMs}`;
		if (cachedRead && cachedRead.path === path && cachedRead.stamp === stamp) {
			return { ...cachedRead.value };
		}
		const parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
		if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return defaultSettings();
		const item = parsed as Record<string, unknown>;
		const entryLocation: EntryLocation =
			item.entryLocation === "both" || item.entryLocation === "sidebar" || item.entryLocation === "settings"
				? item.entryLocation
				: item.sidebarEntry === true ? "both" : "settings";
		const value: ArchiveManagerSettings = {
			entryLocation,
			sidebarEntry: entryLocation !== "settings",
			sidebarFavoriteStar: normalizeFavoriteStarMode(item.sidebarFavoriteStar),
			autoCheckUpdates: typeof item.autoCheckUpdates === "boolean" ? item.autoCheckUpdates : true,
			updateChannel: item.updateChannel === "prerelease" ? "prerelease" : "stable",
		};
		cachedRead = { path, stamp, value };
		return { ...value };
	} catch {
		if (cachedRead?.path === path) cachedRead = undefined;
		return defaultSettings();
	}
}

export async function writeSettings(next: ArchiveManagerSettings): Promise<void> {
	const path = managerSettingsPath();
	const location = next.entryLocation ?? (next.sidebarEntry ? "both" : "settings");
	const normalized: ArchiveManagerSettings = {
		entryLocation: location,
		sidebarEntry: location !== "settings",
		sidebarFavoriteStar: normalizeFavoriteStarMode(next.sidebarFavoriteStar),
		autoCheckUpdates: typeof next.autoCheckUpdates === "boolean" ? next.autoCheckUpdates : true,
		updateChannel: next.updateChannel === "prerelease" ? "prerelease" : "stable",
	};
	await replaceTextFile(path, `${JSON.stringify(normalized, null, 2)}\n`);
	cachedRead = undefined;
}

function updateSettings<T>(mutator: (current: ArchiveManagerSettings) => T): Promise<T> {
	return enqueueWrite(async () => {
		const current = await readSettings();
		const result = mutator(current);
		await writeSettings(current);
		return result;
	});
}

export const getEntryLocation = async (): Promise<EntryLocation> => (await readSettings()).entryLocation ?? "settings";

export function setEntryLocation(location: EntryLocation): Promise<EntryLocation> {
	if (location !== "both" && location !== "sidebar" && location !== "settings") {
		throw new TypeError("entryLocation must be one of 'both', 'sidebar', or 'settings'");
	}
	return updateSettings((current) => {
		current.entryLocation = location;
		current.sidebarEntry = location !== "settings";
		return location;
	});
}

export const getSidebarEntry = async (): Promise<boolean> => {
	const current = await readSettings();
	return current.sidebarEntry ?? current.entryLocation !== "settings";
};

export function setSidebarEntry(enabled: boolean): Promise<boolean> {
	if (typeof enabled !== "boolean") throw new TypeError("sidebarEntry must be a boolean");
	return updateSettings((current) => {
		const location: EntryLocation = enabled ? (current.entryLocation === "settings" ? "both" : current.entryLocation ?? "both") : "settings";
		current.entryLocation = location;
		current.sidebarEntry = enabled;
		return enabled;
	});
}

export const getSidebarFavoriteStarMode = async (): Promise<FavoriteStarMode> =>
	normalizeFavoriteStarMode((await readSettings()).sidebarFavoriteStar);

export function setSidebarFavoriteStarMode(mode: FavoriteStarMode): Promise<FavoriteStarMode> {
	if (mode !== "all" && mode !== "favorites" && mode !== "none") {
		throw new TypeError("sidebarFavoriteStar mode must be 'all', 'favorites', or 'none'");
	}
	return updateSettings((current) => {
		current.sidebarFavoriteStar = mode;
		return mode;
	});
}

export const getSidebarFavoriteStar = async (): Promise<boolean> => (await getSidebarFavoriteStarMode()) !== "none";

export async function setSidebarFavoriteStar(value: FavoriteStarMode | boolean): Promise<boolean | FavoriteStarMode> {
	if (typeof value !== "boolean" && value !== "all" && value !== "favorites" && value !== "none") {
		throw new TypeError("sidebarFavoriteStar must be 'all', 'favorites', 'none', or a boolean");
	}
	if (typeof value === "boolean") {
		await setSidebarFavoriteStarMode(value ? "all" : "none");
		return value;
	}
	return setSidebarFavoriteStarMode(value);
}

export const getAutoCheckUpdates = async (): Promise<boolean> => (await readSettings()).autoCheckUpdates !== false;

export function setAutoCheckUpdates(enabled: boolean): Promise<boolean> {
	if (typeof enabled !== "boolean") throw new TypeError("autoCheckUpdates must be a boolean");
	return updateSettings((current) => {
		current.autoCheckUpdates = enabled;
		return enabled;
	});
}

export const getUpdateChannel = async (): Promise<"stable" | "prerelease"> =>
	(await readSettings()).updateChannel === "prerelease" ? "prerelease" : "stable";

export function setUpdateChannel(channel: "stable" | "prerelease"): Promise<"stable" | "prerelease"> {
	if (channel !== "stable" && channel !== "prerelease") {
		throw new TypeError("updateChannel must be 'stable' or 'prerelease'");
	}
	return updateSettings((current) => {
		current.updateChannel = channel;
		return channel;
	});
}
