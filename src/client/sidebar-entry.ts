import * as React from "react";
import { Button, IconArchiveOutlineMedium, SegmentedControl, Switch } from "@deepseek-ai/dsh-client-ui-primitives";
import type { ConfigForm, ConfigFormSnapshot, ConfigForms } from "@deepseek-ai/dsh-client-ui-settings/client";
import type { ClientContext } from "./compat.js";
import type { Translate } from "./types.js";
import type { PluginUpdateInfo, PluginUpdateInstallResult } from "../host/plugin-updater.js";
import {
	ARCHIVE_MANAGER_SETTINGS_NAMESPACE,
	ARCHIVE_TOOLS_ENABLED_FIELD,
	AUTO_CHECK_UPDATES_FIELD,
	DEFAULT_ARCHIVE_TOOLS_ENABLED,
	DEFAULT_AUTO_CHECK_UPDATES,
	DEFAULT_ENTRY_LOCATION,
	DEFAULT_FAVORITE_STAR_MODE,
	ENTRY_LOCATION_FIELD,
	SIDEBAR_FAVORITE_STAR_FIELD,
	normalizeArchiveToolsEnabled,
	normalizeAutoCheckUpdates,
	normalizeEntryLocation,
	normalizeFavoriteStarMode,
	type ArchiveManagerSettings,
	type EntryLocation,
	type FavoriteStarMode,
} from "../shared/settings.js";

const h = React.createElement;
export const BUNDLE_KEY = "@local/dsh-archive-personal";
export const SIDEBAR_PANEL_ID = "archived-sessions";
export const SIDEBAR_PANEL_ORDER = 4;
export const SIDEBAR_ENTRY_STYLE_ID = "dsham-sidebar-entry-style";

export const sidebarEntryCss = [
	".dsham_mainPanel{box-sizing:border-box;height:100%;min-height:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;padding:20px clamp(16px,3vw,32px) 24px}",
	".dsham_mainPanel>*{width:100%;max-width:1280px;height:100%;min-height:0}",
	".dsham_bundle_row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2,#e4e7ee)}",
	".dsham_bundle_label_box{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;text-align:left}",
	".dsham_bundle_title{font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary,#16181d)}",
	".dsham_bundle_desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#5c6475)}",
	".dsham_bundle_error{font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary,#dc2626);margin-top:2px}",
	".dsham_bundle_status{font-size:12px;line-height:17px;color:var(--dsw-alias-state-business-primary,#2f6feb);margin-top:3px}",
	".dsham_bundle_actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;flex:none}",
	".dsham_bundle_link{font-size:12px;color:var(--dsw-alias-link,#2f6feb);text-decoration:none}",
	".dsham_bundle_link:hover{text-decoration:underline}",
].join("");

export function ensureSidebarEntryStyle(): void {
	if (typeof document === "undefined" || typeof document.getElementById !== "function" || document.getElementById(SIDEBAR_ENTRY_STYLE_ID) !== null) return;
	const style = document.createElement("style");
	style.id = SIDEBAR_ENTRY_STYLE_ID;
	style.textContent = sidebarEntryCss;
	(document.head ?? document.documentElement)?.appendChild?.(style);
}

export function ArchiveSidebarIcon(props?: { size?: number }) {
	return h(IconArchiveOutlineMedium, { size: typeof props?.size === "number" ? props.size : 16 });
}

