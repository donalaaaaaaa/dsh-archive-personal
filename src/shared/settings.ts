/**
 * DSH 0.4 原生设置契约与纯归一化工具（宿主与客户端共用，零 Node 依赖）。
 *
 * `entryLocation`、`sidebarFavoriteStar`、`archiveToolsEnabled` 与 `autoCheckUpdates`
 * 统一接入 DSH 原生 `Config` (`@deepseek-ai/schemastery`) 与 `configForms` 设置体系。
 */

export const ARCHIVE_MANAGER_SETTINGS_NAMESPACE = "ui-workspace-archive-personal";
export const ENTRY_LOCATION_FIELD = "entryLocation";
export const SIDEBAR_FAVORITE_STAR_FIELD = "sidebarFavoriteStar";
export const ARCHIVE_TOOLS_ENABLED_FIELD = "archiveToolsEnabled";
export const AUTO_CHECK_UPDATES_FIELD = "autoCheckUpdates";

export const ENTRY_LOCATIONS = ["both", "sidebar", "settings"] as const;
export type EntryLocation = (typeof ENTRY_LOCATIONS)[number];
export const DEFAULT_ENTRY_LOCATION: EntryLocation = "settings";

export const FAVORITE_STAR_MODES = ["all", "favorites", "none"] as const;
export type FavoriteStarMode = (typeof FAVORITE_STAR_MODES)[number];
export const DEFAULT_FAVORITE_STAR_MODE: FavoriteStarMode = "all";

export const DEFAULT_ARCHIVE_TOOLS_ENABLED = true;
export const DEFAULT_AUTO_CHECK_UPDATES = true;

export interface ArchiveManagerSettings {
	entryLocation: EntryLocation;
	sidebarFavoriteStar: FavoriteStarMode;
	archiveToolsEnabled: boolean;
	autoCheckUpdates: boolean;
}

export function normalizeEntryLocation(value: unknown): EntryLocation {
	if (value === "both" || value === "sidebar" || value === "settings") return value;
	return DEFAULT_ENTRY_LOCATION;
}

export function normalizeFavoriteStarMode(value: unknown): FavoriteStarMode {
	if (value === "all" || value === "favorites" || value === "none") return value;
	if (value === false) return "none";
	return DEFAULT_FAVORITE_STAR_MODE;
}

export function normalizeArchiveToolsEnabled(value: unknown): boolean {
	return value !== false;
}

export function normalizeAutoCheckUpdates(value: unknown): boolean {
	return value !== false;
}

export function normalizeArchiveManagerSettings(value: unknown): ArchiveManagerSettings {
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return {
			entryLocation: DEFAULT_ENTRY_LOCATION,
			sidebarFavoriteStar: DEFAULT_FAVORITE_STAR_MODE,
			archiveToolsEnabled: DEFAULT_ARCHIVE_TOOLS_ENABLED,
			autoCheckUpdates: DEFAULT_AUTO_CHECK_UPDATES,
		};
	}
	const item = value as Record<string, unknown>;
	const entryLocation =
		item.entryLocation === "both" || item.entryLocation === "sidebar" || item.entryLocation === "settings"
			? item.entryLocation
			: item.sidebarEntry === true
				? "both"
				: DEFAULT_ENTRY_LOCATION;
	return {
		entryLocation,
		sidebarFavoriteStar: normalizeFavoriteStarMode(item.sidebarFavoriteStar),
		archiveToolsEnabled: normalizeArchiveToolsEnabled(item.archiveToolsEnabled),
		autoCheckUpdates: normalizeAutoCheckUpdates(item.autoCheckUpdates),
	};
}
