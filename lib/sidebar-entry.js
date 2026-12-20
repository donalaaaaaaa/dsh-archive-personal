// DSH Personal Archive build derived from MichengAI Archive Manager. See NOTICE.
import * as React from "react";
import { Button, IconArchiveOutlineMedium, SegmentedControl } from "@deepseek-ai/dsh-client-ui-primitives";
const h = React.createElement;
const BUNDLE_KEY = "@local/dsh-archive-personal";
const SIDEBAR_PANEL_ID = "archived-sessions";
const SIDEBAR_PANEL_ORDER = 4;
const SIDEBAR_ENTRY_STYLE_ID = "dsham-sidebar-entry-style";
const sidebarEntryCss = [
  ".dsham_mainPanel{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:28px clamp(24px,4vw,48px) 48px}",
  ".dsham_mainPanel>*{width:100%;max-width:960px}",
  ".dsham_bundle_row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}",
  ".dsham_bundle_label_box{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;text-align:left}",
  ".dsham_bundle_title{font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}",
  ".dsham_bundle_desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}",
  ".dsham_bundle_error{font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary,#ef4444);margin-top:2px}",
  ".dsham_bundle_status{font-size:12px;line-height:17px;color:var(--dsw-alias-state-business-primary,#4176e6);margin-top:3px}",
  ".dsham_bundle_actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;flex:none}",
  ".dsham_bundle_link{font-size:12px;color:var(--dsw-alias-link,#4176e6);text-decoration:none}",
  ".dsham_bundle_link:hover{text-decoration:underline}"
].join("");
function ensureSidebarEntryStyle() {
  if (typeof document === "undefined" || typeof document.getElementById !== "function" || document.getElementById(SIDEBAR_ENTRY_STYLE_ID) !== null) return;
  const style = document.createElement("style");
  style.id = SIDEBAR_ENTRY_STYLE_ID;
  style.textContent = sidebarEntryCss;
  (document.head ?? document.documentElement)?.appendChild?.(style);
}
function ArchiveSidebarIcon(props) {
  return h(IconArchiveOutlineMedium, { size: typeof props?.size === "number" ? props.size : 16 });
}
function ArchiveBundleConfigCard(props) {
  ensureSidebarEntryStyle();
  const {
    t,
    location,
    onLocationChange,
    errorMessage,
    enabled = false,
    onToggle,
    disabled,
    sidebarFavoriteStarEnabled = true,
    onToggleSidebarFavoriteStar,
    sidebarFavoriteStarDisabled,
    sidebarFavoriteStarMode,
    onSidebarFavoriteStarModeChange,
    autoCheckUpdates = true,
    onAutoCheckUpdatesChange,
    updateInfo,
    updateBusy = false,
    updateNotice,
    updateError,
    onCheckUpdates,
    onInstallUpdate
  } = props;
  const row = (title, desc, control, err, extra) => h(
    "div",
    { className: "dsham_bundle_row" },
    extra != null ? h("div", { className: "dsham_bundle_label_box" }, h("span", { className: "dsham_bundle_title" }, title), h("span", { className: "dsham_bundle_desc" }, desc), err ? h("span", { className: "dsham_bundle_error", role: "alert" }, err) : null, extra) : h("div", { className: "dsham_bundle_label_box" }, h("span", { className: "dsham_bundle_title" }, title), h("span", { className: "dsham_bundle_desc" }, desc), err ? h("span", { className: "dsham_bundle_error", role: "alert" }, err) : null),
    control
  );
  const statusLine = updateNotice ? h("span", { className: "dsham_bundle_status", role: "status" }, updateNotice) : updateInfo?.error ? h("span", { className: "dsham_bundle_error", role: "alert" }, t("update.failed", { detail: updateInfo.error })) : updateInfo?.hasUpdate && updateInfo.latestVersion ? h(
    "span",
    { className: "dsham_bundle_status", role: "status" },
    t("update.available", { latest: updateInfo.latestVersion, current: updateInfo.currentVersion }),
    updateInfo.releaseUrl ? h(React.Fragment, null, " \xB7 ", h("a", { className: "dsham_bundle_link", href: updateInfo.releaseUrl, target: "_blank", rel: "noopener noreferrer" }, t("update.viewRelease"))) : null
  ) : updateInfo?.latestVersion ? h("span", { className: "dsham_bundle_desc" }, t("update.upToDate", { version: updateInfo.currentVersion })) : null;
  return h(
    React.Fragment,
    null,
    row(t("entry.location.title"), t("entry.location.desc"), h(SegmentedControl, {
      id: "dsham-bundle-entry-location",
      value: location ?? (enabled ? "both" : "settings"),
      label: t("entry.location.title"),
      disabled,
      onChange: (next) => {
        if (next === "both" || next === "sidebar" || next === "settings") {
          if (onLocationChange) onLocationChange(next);
          else onToggle?.(next !== "settings");
        }
      },
      options: [{ value: "both", label: t("entry.location.both") }, { value: "sidebar", label: t("entry.location.sidebar") }, { value: "settings", label: t("entry.location.settings") }]
    }), errorMessage),
    onSidebarFavoriteStarModeChange || onToggleSidebarFavoriteStar ? row(t("sidebar.favoriteStar.title"), t("sidebar.favoriteStar.desc"), h(SegmentedControl, {
      id: "dsham-bundle-favorite-star-mode",
      value: sidebarFavoriteStarMode ?? (sidebarFavoriteStarEnabled === false ? "none" : "all"),
      label: t("sidebar.favoriteStar.title"),
      disabled: sidebarFavoriteStarDisabled ?? disabled,
      onChange: (next) => {
        if (next === "all" || next === "favorites" || next === "none") {
          if (onSidebarFavoriteStarModeChange) onSidebarFavoriteStarModeChange(next);
          else onToggleSidebarFavoriteStar?.(next !== "none");
        }
      },
      options: [{ value: "all", label: t("sidebar.favoriteStar.all") }, { value: "favorites", label: t("sidebar.favoriteStar.favorites") }, { value: "none", label: t("sidebar.favoriteStar.none") }]
    })) : null,
    onAutoCheckUpdatesChange || onCheckUpdates ? row(t("update.title"), t("update.desc"), h(
      "div",
      { className: "dsham_bundle_actions" },
      onAutoCheckUpdatesChange ? h(SegmentedControl, {
        id: "dsham-bundle-auto-update",
        value: autoCheckUpdates ? "on" : "off",
        label: t("update.title"),
        disabled: updateBusy,
        onChange: (next) => onAutoCheckUpdatesChange(next === "on"),
        options: [{ value: "on", label: t("update.auto.on") }, { value: "off", label: t("update.auto.off") }]
      }) : null,
      onCheckUpdates ? h(Button, { variant: "outline", size: "sm", disabled: updateBusy, onClick: onCheckUpdates }, t(updateBusy ? "update.checking" : "update.check")) : null,
      updateInfo?.hasUpdate && onInstallUpdate ? h(Button, { variant: "primary", size: "sm", disabled: updateBusy, onClick: onInstallUpdate }, t(updateBusy ? "update.installing" : "update.install")) : null
    ), updateError, statusLine) : null
  );
}
function ArchiveBundleConfigCardWrapper(props) {
  const readStar = () => props.getSidebarFavoriteStarMode?.() ?? (props.getSidebarFavoriteStarEnabled?.() === false ? "none" : "all");
  const [location, setLocation] = React.useState(props.getLocation);
  const [starMode, setStarMode] = React.useState(readStar);
  const [autoUpdates, setAutoUpdates] = React.useState(() => props.getAutoCheckUpdates?.() ?? true);
  const [updateInfo, setUpdateInfo] = React.useState(() => props.getUpdateInfo?.() ?? null);
  const [updateBusy, setUpdateBusy] = React.useState(false);
  const [updateNotice, setUpdateNotice] = React.useState(null);
  const [updateError, setUpdateError] = React.useState(null);
  const [saveError, setSaveError] = React.useState(null);
  const [savingLocation, setSavingLocation] = React.useState(false);
  const [savingStar, setSavingStar] = React.useState(false);
  React.useEffect(() => {
    const sync = () => {
      setLocation(props.getLocation());
      setSaveError(null);
      setStarMode(readStar());
      if (props.getAutoCheckUpdates) setAutoUpdates(props.getAutoCheckUpdates());
      if (props.getUpdateInfo) setUpdateInfo(props.getUpdateInfo());
    };
    sync();
    return props.subscribe(sync);
  }, [props]);
  return h(ArchiveBundleConfigCard, {
    t: props.t,
    location,
    errorMessage: saveError,
    disabled: savingLocation,
    onLocationChange: (next) => {
      setSavingLocation(true);
      setSaveError(null);
      setLocation(next);
      props.setLocation(next).catch((err) => {
        console.error("archive-manager: setLocation failed:", err);
        setLocation(props.getLocation());
        setSaveError(props.t("entry.location.saveFailed") || "\u4FDD\u5B58\u5165\u53E3\u8BBE\u7F6E\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u6216\u91CD\u542F\u5BBF\u4E3B\u8FDB\u7A0B");
      }).finally(() => setSavingLocation(false));
    },
    sidebarFavoriteStarMode: starMode,
    sidebarFavoriteStarEnabled: starMode !== "none",
    sidebarFavoriteStarDisabled: savingStar,
    onSidebarFavoriteStarModeChange: props.setSidebarFavoriteStarMode || props.setSidebarFavoriteStar ? (next) => {
      setSavingStar(true);
      setStarMode(next);
      (props.setSidebarFavoriteStarMode ? props.setSidebarFavoriteStarMode(next) : props.setSidebarFavoriteStar(next !== "none")).catch(() => setStarMode(readStar())).finally(() => setSavingStar(false));
    } : void 0,
    autoCheckUpdates: autoUpdates,
    onAutoCheckUpdatesChange: props.setAutoCheckUpdates ? (next) => {
      setUpdateBusy(true);
      setUpdateError(null);
      setAutoUpdates(next);
      props.setAutoCheckUpdates(next).catch((err) => {
        setAutoUpdates(props.getAutoCheckUpdates?.() ?? true);
        setUpdateError(err instanceof Error ? err.message : String(err));
      }).finally(() => setUpdateBusy(false));
    } : void 0,
    updateInfo,
    updateBusy,
    updateNotice,
    updateError,
    onCheckUpdates: props.checkUpdates ? () => {
      setUpdateBusy(true);
      setUpdateError(null);
      setUpdateNotice(null);
      props.checkUpdates().then((info) => {
        if (info) setUpdateInfo(info);
      }).catch((err) => setUpdateError(err instanceof Error ? err.message : String(err))).finally(() => setUpdateBusy(false));
    } : void 0,
    onInstallUpdate: props.installUpdate ? () => {
      setUpdateBusy(true);
      setUpdateError(null);
      setUpdateNotice(null);
      props.installUpdate().then((res) => {
        if (res?.message) setUpdateNotice(res.message);
      }).catch((err) => setUpdateError(err instanceof Error ? err.message : String(err))).finally(() => setUpdateBusy(false));
    } : void 0
  });
}
function setupSidebarEntry(ctx, options) {
  ensureSidebarEntryStyle();
  if (!ctx.locale) {
    return {
      getLocation: () => "settings",
      setLocation: async () => "settings",
      isSettingsSectionEnabled: () => true,
      isEnabled: () => false,
      isSupported: () => false,
      setEnabled: async () => false,
      isSidebarFavoriteStarEnabled: () => true,
      setSidebarFavoriteStar: async () => false,
      getSidebarFavoriteStarMode: () => "all",
      setSidebarFavoriteStarMode: async () => "all",
      destroy: () => {
      }
    };
  }
  const { callApi, renderPanel, ns } = options;
  let entryLocation = "settings";
  let starMode = "all";
  let autoCheckUpdates = true;
  let updateInfo = null;
  let sidebarSupported = false;
  let mainSupported = false;
  let destroyed = false;
  let offPanel = null;
  let offRow = null;
  let epoch = 0;
  let starEpoch = 0;
  let layoutService;
  const listeners = /* @__PURE__ */ new Set();
  const isSidebarEnabled = () => entryLocation === "both" || entryLocation === "sidebar";
  const isSettingsSectionEnabled = () => entryLocation === "both" || entryLocation === "settings";
  const notify = () => {
    if (!destroyed) for (const fn of listeners) try {
      fn();
    } catch {
    }
  };
  const safeCall = (fn) => {
    if (fn) try {
      fn();
    } catch {
    }
  };
  const emitStar = (mode) => {
    try {
      if (options.onSidebarFavoriteStarModeChange) options.onSidebarFavoriteStarModeChange(mode);
      else options.onSidebarFavoriteStarChange?.(mode !== "none");
    } catch {
    }
  };
  const mountMain = () => {
    if (destroyed || !mainSupported || !isSidebarEnabled() || offPanel) return;
    const res = ctx.slots.register(
      { name: "main", key: SIDEBAR_PANEL_ID, locale: ns, inject: () => Object.assign({ t: ctx.locale?.bind ? ctx.locale.bind(ns) : void 0 }, options.injectProps?.() ?? {}) },
      (ownerProps) => h("div", { className: "dsham_mainPanel" }, renderPanel(ownerProps))
    );
    offPanel = typeof res === "function" ? res : () => {
    };
  };
  const mountRow = () => {
    if (destroyed || !sidebarSupported || !isSidebarEnabled() || offRow) return;
    const res = ctx.slots.register(
      { name: "sidebar.panellist", id: SIDEBAR_PANEL_ID, order: SIDEBAR_PANEL_ORDER, label: () => ctx.locale.bind(ns)("archives.title"), locale: ns },
      (ownerProps) => ArchiveSidebarIcon(ownerProps && typeof ownerProps === "object" && "size" in ownerProps ? ownerProps : void 0)
    );
    offRow = typeof res === "function" ? res : () => {
    };
  };
  const sync = () => {
    if (destroyed) return;
    if (isSidebarEnabled()) {
      mountMain();
      mountRow();
      return;
    }
    try {
      if (layoutService?.panelInfo?.getSnapshot().activePanelId === SIDEBAR_PANEL_ID) layoutService.selectPanel(null);
    } catch {
    }
    safeCall(offRow);
    offRow = null;
    safeCall(offPanel);
    offPanel = null;
  };
  const setLocation = async (next) => {
    if (destroyed) return entryLocation;
    const cur = ++epoch;
    const prev = entryLocation;
    entryLocation = next;
    sync();
    notify();
    try {
      options.onLocationChange?.(next);
    } catch {
    }
    try {
      await callApi("/sidebar-entry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ location: next }) });
      return next;
    } catch (err) {
      if (cur === epoch) {
        entryLocation = prev;
        sync();
        notify();
        try {
          options.onLocationChange?.(prev);
        } catch {
        }
      }
      throw err;
    }
  };
  const setSidebarFavoriteStarMode = async (next) => {
    if (destroyed) return starMode;
    const cur = ++starEpoch;
    const prev = starMode;
    starMode = next;
    notify();
    emitStar(next);
    try {
      await callApi("/sidebar-favorite-star", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: next, enabled: next !== "none" }) });
      return next;
    } catch (err) {
      if (cur === starEpoch) {
        starMode = prev;
        notify();
        emitStar(prev);
      }
      throw err;
    }
  };
  const locEpoch = epoch;
  callApi("/sidebar-entry").then((res) => {
    if (destroyed || epoch !== locEpoch || !res) return;
    if (res.location === "both" || res.location === "sidebar" || res.location === "settings") entryLocation = res.location;
    else if (typeof res.enabled === "boolean") entryLocation = res.enabled ? "both" : "settings";
    sync();
    notify();
    try {
      options.onLocationChange?.(entryLocation);
    } catch {
    }
  }).catch(() => {
  });
  const setAutoCheckUpdates = async (next) => {
    if (destroyed) return autoCheckUpdates;
    const prev = autoCheckUpdates;
    autoCheckUpdates = next;
    notify();
    try {
      await callApi("/plugin-update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "settings", autoCheckUpdates: next }) });
      return next;
    } catch (err) {
      autoCheckUpdates = prev;
      notify();
      throw err;
    }
  };
  const checkUpdates = async () => {
    if (destroyed) return updateInfo;
    const res = await callApi("/plugin-update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "check", force: true }) });
    if (!destroyed && res?.status) {
      updateInfo = res.status;
      notify();
    }
    return updateInfo;
  };
  const installUpdate = async () => {
    if (destroyed) return null;
    const res = await callApi("/plugin-update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "install", profile: "desktop" }) });
    return res?.install ?? null;
  };
  const initStarEpoch = starEpoch;
  callApi("/sidebar-favorite-star").then((res) => {
    if (destroyed || starEpoch !== initStarEpoch || !res) return;
    if (res.mode === "all" || res.mode === "favorites" || res.mode === "none") starMode = res.mode;
    else if (typeof res.enabled === "boolean") starMode = res.enabled ? "all" : "none";
    notify();
    emitStar(starMode);
  }).catch(() => {
  });
  callApi("/plugin-update").then((res) => {
    if (destroyed || !res) return;
    if (typeof res.autoCheckUpdates === "boolean") autoCheckUpdates = res.autoCheckUpdates;
    if (res.status) updateInfo = res.status;
    notify();
  }).catch(() => {
  });
  ctx.inject?.(["layout"], (scoped) => {
    if (!destroyed && scoped.layout) layoutService = scoped.layout;
  });
  ctx.slots.inject("main", () => {
    if (destroyed) return;
    mainSupported = true;
    mountMain();
    return () => {
      mainSupported = false;
      safeCall(offPanel);
      offPanel = null;
    };
  });
  ctx.slots.inject("sidebar.panellist", () => {
    if (destroyed) return;
    sidebarSupported = true;
    mountRow();
    return () => {
      sidebarSupported = false;
      safeCall(offRow);
      offRow = null;
    };
  });
  ctx.slots.inject("plugins.bundle.config", () => destroyed ? void 0 : ctx.slots.register(
    { name: "plugins.bundle.config", key: BUNDLE_KEY, locale: ns },
    (ownerProps) => ownerProps?.view === "summary" ? null : h(ArchiveBundleConfigCardWrapper, {
      t: ctx.locale.bind(ns),
      getLocation: () => entryLocation,
      setLocation,
      getSidebarFavoriteStarMode: () => starMode,
      setSidebarFavoriteStarMode,
      getAutoCheckUpdates: () => autoCheckUpdates,
      setAutoCheckUpdates,
      getUpdateInfo: () => updateInfo,
      checkUpdates,
      installUpdate,
      subscribe: (fn) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      }
    })
  ));
  return {
    getLocation: () => entryLocation,
    setLocation,
    isSettingsSectionEnabled,
    isEnabled: isSidebarEnabled,
    isSupported: () => sidebarSupported,
    setEnabled: async (next) => {
      await setLocation(next ? "both" : "settings");
      return isSidebarEnabled();
    },
    isSidebarFavoriteStarEnabled: () => starMode !== "none",
    setSidebarFavoriteStar: async (next) => await setSidebarFavoriteStarMode(next ? "all" : "none") !== "none",
    getSidebarFavoriteStarMode: () => starMode,
    setSidebarFavoriteStarMode,
    destroy: () => {
      if (!destroyed) {
        destroyed = true;
        epoch++;
        starEpoch++;
        layoutService = void 0;
        listeners.clear();
        safeCall(offRow);
        offRow = null;
        safeCall(offPanel);
        offPanel = null;
      }
    }
  };
}
export {
  ArchiveBundleConfigCard,
  ArchiveBundleConfigCardWrapper,
  ArchiveSidebarIcon,
  BUNDLE_KEY,
  SIDEBAR_ENTRY_STYLE_ID,
  SIDEBAR_PANEL_ID,
  SIDEBAR_PANEL_ORDER,
  ensureSidebarEntryStyle,
  setupSidebarEntry,
  sidebarEntryCss
};