export function ArchiveBundleConfigCard(props: {
	t: Translate;
	location?: EntryLocation;
	onLocationChange?: (location: EntryLocation) => void;
	errorMessage?: string | null;
	favoriteStarErrorMessage?: string | null;
	enabled?: boolean;
	onToggle?: (enabled: boolean) => void;
	disabled?: boolean;
	sidebarFavoriteStarEnabled?: boolean;
	onToggleSidebarFavoriteStar?: (enabled: boolean) => void;
	sidebarFavoriteStarDisabled?: boolean;
	sidebarFavoriteStarMode?: FavoriteStarMode;
	onSidebarFavoriteStarModeChange?: (mode: FavoriteStarMode) => void;
	archiveToolsEnabled?: boolean;
	onToggleArchiveTools?: (enabled: boolean) => void;
	archiveToolsDisabled?: boolean;
	archiveToolsErrorMessage?: string | null;
	autoCheckUpdates?: boolean;
	onAutoCheckUpdatesChange?: (enabled: boolean) => void;
	updateInfo?: PluginUpdateInfo | null;
	updateBusy?: boolean;
	updateNotice?: string | null;
	updateError?: string | null;
	onCheckUpdates?: () => void;
	onInstallUpdate?: () => void;
}) {
	ensureSidebarEntryStyle();
	const {
		t, location, onLocationChange, errorMessage, favoriteStarErrorMessage, enabled = false, onToggle, disabled,
		sidebarFavoriteStarEnabled = true, onToggleSidebarFavoriteStar, sidebarFavoriteStarDisabled,
		sidebarFavoriteStarMode, onSidebarFavoriteStarModeChange,
		archiveToolsEnabled = DEFAULT_ARCHIVE_TOOLS_ENABLED, onToggleArchiveTools, archiveToolsDisabled, archiveToolsErrorMessage,
		autoCheckUpdates = DEFAULT_AUTO_CHECK_UPDATES, onAutoCheckUpdatesChange, updateInfo, updateBusy = false,
		updateNotice, updateError, onCheckUpdates, onInstallUpdate,
	} = props;

	const row = (key: string, title: string, desc: string, control: React.ReactNode, err?: string | null, extra?: React.ReactNode) =>
		h("div", { key, className: "dsham_bundle_row" },
			h("div", { className: "dsham_bundle_label_box" },
				h("span", { className: "dsham_bundle_title" }, title),
				h("span", { className: "dsham_bundle_desc" }, desc),
				err ? h("span", { className: "dsham_bundle_error", role: "alert" }, err) : null,
				extra ?? null,
			),
			control,
		);

	const statusLine = updateNotice
		? h("span", { className: "dsham_bundle_status", role: "status" }, updateNotice)
		: updateInfo?.error
			? h("span", { className: "dsham_bundle_error", role: "alert" }, t("update.failed", { detail: updateInfo.error }))
			: updateInfo?.hasUpdate && updateInfo.latestVersion
				? h("span", { className: "dsham_bundle_status", role: "status" },
					t("update.available", { latest: updateInfo.latestVersion, current: updateInfo.currentVersion }),
					updateInfo.releaseUrl ? h(React.Fragment, null, " · ", h("a", { className: "dsham_bundle_link", href: updateInfo.releaseUrl, target: "_blank", rel: "noopener noreferrer" }, t("update.viewRelease"))) : null,
				)
				: updateInfo?.latestVersion
					? h("span", { className: "dsham_bundle_desc" }, t("update.upToDate", { version: updateInfo.currentVersion }))
					: null;

	const rows: React.ReactNode[] = [
		row("entry-location", t("entry.location.title"), t("entry.location.desc"), h(SegmentedControl, {
			id: "dsham-bundle-entry-location",
			value: location ?? (enabled ? "both" : "settings"),
			label: t("entry.location.title"),
			disabled,
			onChange: (next: string) => {
				if (next === "both" || next === "sidebar" || next === "settings") {
					if (onLocationChange) onLocationChange(next);
					else onToggle?.(next !== "settings");
				}
			},
			options: [
				{ value: "both", label: t("entry.location.both") },
				{ value: "sidebar", label: t("entry.location.sidebar") },
				{ value: "settings", label: t("entry.location.settings") },
			],
		}), errorMessage),
	];

	if (onSidebarFavoriteStarModeChange || onToggleSidebarFavoriteStar) {
		rows.push(row("sidebar-favorite-star", t("sidebar.favoriteStar.title"), t("sidebar.favoriteStar.desc"), h(SegmentedControl, {
			id: "dsham-bundle-favorite-star-mode",
			value: sidebarFavoriteStarMode ?? (sidebarFavoriteStarEnabled === false ? "none" : "all"),
			label: t("sidebar.favoriteStar.title"),
			disabled: sidebarFavoriteStarDisabled ?? disabled,
			onChange: (next: string) => {
				if (next === "all" || next === "favorites" || next === "none") {
					if (onSidebarFavoriteStarModeChange) onSidebarFavoriteStarModeChange(next);
					else onToggleSidebarFavoriteStar?.(next !== "none");
				}
			},
			options: [
				{ value: "all", label: t("sidebar.favoriteStar.all") },
				{ value: "favorites", label: t("sidebar.favoriteStar.favorites") },
				{ value: "none", label: t("sidebar.favoriteStar.none") },
			],
		}), favoriteStarErrorMessage));
	}

	if (onToggleArchiveTools) {
		rows.push(row("archive-tools", t("archiveTools.enabled.title"), t("archiveTools.enabled.desc"), h(Switch, {
			checked: archiveToolsEnabled ?? DEFAULT_ARCHIVE_TOOLS_ENABLED,
			onChange: onToggleArchiveTools,
			label: t("archiveTools.enabled.title"),
			disabled: archiveToolsDisabled ?? disabled,
		}), archiveToolsErrorMessage));
	}

	if (onAutoCheckUpdatesChange || onCheckUpdates) {
		rows.push(row("plugin-update", t("update.title"), t("update.desc"), h("div", { className: "dsham_bundle_actions" },
			onAutoCheckUpdatesChange ? h(SegmentedControl, {
				id: "dsham-bundle-auto-update",
				value: autoCheckUpdates ? "on" : "off",
				label: t("update.title"),
				disabled: updateBusy || disabled,
				onChange: (next: string) => onAutoCheckUpdatesChange(next === "on"),
				options: [{ value: "on", label: t("update.auto.on") }, { value: "off", label: t("update.auto.off") }],
			}) : null,
			onCheckUpdates ? h(Button, { variant: "outline", size: "sm", disabled: updateBusy, onClick: onCheckUpdates }, t(updateBusy ? "update.checking" : "update.check")) : null,
			updateInfo?.hasUpdate && onInstallUpdate ? h(Button, { variant: "primary", size: "sm", disabled: updateBusy, onClick: onInstallUpdate }, t(updateBusy ? "update.installing" : "update.install")) : null,
		), updateError, statusLine));
	}

	return h(React.Fragment, null, rows);
}

export function ArchiveBundleConfigCardWrapper(props: {
	t: Translate;
	getLocation: () => EntryLocation;
	setLocation: (next: EntryLocation) => Promise<unknown>;
	getSidebarFavoriteStarMode?: () => FavoriteStarMode;
	setSidebarFavoriteStarMode?: (next: FavoriteStarMode) => Promise<unknown>;
	getSidebarFavoriteStarEnabled?: () => boolean;
	setSidebarFavoriteStar?: (next: boolean) => Promise<unknown>;
	getArchiveToolsEnabled?: () => boolean;
	setArchiveToolsEnabled?: (next: boolean) => Promise<unknown>;
	getAutoCheckUpdates?: () => boolean;
	setAutoCheckUpdates?: (next: boolean) => Promise<unknown>;
	getUpdateInfo?: () => PluginUpdateInfo | null;
	checkUpdates?: () => Promise<PluginUpdateInfo | null>;
	installUpdate?: () => Promise<PluginUpdateInstallResult | null>;
	isWritable?: () => boolean;
	subscribe: (fn: () => void) => () => void;
}) {
	const readStar = (): FavoriteStarMode => props.getSidebarFavoriteStarMode?.() ?? (props.getSidebarFavoriteStarEnabled?.() === false ? "none" : "all");
	const readTools = (): boolean => props.getArchiveToolsEnabled?.() ?? DEFAULT_ARCHIVE_TOOLS_ENABLED;
	const readAuto = (): boolean => props.getAutoCheckUpdates?.() ?? DEFAULT_AUTO_CHECK_UPDATES;
	const readWritable = (): boolean => props.isWritable?.() ?? true;

	const [location, setLocation] = React.useState<EntryLocation>(props.getLocation);
	const [starMode, setStarMode] = React.useState<FavoriteStarMode>(readStar);
	const [archiveToolsEnabled, setArchiveToolsEnabled] = React.useState<boolean>(readTools);
	const [autoUpdates, setAutoUpdates] = React.useState<boolean>(readAuto);
	const [writable, setWritable] = React.useState<boolean>(readWritable);
	const [updateInfo, setUpdateInfo] = React.useState<PluginUpdateInfo | null>(() => props.getUpdateInfo?.() ?? null);
	const [updateBusy, setUpdateBusy] = React.useState(false);
	const [updateNotice, setUpdateNotice] = React.useState<string | null>(null);
	const [updateError, setUpdateError] = React.useState<string | null>(null);
	const [saveError, setSaveError] = React.useState<string | null>(null);
	const [starError, setStarError] = React.useState<string | null>(null);
	const [toolsError, setToolsError] = React.useState<string | null>(null);
	const [savingLocation, setSavingLocation] = React.useState(false);
	const [savingStar, setSavingStar] = React.useState(false);
	const [savingTools, setSavingTools] = React.useState(false);

	React.useEffect(() => {
		const sync = () => {
			setLocation(props.getLocation());
			setStarMode(readStar());
			setArchiveToolsEnabled(readTools());
			setAutoUpdates(readAuto());
			setWritable(readWritable());
			if (props.getUpdateInfo) setUpdateInfo(props.getUpdateInfo());
		};
		sync();
		return props.subscribe(sync);
	}, [props]);

	return h(ArchiveBundleConfigCard, {
		t: props.t,
		location,
		errorMessage: saveError,
		favoriteStarErrorMessage: starError,
		archiveToolsErrorMessage: toolsError,
		disabled: savingLocation || !writable,
		onLocationChange: (next) => {
			setSavingLocation(true); setSaveError(null); setLocation(next);
			props.setLocation(next).catch((err) => {
				console.error("archive-manager: setLocation failed:", err);
				setLocation(props.getLocation());
				setSaveError(props.t("entry.location.saveFailed") || "保存入口设置失败");
			}).finally(() => setSavingLocation(false));
		},
		sidebarFavoriteStarMode: starMode,
		sidebarFavoriteStarEnabled: starMode !== "none",
		sidebarFavoriteStarDisabled: savingStar || !writable,
		onSidebarFavoriteStarModeChange: (props.setSidebarFavoriteStarMode || props.setSidebarFavoriteStar) ? (next) => {
			setSavingStar(true); setStarError(null); setStarMode(next);
			(props.setSidebarFavoriteStarMode ? props.setSidebarFavoriteStarMode(next) : props.setSidebarFavoriteStar!(next !== "none"))
				.catch((err) => {
					console.error("archive-manager: setSidebarFavoriteStarMode failed:", err);
					setStarMode(readStar());
					setStarError(props.t("sidebar.favoriteStar.saveFailed") || "保存收藏星标设置失败");
				}).finally(() => setSavingStar(false));
		} : undefined,
		archiveToolsEnabled,
		archiveToolsDisabled: savingTools || !writable,
		onToggleArchiveTools: props.setArchiveToolsEnabled ? (next) => {
			setSavingTools(true); setToolsError(null); setArchiveToolsEnabled(next);
			props.setArchiveToolsEnabled!(next).catch((err) => {
				console.error("archive-manager: setArchiveToolsEnabled failed:", err);
				setArchiveToolsEnabled(readTools());
				setToolsError(props.t("archiveTools.enabled.saveFailed") || "保存归档工具开关失败");
			}).finally(() => setSavingTools(false));
		} : undefined,
		autoCheckUpdates: autoUpdates,
		onAutoCheckUpdatesChange: props.setAutoCheckUpdates ? (next) => {
			setUpdateBusy(true); setUpdateError(null); setAutoUpdates(next);
			props.setAutoCheckUpdates!(next).catch((err) => {
				setAutoUpdates(readAuto());
				setUpdateError(err instanceof Error ? err.message : String(err));
			}).finally(() => setUpdateBusy(false));
		} : undefined,
		updateInfo, updateBusy, updateNotice, updateError,
		onCheckUpdates: props.checkUpdates ? () => {
			setUpdateBusy(true); setUpdateError(null); setUpdateNotice(null);
			props.checkUpdates!().then((info) => { if (info) setUpdateInfo(info); })
				.catch((err) => setUpdateError(err instanceof Error ? err.message : String(err)))
				.finally(() => setUpdateBusy(false));
		} : undefined,
		onInstallUpdate: props.installUpdate ? () => {
			setUpdateBusy(true); setUpdateError(null); setUpdateNotice(null);
			props.installUpdate!().then((res) => { if (res?.message) setUpdateNotice(res.message); })
				.catch((err) => setUpdateError(err instanceof Error ? err.message : String(err)))
				.finally(() => setUpdateBusy(false));
		} : undefined,
	});
}

export interface SetupSidebarEntryOptions {
	callUpdateApi?: (options?: RequestInit) => Promise<{ autoCheckUpdates?: boolean; status?: PluginUpdateInfo | null; install?: PluginUpdateInstallResult }>;
	renderPanel: (ownerProps?: Record<string, unknown>) => React.ReactNode;
	injectProps?: () => Record<string, unknown>;
	ns: string;
	settingsNamespace?: string;
	configForms?: ConfigForms;
	onSidebarFavoriteStarChange?: (enabled: boolean) => void;
	onSidebarFavoriteStarModeChange?: (mode: FavoriteStarMode) => void;
	onLocationChange?: (location: EntryLocation) => void;
}

export interface SidebarEntryController {
	getLocation(): EntryLocation;
	setLocation(location: EntryLocation): Promise<EntryLocation>;
	isSettingsSectionEnabled(): boolean;
	isEnabled(): boolean;
	isSupported(): boolean;
	setEnabled(next: boolean): Promise<boolean>;
	isSidebarFavoriteStarEnabled(): boolean;
	setSidebarFavoriteStar(next: boolean): Promise<boolean>;
	getSidebarFavoriteStarMode(): FavoriteStarMode;
	setSidebarFavoriteStarMode(mode: FavoriteStarMode): Promise<FavoriteStarMode>;
	getArchiveToolsEnabled(): boolean;
	setArchiveToolsEnabled(next: boolean): Promise<boolean>;
	getAutoCheckUpdates(): boolean;
	setAutoCheckUpdates(next: boolean): Promise<boolean>;
	destroy(): void;
}

export function setupSidebarEntry(ctx: ClientContext, options: SetupSidebarEntryOptions): SidebarEntryController {
	ensureSidebarEntryStyle();
	if (!ctx.locale) {
		return {
			getLocation: () => DEFAULT_ENTRY_LOCATION,
			setLocation: async () => DEFAULT_ENTRY_LOCATION,
			isSettingsSectionEnabled: () => true,
			isEnabled: () => false,
			isSupported: () => false,
			setEnabled: async () => false,
			isSidebarFavoriteStarEnabled: () => true,
			setSidebarFavoriteStar: async () => false,
			getSidebarFavoriteStarMode: () => DEFAULT_FAVORITE_STAR_MODE,
			setSidebarFavoriteStarMode: async () => DEFAULT_FAVORITE_STAR_MODE,
			getArchiveToolsEnabled: () => DEFAULT_ARCHIVE_TOOLS_ENABLED,
			setArchiveToolsEnabled: async () => DEFAULT_ARCHIVE_TOOLS_ENABLED,
			getAutoCheckUpdates: () => DEFAULT_AUTO_CHECK_UPDATES,
			setAutoCheckUpdates: async () => DEFAULT_AUTO_CHECK_UPDATES,
			destroy: () => {},
		};
	}

	const { renderPanel, ns } = options;
	const settingsNamespace = options.settingsNamespace ?? ARCHIVE_MANAGER_SETTINGS_NAMESPACE;
	let entryLocation: EntryLocation = DEFAULT_ENTRY_LOCATION;
	let sidebarFavoriteStarMode: FavoriteStarMode = DEFAULT_FAVORITE_STAR_MODE;
	let archiveToolsEnabled = DEFAULT_ARCHIVE_TOOLS_ENABLED;
	let autoCheckUpdates = DEFAULT_AUTO_CHECK_UPDATES;
	let updateInfo: PluginUpdateInfo | null = null;
	let sidebarSupported = false;
	let mainSupported = false;
	let destroyed = false;
	let offPanel: (() => void) | null = null;
	let offRow: (() => void) | null = null;
	let epoch = 0, favoriteStarEpoch = 0, archiveToolsEpoch = 0, autoUpdateEpoch = 0;
	let pendingLocationWrites = 0, pendingStarWrites = 0, pendingArchiveToolsWrites = 0, pendingAutoUpdateWrites = 0;
	let layoutService: { selectPanel(id: string | null): void; panelInfo?: { getSnapshot(): { activePanelId?: string | null } } } | undefined;
	let attachedForms: ConfigForms | undefined;
	let activeForm: ConfigForm<ArchiveManagerSettings> | undefined;
	let unsubscribeForm: (() => void) | null = null;
	let configFormsInjectDisposer: (() => void) | null = null;
	let configFormsServiceDisposer: (() => void) | null = null;
	let layoutInjectDisposer: (() => void) | null = null;
	const listeners = new Set<() => void>();

	const isSidebarEnabled = () => entryLocation === "both" || entryLocation === "sidebar";
	const isSettingsSectionEnabled = () => entryLocation === "both" || entryLocation === "settings";
	const isFormWritable = (): boolean => {
		if (!activeForm) return false;
		const snap = activeForm.getSnapshot();
		return snap.status === "ready" && snap.writable;
	};
	const notify = () => { if (!destroyed) for (const fn of listeners) try { fn(); } catch {} };
	const safeCall = (fn: (() => void) | null) => { if (fn) try { fn(); } catch {} };

	const mountMain = () => {
		if (destroyed || !mainSupported || !isSidebarEnabled() || offPanel) return;
		const res = ctx.slots.register(
			{ name: "main", key: SIDEBAR_PANEL_ID, locale: ns, inject: () => Object.assign({ t: ctx.locale?.bind ? ctx.locale.bind(ns) : undefined }, options.injectProps?.() ?? {}) },
			(ownerProps?: unknown) => h("div", { className: "dsham_mainPanel" }, renderPanel(ownerProps as Record<string, unknown> | undefined)),
		);
		offPanel = typeof res === "function" ? (res as () => void) : () => {};
	};
	const mountRow = () => {
		if (destroyed || !sidebarSupported || !isSidebarEnabled() || offRow) return;
		const res = ctx.slots.register(
			{ name: "sidebar.panellist", id: SIDEBAR_PANEL_ID, order: SIDEBAR_PANEL_ORDER, label: () => ctx.locale.bind(ns)("archives.title"), locale: ns },
			(ownerProps?: unknown) => ArchiveSidebarIcon(ownerProps && typeof ownerProps === "object" && "size" in ownerProps ? (ownerProps as { size?: number }) : undefined),
		);
		offRow = typeof res === "function" ? (res as () => void) : () => {};
	};
	const sync = () => {
		if (destroyed) return;
		if (isSidebarEnabled()) { mountMain(); mountRow(); return; }
		try { if (layoutService?.panelInfo?.getSnapshot().activePanelId === SIDEBAR_PANEL_ID) layoutService.selectPanel(null); } catch {}
		safeCall(offRow); offRow = null; safeCall(offPanel); offPanel = null;
	};

	const emitLocation = (next: EntryLocation) => { try { options.onLocationChange?.(next); } catch {} };
	const emitStar = (next: FavoriteStarMode) => { try { if (options.onSidebarFavoriteStarModeChange) options.onSidebarFavoriteStarModeChange(next); else options.onSidebarFavoriteStarChange?.(next !== "none"); } catch {} };

	const adoptSnapshot = (snap: ConfigFormSnapshot<ArchiveManagerSettings>) => {
		if (destroyed) return;
		if (snap.status === "ready" && snap.value) {
			if (pendingLocationWrites === 0) {
				const nextLoc = normalizeEntryLocation(snap.value.entryLocation);
				if (nextLoc !== entryLocation) { entryLocation = nextLoc; sync(); emitLocation(entryLocation); }
			}
			if (pendingStarWrites === 0) {
				const nextStar = normalizeFavoriteStarMode(snap.value.sidebarFavoriteStar);
				if (nextStar !== sidebarFavoriteStarMode) { sidebarFavoriteStarMode = nextStar; emitStar(sidebarFavoriteStarMode); }
			}
			if (pendingArchiveToolsWrites === 0) {
				archiveToolsEnabled = normalizeArchiveToolsEnabled(snap.value.archiveToolsEnabled);
			}
			if (pendingAutoUpdateWrites === 0) {
				autoCheckUpdates = normalizeAutoCheckUpdates(snap.value.autoCheckUpdates);
			}
		}
		notify();
	};

	const releaseCurrentForm = () => {
		safeCall(unsubscribeForm); unsubscribeForm = null;
		attachedForms = undefined; activeForm = undefined;
		notify();
	};

	const attachConfigForms = (forms: ConfigForms | undefined): (() => void) => {
		if (destroyed || !forms || typeof forms.get !== "function") return () => {};
		let form: ConfigForm<ArchiveManagerSettings> | undefined;
		try { form = forms.get<ArchiveManagerSettings>(settingsNamespace); } catch { releaseCurrentForm(); return () => {}; }
		if (!form || typeof form.getSnapshot !== "function" || typeof form.subscribe !== "function") { releaseCurrentForm(); return () => {}; }
		const release = () => { if (activeForm === form) releaseCurrentForm(); };
		if (attachedForms === forms && activeForm === form) return release;
		safeCall(unsubscribeForm); unsubscribeForm = null;
		attachedForms = forms; activeForm = form;
		try {
			unsubscribeForm = form.subscribe(() => adoptSnapshot(form.getSnapshot()));
			adoptSnapshot(form.getSnapshot());
		} catch { releaseCurrentForm(); return () => {}; }
		return release;
	};

	const requireWritableForm = (): ConfigForm<ArchiveManagerSettings> => {
		if (!activeForm) throw new Error("archive-manager: settings form is unavailable");
		const snap = activeForm.getSnapshot();
		if (snap.status !== "ready" || !snap.writable) throw new Error("archive-manager: settings form is read-only or not ready");
		return activeForm;
	};

	const setLocation = async (next: EntryLocation): Promise<EntryLocation> => {
		if (destroyed) return entryLocation;
		const form = requireWritableForm();
		const cur = ++epoch; const prev = entryLocation;
		pendingLocationWrites++; entryLocation = next; sync(); notify(); emitLocation(next);
		try {
			if (!(await form.set(ENTRY_LOCATION_FIELD, next))) throw new Error("archive-manager: host rejected entryLocation update");
			return entryLocation;
		} catch (err) {
			if (!destroyed && cur === epoch) {
				const latest = activeForm?.getSnapshot();
				entryLocation = latest?.status === "ready" && latest.value ? normalizeEntryLocation(latest.value.entryLocation) : prev;
				sync(); notify(); emitLocation(entryLocation);
			}
			throw err;
		} finally {
			pendingLocationWrites = Math.max(0, pendingLocationWrites - 1);
			if (!destroyed && pendingLocationWrites === 0 && activeForm) adoptSnapshot(activeForm.getSnapshot());
		}
	};

	const setSidebarFavoriteStarMode = async (next: FavoriteStarMode): Promise<FavoriteStarMode> => {
		if (destroyed) return sidebarFavoriteStarMode;
		const form = requireWritableForm();
		const cur = ++favoriteStarEpoch; const prev = sidebarFavoriteStarMode;
		pendingStarWrites++; sidebarFavoriteStarMode = next; notify(); emitStar(next);
		try {
			if (!(await form.set(SIDEBAR_FAVORITE_STAR_FIELD, next))) throw new Error("archive-manager: host rejected sidebarFavoriteStar update");
			return sidebarFavoriteStarMode;
		} catch (err) {
			if (!destroyed && cur === favoriteStarEpoch) {
				const latest = activeForm?.getSnapshot();
				sidebarFavoriteStarMode = latest?.status === "ready" && latest.value ? normalizeFavoriteStarMode(latest.value.sidebarFavoriteStar) : prev;
				notify(); emitStar(sidebarFavoriteStarMode);
			}
			throw err;
		} finally {
			pendingStarWrites = Math.max(0, pendingStarWrites - 1);
			if (!destroyed && pendingStarWrites === 0 && activeForm) adoptSnapshot(activeForm.getSnapshot());
		}
	};

	const setArchiveToolsEnabled = async (next: boolean): Promise<boolean> => {
		if (destroyed) return archiveToolsEnabled;
		const form = requireWritableForm();
		const cur = ++archiveToolsEpoch; const prev = archiveToolsEnabled;
		pendingArchiveToolsWrites++; archiveToolsEnabled = next; notify();
		try {
			if (!(await form.set(ARCHIVE_TOOLS_ENABLED_FIELD, next))) throw new Error("archive-manager: host rejected archiveToolsEnabled update");
			return archiveToolsEnabled;
		} catch (err) {
			if (!destroyed && cur === archiveToolsEpoch) {
				const latest = activeForm?.getSnapshot();
				archiveToolsEnabled = latest?.status === "ready" && latest.value ? normalizeArchiveToolsEnabled(latest.value.archiveToolsEnabled) : prev;
				notify();
			}
			throw err;
		} finally {
			pendingArchiveToolsWrites = Math.max(0, pendingArchiveToolsWrites - 1);
			if (!destroyed && pendingArchiveToolsWrites === 0 && activeForm) adoptSnapshot(activeForm.getSnapshot());
		}
	};

	const setAutoCheckUpdates = async (next: boolean): Promise<boolean> => {
		if (destroyed) return autoCheckUpdates;
		const form = requireWritableForm();
		const cur = ++autoUpdateEpoch; const prev = autoCheckUpdates;
		pendingAutoUpdateWrites++; autoCheckUpdates = next; notify();
		try {
			if (!(await form.set(AUTO_CHECK_UPDATES_FIELD, next))) throw new Error("archive-manager: host rejected autoCheckUpdates update");
			return autoCheckUpdates;
		} catch (err) {
			if (!destroyed && cur === autoUpdateEpoch) {
				const latest = activeForm?.getSnapshot();
				autoCheckUpdates = latest?.status === "ready" && latest.value ? normalizeAutoCheckUpdates(latest.value.autoCheckUpdates) : prev;
				notify();
			}
			throw err;
		} finally {
			pendingAutoUpdateWrites = Math.max(0, pendingAutoUpdateWrites - 1);
			if (!destroyed && pendingAutoUpdateWrites === 0 && activeForm) adoptSnapshot(activeForm.getSnapshot());
		}
	};

	const checkUpdates = async (): Promise<PluginUpdateInfo | null> => {
		if (destroyed || !options.callUpdateApi) return updateInfo;
		const res = await options.callUpdateApi({ method: "POST", body: JSON.stringify({ action: "check", force: true }) });
		if (!destroyed && res?.status) { updateInfo = res.status; notify(); }
		return updateInfo;
	};

	const installUpdate = async (): Promise<PluginUpdateInstallResult | null> => {
		if (destroyed || !options.callUpdateApi) return null;
		const res = await options.callUpdateApi({ method: "POST", body: JSON.stringify({ action: "install", profile: "desktop" }) });
		return res?.install ?? null;
	};

	const safeGetConfigForms = (): ConfigForms | undefined => {
		if (options.configForms) return options.configForms;
		try { return ctx.get?.("configForms"); } catch { return undefined; }
	};
	const initialForms = safeGetConfigForms();
	if (initialForms) attachConfigForms(initialForms);

	type HostOptionalInjector = {
		inject?(deps: string[], fn: (scoped: { layout?: typeof layoutService; configForms?: ConfigForms }) => (() => void) | void): unknown;
		on?(event: string, listener: (...args: unknown[]) => void): () => void;
	};
	const hostCtx = ctx as unknown as HostOptionalInjector;
	if (typeof hostCtx.inject === "function") {
		const lh = hostCtx.inject(["layout"], (scoped) => { if (!destroyed && scoped.layout) layoutService = scoped.layout; });
		if (lh && typeof (lh as { dispose?: () => void }).dispose === "function") layoutInjectDisposer = () => { try { (lh as { dispose: () => void }).dispose(); } catch {} };
		const fh = hostCtx.inject(["configForms"], (scoped) => (!destroyed && scoped.configForms ? attachConfigForms(scoped.configForms) : undefined));
		if (fh && typeof (fh as { dispose?: () => void }).dispose === "function") configFormsInjectDisposer = () => { try { (fh as { dispose: () => void }).dispose(); } catch {} };
	} else if (typeof hostCtx.on === "function") {
		configFormsServiceDisposer = hostCtx.on("internal/service", (name: unknown) => {
			if (destroyed || name !== "configForms") return;
			const latest = safeGetConfigForms();
			if (latest) attachConfigForms(latest); else releaseCurrentForm();
		});
	}

	if (options.callUpdateApi) {
		options.callUpdateApi().then((res) => {
			if (destroyed || !res) return;
			if (res.status) { updateInfo = res.status; notify(); }
		}).catch(() => {});
	}

	ctx.slots.inject("main", () => { if (destroyed) return; mainSupported = true; mountMain(); return () => { mainSupported = false; safeCall(offPanel); offPanel = null; }; });
	ctx.slots.inject("sidebar.panellist", () => { if (destroyed) return; sidebarSupported = true; mountRow(); return () => { sidebarSupported = false; safeCall(offRow); offRow = null; }; });
	ctx.slots.inject("plugins.bundle.config", () => destroyed ? undefined : ctx.slots.register(
		{ name: "plugins.bundle.config", key: BUNDLE_KEY, locale: ns },
		(ownerProps?: { view?: string }) => ownerProps?.view === "summary" ? null : h(ArchiveBundleConfigCardWrapper, {
			t: ctx.locale.bind(ns),
			getLocation: () => entryLocation, setLocation,
			getSidebarFavoriteStarMode: () => sidebarFavoriteStarMode, setSidebarFavoriteStarMode,
			getArchiveToolsEnabled: () => archiveToolsEnabled, setArchiveToolsEnabled,
			getAutoCheckUpdates: () => autoCheckUpdates, setAutoCheckUpdates,
			getUpdateInfo: () => updateInfo,
			checkUpdates: options.callUpdateApi ? checkUpdates : undefined,
			installUpdate: options.callUpdateApi ? installUpdate : undefined,
			isWritable: isFormWritable,
			subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
		}),
	));

	return {
		getLocation: () => entryLocation,
		setLocation,
		isSettingsSectionEnabled,
		isEnabled: isSidebarEnabled,
		isSupported: () => sidebarSupported,
		setEnabled: async (next) => { await setLocation(next ? "both" : "settings"); return isSidebarEnabled(); },
		isSidebarFavoriteStarEnabled: () => sidebarFavoriteStarMode !== "none",
		setSidebarFavoriteStar: async (next) => (await setSidebarFavoriteStarMode(next ? "all" : "none")) !== "none",
		getSidebarFavoriteStarMode: () => sidebarFavoriteStarMode,
		setSidebarFavoriteStarMode,
		getArchiveToolsEnabled: () => archiveToolsEnabled,
		setArchiveToolsEnabled,
		getAutoCheckUpdates: () => autoCheckUpdates,
		setAutoCheckUpdates,
		destroy: () => {
			if (destroyed) return;
			destroyed = true;
			epoch++; favoriteStarEpoch++; archiveToolsEpoch++; autoUpdateEpoch++;
			safeCall(unsubscribeForm); unsubscribeForm = null;
			safeCall(configFormsInjectDisposer); configFormsInjectDisposer = null;
			safeCall(configFormsServiceDisposer); configFormsServiceDisposer = null;
			safeCall(layoutInjectDisposer); layoutInjectDisposer = null;
			attachedForms = undefined; activeForm = undefined; layoutService = undefined;
			listeners.clear();
			safeCall(offRow); offRow = null;
			safeCall(offPanel); offPanel = null;
		},
	};
}
