// DSH Personal Archive — Zero-Framework Ultra-Fast Frontend
const I18N = {
  zh: {
    "nav.views": "视图",
    "nav.workspaces": "工作区",
    "tabs.archived": "已归档",
    "tabs.unarchived": "未归档",
    "tabs.favorites": "收藏夹",
    "tabs.maintenance": "整理与维护",
    "filters.allProjects": "所有项目",
    "filters.allShort": "全部",
    "filters.content": "全文",
    "filters.title": "仅标题",
    "filters.allTime": "全部时间",
    "filters.today": "今天",
    "filters.last7": "近 7 天",
    "filters.last30": "近 30 天",
    "filters.last90": "近 90 天",
    "filters.from": "从",
    "filters.to": "至",
    "filters.clearDate": "清除日期",
    "sort.archived": "最近归档",
    "sort.updated": "更新时间",
    "sort.created": "创建时间",
    "sort.alpha": "字母顺序",
    "sel.clear": "清空",
    "sel.archive": "批量归档",
    "sel.restore": "批量恢复",
    "sel.delete": "永久删除",
    "telemetry.title": "Rust 引擎实时状态",
    "telemetry.rss": "常驻内存",
    "telemetry.search": "最近检索",
    "telemetry.index": "索引缓存",
    "telemetry.total": "总会话数",
    "preview.emptyTitle": "选择一条会话即时只读预览",
    "preview.emptyDesc": "无副作用读取原始对话文本，支持多词高亮跳转、Markdown 排版切换、单轮复制与 PKM 导出。",
    "preview.readOnly": "只读预览",
    "preview.formatted": "排版",
    "preview.raw": "原文高亮",
    "preview.copyMd": "复制 MD",
    "preview.exportMd": "导出 .md",
    "preview.move": "移动",
    "preview.copyId": "复制 ID",
    "hint.search": "聚焦搜索",
    "hint.step": "切换上下篇",
    "hint.range": "区间连选",
    "maint.idleTitle": "闲置会话批量整理",
    "maint.idleDesc": "按最后活动天数筛选长期未使用的未归档会话；自动排除已收藏与活跃会话，归档后支持一键撤回。",
    "maint.customDays": "自定义天数",
    "maint.orphanTitle": "无主孤儿子代理诊断",
    "maint.orphanDesc": "检测母会话已删除但磁盘上仍残留的子代理日志与 spill 工件。",
    "maint.cleanOrphans": "清理全部孤儿",
    "maint.settingsTitle": "DSH 个人归档偏好",
    "maint.settingsDesc": "与 DSH_HOME/archive-manager/settings.json 保持完全兼容并原子写入。",
    "settings.entryLoc": "入口展示位置",
    "settings.entryLocDesc": "选择归档管理入口在 DSH 中的展示位置。",
    "settings.both": "两边显示",
    "settings.sidebar": "仅侧边栏",
    "settings.settingsOnly": "仅设置",
    "settings.starMode": "侧栏收藏星标",
    "settings.starModeDesc": "控制侧栏会话行上收藏星标的显示策略。",
    "settings.starAll": "全部显示",
    "settings.starFav": "仅已收藏",
    "settings.starNone": "完全隐藏",
    "settings.autoUpdate": "插件自动检查更新",
    "settings.autoUpdateDesc": "自动检测 GitHub Releases 新版本并提供一键更新包。",
    "settings.updateOn": "自动检测",
    "settings.updateOff": "仅手动",
    "settings.checkUpdate": "检查更新",
    ungrouped: "未分组",
    searchPlaceholder: "搜索标题或正文，支持多词匹配...",
    selectAll: "全选当前筛选结果",
    selectedN: (n) => `已选 ${n} 条`,
    hiddenN: (n) => `含筛选外 ${n} 条`,
    resultsN: (n) => `共 ${n} 条会话`,
    hitsN: (n) => `${n} 处命中`,
    restore: "恢复",
    archive: "归档",
    undoBatch: (n) => `撤回上次归档 (${n})`,
    msgWindow: (s, t) => `显示 ${s} / 共 ${t} 条消息`,
    loadEarlier: "↑ 加载更早消息",
    loadLater: "↓ 加载后续消息",
    user: "用户",
    assistant: "助手",
    copyTurn: "复制本条",
    copied: "已复制",
    truncated: "本条仅显示匹配附近的 2000 字符。",
    noResults: "没有符合当前筛选条件的会话",
    clearFilters: "清除所有筛选条件",
    deleteConfirmTitle: (n) => `永久删除 ${n} 条会话？`,
    deleteConfirmDesc: "将永久删除所选会话及其子代理和全部日志工件，此操作不可撤销。",
    moveTitle: "移动会话到工作区",
    moveDesc: "仅改写首行 / 首帧 cwd，零整文件重压，失败自动原子回滚。",
    idleBtn: (n) => `批量归档闲置会话 (${n})`,
    noIdle: "当前阈值下没有可归档的闲置会话。",
    noOrphans: "磁盘整洁，未发现无主孤儿子代理。",
    orphanSummary: (n, sz) => `${n} 个孤儿 · 占用 ${sz}`,
  },
  en: {
    "nav.views": "Views",
    "nav.workspaces": "Workspaces",
    "tabs.archived": "Archived",
    "tabs.unarchived": "Unarchived",
    "tabs.favorites": "Favorites",
    "tabs.maintenance": "Maintenance",
    "filters.allProjects": "All projects",
    "filters.allShort": "All",
    "filters.content": "Full text",
    "filters.title": "Titles",
    "filters.allTime": "All time",
    "filters.today": "Today",
    "filters.last7": "Past 7 days",
    "filters.last30": "Past 30 days",
    "filters.last90": "Past 90 days",
    "filters.from": "From",
    "filters.to": "To",
    "filters.clearDate": "Clear dates",
    "sort.archived": "Recently archived",
    "sort.updated": "Last updated",
    "sort.created": "Created",
    "sort.alpha": "Alphabetical",
    "sel.clear": "Clear",
    "sel.archive": "Archive",
    "sel.restore": "Restore",
    "sel.delete": "Delete",
    "telemetry.title": "Rust Engine Telemetry",
    "telemetry.rss": "Resident RAM",
    "telemetry.search": "Last Search",
    "telemetry.index": "Index Heap",
    "telemetry.total": "Sessions",
    "preview.emptyTitle": "Select a session for instant read-only preview",
    "preview.emptyDesc": "Zero-side-effect conversation reader with multi-term highlight stepping, Markdown rendering, turn copy & PKM export.",
    "preview.readOnly": "Read-only",
    "preview.formatted": "Formatted",
    "preview.raw": "Source + Hits",
    "preview.copyMd": "Copy MD",
    "preview.exportMd": "Export .md",
    "preview.move": "Move",
    "preview.copyId": "Copy ID",
    "hint.search": "Search",
    "hint.step": "Prev / Next",
    "hint.range": "Range select",
    "maint.idleTitle": "Idle Session Organizer",
    "maint.idleDesc": "Find unarchived sessions idle past a threshold. Automatically excludes favorites and active sessions, with one-click undo.",
    "maint.customDays": "Custom days",
    "maint.orphanTitle": "Orphan Subagent Diagnostics",
    "maint.orphanDesc": "Detect subagent logs and spill files whose parent session was deleted externally.",
    "maint.cleanOrphans": "Clean All Orphans",
    "maint.settingsTitle": "DSH Personal Archive Preferences",
    "maint.settingsDesc": "Fully compatible with DSH_HOME/archive-manager/settings.json with atomic writes.",
    "settings.entryLoc": "Entry Placement",
    "settings.entryLocDesc": "Where to display Personal Archive inside DSH.",
    "settings.both": "Both",
    "settings.sidebar": "Sidebar only",
    "settings.settingsOnly": "Settings only",
    "settings.starMode": "Sidebar Favorite Star",
    "settings.starModeDesc": "Display mode for favorite stars on sidebar session rows.",
    "settings.starAll": "Show all",
    "settings.starFav": "Favorites only",
    "settings.starNone": "Hide all",
    "settings.autoUpdate": "Plugin auto-update check",
    "settings.autoUpdateDesc": "Check GitHub Releases for newer DSH plugin & Rust binary releases.",
    "settings.updateOn": "Auto check",
    "settings.updateOff": "Manual only",
    "settings.checkUpdate": "Check now",
    ungrouped: "Ungrouped",
    searchPlaceholder: "Search titles or messages (press / to focus)...",
    selectAll: "Select all filtered",
    selectedN: (n) => `${n} selected`,
    hiddenN: (n) => `${n} outside filter`,
    resultsN: (n) => `${n} sessions`,
    hitsN: (n) => `${n} hits`,
    restore: "Restore",
    archive: "Archive",
    undoBatch: (n) => `Undo last archive (${n})`,
    msgWindow: (s, t) => `Showing ${s} of ${t} messages`,
    loadEarlier: "↑ Load earlier",
    loadLater: "↓ Load later",
    user: "User",
    assistant: "Assistant",
    copyTurn: "Copy turn",
    copied: "Copied",
    truncated: "Showing 2,000-character window around match.",
    noResults: "No sessions match the current filters",
    clearFilters: "Clear all filters",
    deleteConfirmTitle: (n) => `Permanently delete ${n} session(s)?`,
    deleteConfirmDesc: "Deletes transcripts, subagent descendants and spill artifacts permanently. This cannot be undone.",
    moveTitle: "Move session to workspace",
    moveDesc: "Rewrites only line 0 / zstd frame 0 cwd with atomic backup and rollback.",
    idleBtn: (n) => `Archive idle sessions (${n})`,
    noIdle: "No unarchived sessions exceed this idle threshold.",
    noOrphans: "Disk is clean. No orphan subagents found.",
    orphanSummary: (n, sz) => `${n} orphans · ${sz}`,
  },
};

const UNGROUPED_KEY = "__ungrouped__";
const STAR_SVG_PATH = "M8 1.75l1.934 3.918 4.324.628-3.129 3.05.738 4.306L8 11.618l-3.867 2.034.738-4.306-3.129-3.05 4.324-.628L8 1.75z";

const state = {
  lang: localStorage.getItem("dsh_lang") || "zh",
  theme: localStorage.getItem("dsh_theme") || "dark",
  view: "archived", // archived | unarchived | favorites | maintenance
  workspaceFilter: "all",
  query: "",
  scope: "content", // content | title
  dateFrom: "",
  dateTo: "",
  datePreset: "all",
  sortBy: "updated",
  collapsedGroups: new Set(),
  selectedIds: new Set(),
  lastAnchorId: null,

  workspaces: [],
  sessions: [],
  favorites: new Set(),
  settings: { entryLocation: "settings", sidebarFavoriteStar: "all" },
  orphans: { count: 0, items: [], totalSizeBytes: 0 },
  undoableArchiveCount: 0,
  metrics: null,

  // Search
  contentHits: new Map(), // sessionId -> SearchHit
  searchElapsedUs: null,
  searchTimer: null,
  searchAbort: null,

  // Preview
  previewSessionId: null,
  previewData: null,
  previewMode: "formatted", // formatted | raw
  previewExpanded: false,
  activeMatchIdx: 0,

  // Maintenance
  idleDays: 30,
  idleSelected: new Set(),
  idleCandidates: [],
};

const $ = (id) => document.getElementById(id);
const t = (key, ...args) => {
  const val = I18N[state.lang][key] ?? I18N.zh[key] ?? key;
  return typeof val === "function" ? val(...args) : val;
};

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "content-type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function toast(msg, tone = "info") {
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.textContent = msg;
  $("toast-container").appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function formatBytes(b) {
  if (!b || b <= 0) return "0 B";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUs(us) {
  if (us == null) return "--";
  if (us < 1000) return `${us} µs`;
  return `${(us / 1000).toFixed(2)} ms`;
}

function formatTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tokenizeQuery(q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return { needle: "", tokens: [] };
  const parts = [...new Set(needle.split(/\s+/).filter(Boolean))];
  const tokens = parts.length >= 2 && parts.length <= 6 ? parts.sort((a, b) => b.length - a.length) : [];
  return { needle, tokens };
}

function matchesTitle(title, q) {
  const { needle, tokens } = tokenizeQuery(q);
  if (!needle) return true;
  const lower = title.toLowerCase();
  if (lower.includes(needle)) return true;
  return tokens.length > 0 && tokens.every((tk) => lower.includes(tk));
}

function highlightHtml(text, q) {
  const { needle, tokens } = tokenizeQuery(q);
  if (!needle || !text) return escapeHtml(text);
  const terms = [needle, ...tokens].filter(Boolean);
  const lower = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    let idx = lower.indexOf(term);
    while (idx >= 0 && ranges.length < 200) {
      ranges.push([idx, idx + term.length]);
      idx = lower.indexOf(term, idx + term.length);
    }
    if (term === needle && ranges.length > 0) break;
  }
  if (!ranges.length) return escapeHtml(text);
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const r of ranges) {
    const prev = merged[merged.length - 1];
    if (!prev || r[0] >= prev[1]) merged.push([...r]);
    else if (r[1] > prev[1]) prev[1] = r[1];
  }
  let out = "";
  let cur = 0;
  for (const [s, e] of merged) {
    if (s > cur) out += escapeHtml(text.slice(cur, s));
    out += `<mark>${escapeHtml(text.slice(s, e))}</mark>`;
    cur = e;
  }
  if (cur < text.length) out += escapeHtml(text.slice(cur));
  return out;
}

// Lightweight safe Markdown renderer for Assistant messages
function renderMarkdown(md) {
  const lines = String(md || "").split(/\r?\n/);
  let html = "";
  let inCode = false;
  let codeBuf = [];
  let inList = false;
  let inTable = false;
  let tableRows = [];

  const inline = (s) =>
    escapeHtml(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  const flushList = () => { if (inList) { html += "</ul>"; inList = false; } };
  const flushTable = () => {
    if (!inTable) return;
    html += "<table><thead><tr>";
    const head = tableRows[0] || [];
    for (const c of head) html += `<th>${inline(c)}</th>`;
    html += "</tr></thead><tbody>";
    for (let r = 2; r < tableRows.length; r++) {
      html += "<tr>";
      for (const c of tableRows[r]) html += `<td>${inline(c)}</td>`;
      html += "</tr>";
    }
    html += "</tbody></table>";
    inTable = false;
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushList(); flushTable();
      if (!inCode) { inCode = true; codeBuf = []; }
      else {
        const nonEmpty = codeBuf.filter((l) => l.trim().length > 0);
        const minIndent = nonEmpty.length ? Math.min(...nonEmpty.map((l) => l.match(/^\s*/)[0].length)) : 0;
        const dedented = codeBuf.map((l) => l.slice(minIndent)).join("\n");
        html += `<pre><code>${escapeHtml(dedented)}</code></pre>`;
        inCode = false;
      }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }

    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      flushList();
      inTable = true;
      tableRows.push(line.trim().slice(1, -1).split("|").map((s) => s.trim()));
      continue;
    } else {
      flushTable();
    }

    const hm = /^(#{1,3})\s+(.*)$/.exec(line);
    if (hm) {
      flushList();
      const lvl = hm[1].length;
      html += `<h${lvl}>${inline(hm[2])}</h${lvl}>`;
      continue;
    }
    const lm = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (lm) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${inline(lm[1])}</li>`;
      continue;
    }
    flushList();
    if (!line.trim()) continue;
    html += `<p>${inline(line)}</p>`;
  }
  if (inCode) html += `<pre><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`;
  flushList(); flushTable();
  return html;
}

function applyThemeAndLang() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.lang = state.lang === "zh" ? "zh-CN" : "en";
  $("theme-icon-sun").classList.toggle("hidden", state.theme === "light");
  $("theme-icon-moon").classList.toggle("hidden", state.theme === "dark");
  $("btn-lang").textContent = state.lang === "zh" ? "EN" : "中文";
  $("search-input").placeholder = t("searchPlaceholder");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.getAttribute("data-i18n");
    if (I18N[state.lang][k]) el.textContent = t(k);
  });
  updateViewHeaders();
  renderAll();
}

function updateViewHeaders() {
  const titles = {
    archived: state.lang === "zh" ? ["已归档会话", "多词全文检索 · 分页只读预览 · PKM Markdown 导出"] : ["Archived Sessions", "Multi-term full-text search · Read-only preview · PKM export"],
    unarchived: state.lang === "zh" ? ["未归档会话", "勾选批量归档或按闲置天数整理长期对话"] : ["Unarchived Sessions", "Bulk-archive active history or organize by idle days"],
    favorites: state.lang === "zh" ? ["收藏夹", "跨越已归档与未归档的星标精选会话"] : ["Favorites", "Starred sessions across archived and active workspaces"],
    maintenance: state.lang === "zh" ? ["整理与维护中心", "闲置自动归档 · 无主孤儿子代理清理 · DSH 偏好同步"] : ["Maintenance Workbench", "Idle archive organizer · Orphan subagent cleaner · DSH preferences"],
  };
  const [h, sub] = titles[state.view];
  $("view-title").textContent = h;
  $("view-subtitle").textContent = sub;
}

function dateInRange(ms) {
  if (!state.dateFrom && !state.dateTo) return true;
  if (state.dateFrom) {
    const start = new Date(`${state.dateFrom}T00:00:00`).getTime();
    if (ms < start) return false;
  }
  if (state.dateTo) {
    const end = new Date(`${state.dateTo}T00:00:00`).getTime() + 86_400_000;
    if (ms >= end) return false;
  }
  return true;
}

function getBaseSessionsForView() {
  return state.sessions.filter((s) => {
    if (state.view === "archived") return s.archived;
    if (state.view === "unarchived") return !s.archived;
    if (state.view === "favorites") return state.favorites.has(s.id);
    return true;
  });
}

function getFilteredGroups() {
  const wsMap = new Map(state.workspaces.map((w) => [w.id, w]));
  const base = getBaseSessionsForView().filter((s) => {
    if (state.workspaceFilter !== "all") {
      const k = s.workspaceId || UNGROUPED_KEY;
      if (k !== state.workspaceFilter) return false;
    }
    if (!dateInRange(s.updatedAt)) return false;
    if (state.query.trim()) {
      const titleHit = matchesTitle(s.title, state.query);
      const contentHit = state.scope === "content" && state.contentHits.has(s.id);
      if (!titleHit && !contentHit) return false;
    }
    return true;
  });

  const groupMap = new Map();
  for (const s of base) {
    const key = s.workspaceId && wsMap.has(s.workspaceId) ? s.workspaceId : UNGROUPED_KEY;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        title: key === UNGROUPED_KEY ? t("ungrouped") : wsMap.get(key).title,
        path: key === UNGROUPED_KEY ? null : wsMap.get(key).path,
        sessions: [],
      });
    }
    groupMap.get(key).sessions.push(s);
  }

  const cmpStr = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  const sortSession = (a, b) => {
    if (state.sortBy === "archived") return (b.archivedOrder ?? -1) - (a.archivedOrder ?? -1) || b.updatedAt - a.updatedAt;
    if (state.sortBy === "created") return b.createdAt - a.createdAt;
    if (state.sortBy === "alphabetical") return cmpStr(a.title, b.title);
    return b.updatedAt - a.updatedAt;
  };

  const groups = [...groupMap.values()].map((g) => {
    g.sessions.sort(sortSession);
    return g;
  });

  groups.sort((a, b) => {
    if (a.key === UNGROUPED_KEY) return 1;
    if (b.key === UNGROUPED_KEY) return -1;
    const sa = a.sessions[0], sb = b.sessions[0];
    return sortSession(sa, sb);
  });
  return groups;
}

function getVisibleSessionIds() {
  return getFilteredGroups().flatMap((g) => g.sessions.map((s) => s.id));
}

async function triggerContentSearch() {
  const q = state.query.trim();
  if (!q || state.scope !== "content") {
    state.contentHits.clear();
    state.searchElapsedUs = null;
    $("search-timing-pill").classList.add("hidden");
    $("search-box").classList.remove("searching");
    renderSessionList();
    return;
  }
  const candidates = getBaseSessionsForView()
    .filter((s) => dateInRange(s.updatedAt))
    .map((s) => s.id);
  if (!candidates.length) {
    state.contentHits.clear();
    renderSessionList();
    return;
  }
  if (state.searchAbort) state.searchAbort.abort();
  state.searchAbort = new AbortController();
  $("search-box").classList.add("searching");

  try {
    const res = await api("/api/search", {
      method: "POST",
      body: JSON.stringify({ sessionIds: candidates, query: q }),
      signal: state.searchAbort.signal,
    });
    state.contentHits = new Map(res.items.map((it) => [it.sessionId, it]));
    state.searchElapsedUs = res.elapsedUs;
    $("search-timing-pill").textContent = formatUs(res.elapsedUs);
    $("search-timing-pill").classList.remove("hidden");
    refreshMetrics();
    renderSessionList();
  } catch (e) {
    if (e.name !== "AbortError") toast(e.message, "danger");
  } finally {
    $("search-box").classList.remove("searching");
  }
}

function renderSidebar() {
  const archivedCount = state.sessions.filter((s) => s.archived).length;
  const unarchivedCount = state.sessions.length - archivedCount;
  $("count-archived").textContent = archivedCount;
  $("count-unarchived").textContent = unarchivedCount;
  $("count-favorites").textContent = state.favorites.size;

  const maintCount = state.orphans.count;
  $("count-maintenance").textContent = maintCount;
  $("count-maintenance").classList.toggle("hidden", maintCount === 0);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.view);
  });

  const base = getBaseSessionsForView();
  const countByWs = new Map();
  for (const s of base) {
    const k = s.workspaceId || UNGROUPED_KEY;
    countByWs.set(k, (countByWs.get(k) || 0) + 1);
  }

  const tree = $("workspace-tree");
  tree.innerHTML = "";
  const items = [...state.workspaces.map((w) => ({ key: w.id, title: w.title, path: w.path, count: countByWs.get(w.id) || 0 }))];
  if (countByWs.get(UNGROUPED_KEY)) {
    items.push({ key: UNGROUPED_KEY, title: t("ungrouped"), path: null, count: countByWs.get(UNGROUPED_KEY) });
  }

  for (const item of items) {
    const row = document.createElement("div");
    row.className = "ws-row" + (state.workspaceFilter === item.key ? " active" : "");
    row.innerHTML = `
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" style="flex:none;opacity:.78"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.3 1.5h4.9A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7Z"/></svg>
      <span class="ws-name" title="${escapeHtml(item.path || item.title)}">${escapeHtml(item.title)}</span>
      <span class="ws-count">${item.count}</span>
      ${item.path ? `<span class="ws-hover-actions"><button type="button" class="icon-btn-xs ws-copy" title="Copy path">⎘</button><button type="button" class="icon-btn-xs ws-open" title="Open folder">↗</button></span>` : ""}
    `;
    row.addEventListener("click", (e) => {
      if (e.target.closest(".ws-copy")) {
        e.stopPropagation();
        navigator.clipboard?.writeText(item.path);
        toast(`${t("copied")}: ${item.path}`, "success");
        return;
      }
      if (e.target.closest(".ws-open")) {
        e.stopPropagation();
        api("/api/explorer/open", { method: "POST", body: JSON.stringify({ path: item.path }) })
          .then(() => toast(item.path, "success"))
          .catch((err) => toast(err.message, "danger"));
        return;
      }
      state.workspaceFilter = state.workspaceFilter === item.key ? "all" : item.key;
      if (state.view === "maintenance") state.view = "archived";
      renderAll();
    });
    tree.appendChild(row);
  }
}

function renderTelemetry() {
  const m = state.metrics;
  if (!m) return;
  $("version-tag").textContent = `v${m.version}`;
  $("demo-badge").classList.toggle("hidden", !m.demoMode);
  $("tele-rss").textContent = formatBytes(m.rssBytes);
  $("tele-search").textContent = m.lastSearchUs ? formatUs(m.lastSearchUs) : "< 0.1 ms";
  $("tele-index").textContent = `${formatBytes(m.indexBytes)} (${m.indexedSessions})`;
  $("tele-total").textContent = m.totalSessions;
}

function renderActiveChips() {
  const chips = [];
  if (state.workspaceFilter !== "all") {
    const ws = state.workspaces.find((w) => w.id === state.workspaceFilter);
    chips.push({ label: `📁 ${ws ? ws.title : t("ungrouped")}`, clear: () => { state.workspaceFilter = "all"; } });
  }
  if (state.dateFrom || state.dateTo) {
    chips.push({ label: `📅 ${state.dateFrom || "…"} – ${state.dateTo || "…"}`, clear: () => { state.dateFrom = ""; state.dateTo = ""; state.datePreset = "all"; } });
  }
  if (state.scope !== "content") {
    chips.push({ label: `🔎 ${t("filters.title")}`, clear: () => { state.scope = "content"; } });
  }
  const el = $("active-chips");
  el.classList.toggle("hidden", chips.length === 0);
  el.innerHTML = "";
  for (const c of chips) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "filter-chip";
    b.innerHTML = `<span>${escapeHtml(c.label)}</span><span>×</span>`;
    b.addEventListener("click", () => { c.clear(); syncFilterControls(); triggerContentSearch(); renderAll(); });
    el.appendChild(b);
  }
  if (chips.length > 1) {
    const clr = document.createElement("button");
    clr.type = "button";
    clr.className = "filter-chip-clear";
    clr.textContent = t("clearFilters");
    clr.addEventListener("click", clearAllFilters);
    el.appendChild(clr);
  }
}

function renderSessionList() {
  const groups = getFilteredGroups();
  const visibleIds = groups.flatMap((g) => g.sessions.map((s) => s.id));
  const selectedVis = visibleIds.filter((id) => state.selectedIds.has(id)).length;
  const totalSel = state.selectedIds.size;

  // Undo button
  const undoBtn = $("btn-undo-bar");
  undoBtn.classList.toggle("hidden", state.undoableArchiveCount === 0);
  if (state.undoableArchiveCount > 0) undoBtn.textContent = t("undoBatch", state.undoableArchiveCount);

  // Selection toolbar
  const bar = $("selection-bar");
  bar.classList.toggle("selecting", totalSel > 0);
  const allCb = $("select-all-visible");
  allCb.checked = visibleIds.length > 0 && selectedVis === visibleIds.length;
  allCb.indeterminate = selectedVis > 0 && selectedVis < visibleIds.length;
  allCb.disabled = visibleIds.length === 0;
  $("selection-summary").textContent = totalSel > 0 ? t("selectedN", totalSel) : t("selectAll");

  const hiddenSel = totalSel - selectedVis;
  $("selection-hidden-hint").textContent = hiddenSel > 0 ? t("hiddenN", hiddenSel) : "";
  $("selection-hidden-hint").classList.toggle("hidden", hiddenSel <= 0);

  $("selection-actions").classList.toggle("hidden", totalSel === 0);
  $("result-meta").classList.toggle("hidden", totalSel > 0);
  $("result-meta").textContent = t("resultsN", visibleIds.length);

  $("btn-batch-archive").classList.toggle("hidden", state.view === "archived");
  $("btn-batch-restore").classList.toggle("hidden", state.view === "unarchived");
  $("btn-batch-delete").classList.toggle("hidden", totalSel === 0);

  renderActiveChips();

  const container = $("session-list");
  container.innerHTML = "";
  if (!groups.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-orb">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </div>
        <div>${escapeHtml(t("noResults"))}</div>
        ${(state.query || state.workspaceFilter !== "all" || state.dateFrom || state.dateTo) ? `<button type="button" class="btn btn-outline btn-sm" id="btn-empty-clear">${escapeHtml(t("clearFilters"))}</button>` : ""}
      </div>
    `;
    $("btn-empty-clear")?.addEventListener("click", clearAllFilters);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const group of groups) {
    const collapsed = state.collapsedGroups.has(group.key);
    const card = document.createElement("section");
    card.className = "group-card" + (collapsed ? " collapsed" : "");

    const head = document.createElement("div");
    head.className = "group-header";
    head.innerHTML = `
      <button type="button" class="group-toggle">
        <svg class="group-chevron" viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m5 3 4 4-4 4"/></svg>
        <svg class="group-folder-icon" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.3 1.5h4.9A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7Z"/></svg>
        <span class="group-title">${escapeHtml(group.title)}</span>
      </button>
      <div class="group-header-right">
        <span class="group-count-pill">${group.sessions.length}</span>
        ${state.view === "unarchived"
          ? `<button type="button" class="btn btn-ghost btn-xs grp-act" data-act="archive">${escapeHtml(t("archive"))}</button>`
          : `<button type="button" class="btn btn-ghost btn-xs grp-act" data-act="restore">${escapeHtml(t("restore"))}</button>`}
      </div>
    `;
    head.querySelector(".group-toggle").addEventListener("click", () => {
      if (state.collapsedGroups.has(group.key)) state.collapsedGroups.delete(group.key);
      else state.collapsedGroups.add(group.key);
      renderSessionList();
    });
    head.querySelector(".grp-act").addEventListener("click", (e) => {
      const ids = group.sessions.map((s) => s.id);
      if (e.currentTarget.dataset.act === "archive") runBatchOp("archive", ids);
      else runBatchOp("restore", ids);
    });
    card.appendChild(head);

    if (!collapsed) {
      const list = document.createElement("div");
      for (const s of group.sessions) {
        const isSel = state.selectedIds.has(s.id);
        const isFav = state.favorites.has(s.id);
        const isPreview = state.previewSessionId === s.id;
        const hit = state.contentHits.get(s.id);

        const row = document.createElement("div");
        row.className = "session-row" + (isSel ? " selected" : "") + (isPreview ? " active-preview" : "");
        row.dataset.id = s.id;
        row.innerHTML = `
          <input type="checkbox" class="cb row-cb" ${isSel ? "checked" : ""} />
          <div class="row-main">
            <div class="row-title-line">
              <span class="row-title">${highlightHtml(s.title, state.query)}</span>
              ${hit?.hitCount ? `<span class="hit-badge">${escapeHtml(t("hitsN", hit.hitCount))}</span>` : ""}
            </div>
            <div class="row-meta-line">
              <span>${formatTime(s.updatedAt)}</span>
              <span class="format-pill">${escapeHtml(s.format)}</span>
              <span>${formatBytes(s.sizeBytes)}</span>
            </div>
            ${hit?.snippet ? `<div class="row-snippet">${highlightHtml(hit.snippet, state.query)}</div>` : ""}
          </div>
          <div class="row-actions">
            <button type="button" class="icon-btn act-star ${isFav ? "star-on" : ""}" title="Favorite">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="${STAR_SVG_PATH}"/></svg>
            </button>
            <button type="button" class="btn btn-ghost btn-xs act-toggle">${escapeHtml(s.archived ? t("restore") : t("archive"))}</button>
            <button type="button" class="icon-btn act-move" title="${escapeHtml(t("preview.move"))}">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5a1.5 1.5 0 0 1 1.5-1.5h2.7L7.5 5H12.5A1.5 1.5 0 0 1 14 6.5v5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5V5Z"/><path d="M6.5 9h3.5m-1.4-1.5L10 9l-1.4 1.5"/></svg>
            </button>
            <button type="button" class="icon-btn danger act-del" title="${escapeHtml(t("sel.delete"))}">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2.8 4.5h10.4M6 4.5V3.2h4v1.3M4.5 4.5l.6 8.3h5.8l.6-8.3"/></svg>
            </button>
          </div>
        `;

        const cb = row.querySelector(".row-cb");
        cb.addEventListener("click", (e) => {
          e.stopPropagation();
          const checked = cb.checked;
          if (e.shiftKey && state.lastAnchorId && state.lastAnchorId !== s.id) {
            const aIdx = visibleIds.indexOf(state.lastAnchorId);
            const tIdx = visibleIds.indexOf(s.id);
            if (aIdx >= 0 && tIdx >= 0) {
              const [lo, hi] = [Math.min(aIdx, tIdx), Math.max(aIdx, tIdx)];
              for (let i = lo; i <= hi; i++) {
                if (checked) state.selectedIds.add(visibleIds[i]);
                else state.selectedIds.delete(visibleIds[i]);
              }
            }
          } else {
            if (checked) state.selectedIds.add(s.id);
            else state.selectedIds.delete(s.id);
          }
          state.lastAnchorId = s.id;
          renderSessionList();
        });

        row.querySelector(".act-star").addEventListener("click", (e) => {
          e.stopPropagation();
          toggleFavorite(s.id);
        });
        row.querySelector(".act-toggle").addEventListener("click", (e) => {
          e.stopPropagation();
          runBatchOp(s.archived ? "restore" : "archive", [s.id]);
        });
        row.querySelector(".act-move").addEventListener("click", (e) => {
          e.stopPropagation();
          openMoveModal(s);
        });
        row.querySelector(".act-del").addEventListener("click", (e) => {
          e.stopPropagation();
          openDeleteModal([s.id]);
        });
        row.addEventListener("click", () => openPreview(s.id));
        list.appendChild(row);
      }
      card.appendChild(list);
    }
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

async function openPreview(sessionId, paging = {}) {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return;
  const isSame = state.previewSessionId === sessionId && (paging.beforeSeq != null || paging.afterSeq != null);
  state.previewSessionId = sessionId;
  if (!isSame) {
    state.previewMode = state.query.trim() ? "raw" : "formatted";
    state.activeMatchIdx = 0;
  }
  renderSessionList();

  try {
    const incoming = await api("/api/preview", {
      method: "POST",
      body: JSON.stringify({
        sessionId,
        query: state.query.trim(),
        ...(paging.beforeSeq != null ? { beforeSeq: paging.beforeSeq } : {}),
        ...(paging.afterSeq != null ? { afterSeq: paging.afterSeq } : {}),
      }),
    });

    if (isSame && state.previewData) {
      const merged = paging.beforeSeq != null
        ? [...incoming.messages, ...state.previewData.messages]
        : [...state.previewData.messages, ...incoming.messages];
      const seen = new Set();
      state.previewData = {
        ...incoming,
        messages: merged.filter((m) => (seen.has(m.seq) ? false : (seen.add(m.seq), true))),
        hasEarlier: paging.afterSeq != null ? state.previewData.hasEarlier : incoming.hasEarlier,
        hasLater: paging.beforeSeq != null ? state.previewData.hasLater : incoming.hasLater,
      };
    } else {
      state.previewData = incoming;
    }
    renderPreview();
    refreshMetrics();
  } catch (err) {
    toast(err.message, "danger");
  }
}

function renderPreview() {
  const s = state.sessions.find((x) => x.id === state.previewSessionId);
  const data = state.previewData;
  const empty = !s || !data;
  $("preview-empty").classList.toggle("hidden", !empty);
  $("preview-active").classList.toggle("hidden", empty);
  $("preview-pane").classList.toggle("empty", empty);
  if (empty) return;

  $("preview-title").textContent = s.title;
  $("preview-window-count").textContent = t("msgWindow", data.messages.length, data.totalMessages);
  $("preview-latency").textContent = `⚡ ${formatUs(data.elapsedUs)}`;
  $("mode-formatted").classList.toggle("active", state.previewMode === "formatted");
  $("mode-raw").classList.toggle("active", state.previewMode === "raw");
  $("btn-preview-toggle-archive").textContent = s.archived ? t("restore") : t("archive");

  const vis = getVisibleSessionIds();
  const pos = vis.indexOf(s.id);
  $("preview-session-pos").textContent = pos >= 0 ? `${pos + 1} / ${vis.length}` : "1 / 1";
  $("btn-prev-session").disabled = pos <= 0;
  $("btn-next-session").disabled = pos < 0 || pos >= vis.length - 1;

  const box = $("preview-messages");
  box.innerHTML = "";

  if (data.hasEarlier && data.messages.length) {
    const p = document.createElement("div");
    p.className = "pager-bar";
    p.innerHTML = `<button type="button" class="btn btn-outline btn-xs">${escapeHtml(t("loadEarlier"))}</button>`;
    p.querySelector("button").addEventListener("click", () => openPreview(s.id, { beforeSeq: data.messages[0].seq }));
    box.appendChild(p);
  }

  for (const m of data.messages) {
    const art = document.createElement("article");
    art.className = `msg-card ${m.role}`;
    const avatar = m.role === "user" ? (state.lang === "zh" ? "你" : "U") : "AI";
    const roleLabel = t(m.role);
    const bodyHtml = state.previewMode === "raw"
      ? `<pre class="msg-raw">${highlightHtml(m.text, state.query)}</pre>`
      : `<div class="msg-body">${renderMarkdown(m.text)}</div>`;
    art.innerHTML = `
      <div class="msg-head">
        <span class="msg-avatar">${avatar}</span>
        <span class="msg-role">${escapeHtml(roleLabel)}</span>
        <span class="msg-seq">#${m.seq}</span>
        <button type="button" class="msg-copy">${escapeHtml(t("copyTurn"))}</button>
      </div>
      ${bodyHtml}
      ${m.truncated ? `<span class="msg-truncated">${escapeHtml(t("truncated"))}</span>` : ""}
    `;
    const cp = art.querySelector(".msg-copy");
    cp.addEventListener("click", () => {
      navigator.clipboard?.writeText(m.text);
      cp.textContent = `✓ ${t("copied")}`;
      cp.classList.add("copied");
      setTimeout(() => { cp.textContent = t("copyTurn"); cp.classList.remove("copied"); }, 1400);
    });
    box.appendChild(art);
  }

  if (data.hasLater && data.messages.length) {
    const p = document.createElement("div");
    p.className = "pager-bar";
    p.innerHTML = `<button type="button" class="btn btn-outline btn-xs">${escapeHtml(t("loadLater"))}</button>`;
    p.querySelector("button").addEventListener("click", () => openPreview(s.id, { afterSeq: data.messages[data.messages.length - 1].seq }));
    box.appendChild(p);
  }

  updateMatchStepper();
}

function updateMatchStepper() {
  const marks = [...$("preview-messages").querySelectorAll("mark")];
  const stepper = $("match-stepper");
  if (state.previewMode !== "raw" || !marks.length) {
    stepper.classList.add("hidden");
    return;
  }
  stepper.classList.remove("hidden");
  const idx = ((state.activeMatchIdx % marks.length) + marks.length) % marks.length;
  state.activeMatchIdx = idx;
  $("match-stepper-text").textContent = `${idx + 1} / ${marks.length}`;
  marks.forEach((m, i) => m.classList.toggle("active-match", i === idx));
  marks[idx]?.scrollIntoView({ block: "center", behavior: "smooth" });
}

async function renderMaintenance() {
  // Settings selects
  $("setting-entry-loc").value = state.settings.entryLocation || "settings";
  $("setting-star-mode").value = state.settings.sidebarFavoriteStar || "all";
  $("setting-auto-update").value = state.settings.autoCheckUpdates === false ? "off" : "on";

  // Idle presets highlight
  document.querySelectorAll("#idle-presets .chip-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.days) === state.idleDays);
  });
  $("idle-days-input").value = state.idleDays;

  // Compute idle candidates via API
  try {
    const res = await api(`/api/idle-candidates?days=${state.idleDays}`);
    state.idleCandidates = res.sessionIds || [];
    state.idleSelected = new Set(state.idleCandidates);
    renderIdleList();
  } catch {}

  // Orphans
  const oList = $("orphan-list");
  oList.innerHTML = "";
  if (!state.orphans.count) {
    oList.innerHTML = `<div class="muted-text">${escapeHtml(t("noOrphans"))}</div>`;
    $("orphan-summary").textContent = "";
    $("btn-clean-orphans").disabled = true;
  } else {
    for (const o of state.orphans.items) {
      const div = document.createElement("div");
      div.className = "cand-item";
      div.innerHTML = `
        <span class="cand-title" title="${escapeHtml(o.sessionId)}"><code>${escapeHtml(o.sessionId)}</code> ← <span class="muted-text">${escapeHtml(o.parentSessionId)}</span></span>
        <span class="muted-text">${formatBytes(o.sizeBytes)}</span>
      `;
      oList.appendChild(div);
    }
    $("orphan-summary").textContent = t("orphanSummary", state.orphans.count, formatBytes(state.orphans.totalSizeBytes));
    $("btn-clean-orphans").disabled = false;
  }
}

function renderIdleList() {
  const byId = new Map(state.sessions.map((s) => [s.id, s]));
  const box = $("idle-candidate-list");
  box.innerHTML = "";
  if (!state.idleCandidates.length) {
    box.innerHTML = `<div class="muted-text">${escapeHtml(t("noIdle"))}</div>`;
  } else {
    for (const id of state.idleCandidates) {
      const s = byId.get(id);
      if (!s) continue;
      const row = document.createElement("div");
      row.className = "cand-item";
      row.innerHTML = `
        <label>
          <input type="checkbox" class="cb" ${state.idleSelected.has(id) ? "checked" : ""} />
          <span class="cand-title">${escapeHtml(s.title)}</span>
        </label>
        <span class="muted-text">${formatTime(s.updatedAt)}</span>
      `;
      row.querySelector("input").addEventListener("change", (e) => {
        if (e.target.checked) state.idleSelected.add(id);
        else state.idleSelected.delete(id);
        $("idle-action-label").textContent = t("idleBtn", state.idleSelected.size);
        $("btn-run-idle-archive").disabled = state.idleSelected.size === 0;
      });
      box.appendChild(row);
    }
  }
  $("idle-action-label").textContent = t("idleBtn", state.idleSelected.size);
  $("btn-run-idle-archive").disabled = state.idleSelected.size === 0;
}

function renderAll() {
  const isMaint = state.view === "maintenance";
  $("app").classList.toggle("maintenance-mode", isMaint);
  $("sessions-view").classList.toggle("hidden", isMaint);
  $("maintenance-view").classList.toggle("hidden", !isMaint);

  renderSidebar();
  renderTelemetry();
  if (isMaint) renderMaintenance();
  else {
    renderSessionList();
    renderPreview();
  }
}

async function bootstrap(reloadDisk = false) {
  try {
    const data = await api(reloadDisk ? "/api/reload" : "/api/bootstrap", {
      method: reloadDisk ? "POST" : "GET",
    });
    state.workspaces = data.workspaces || [];
    state.sessions = data.sessions || [];
    state.favorites = new Set(data.favorites || []);
    state.settings = data.settings || state.settings;
    state.orphans = data.orphans || state.orphans;
    state.undoableArchiveCount = data.undoableArchiveCount || 0;
    state.metrics = data.metrics;
    renderAll();
    if (state.query.trim()) triggerContentSearch();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function refreshMetrics() {
  try {
    state.metrics = await api("/api/metrics");
    renderTelemetry();
  } catch {}
}

async function toggleFavorite(sessionId) {
  const next = !state.favorites.has(sessionId);
  try {
    const res = await api("/api/favorites", {
      method: "POST",
      body: JSON.stringify({ sessionId, favorite: next }),
    });
    state.favorites = new Set(res.favoriteSessionIds);
    renderAll();
    refreshMetrics();
  } catch (err) {
    toast(err.message, "danger");
  }
}

async function runBatchOp(kind, ids, idleDays = null) {
  if (!ids.length) return;
  try {
    const endpoint = `/api/batch/${kind}`;
    const body = { sessionIds: ids };
    if (idleDays != null) body.idleDays = idleDays;
    const res = await api(endpoint, { method: "POST", body: JSON.stringify(body) });
    state.selectedIds.clear();
    if (kind === "delete" && ids.includes(state.previewSessionId)) {
      state.previewSessionId = null;
      state.previewData = null;
    }
    toast(`${kind.toUpperCase()}: ${res.result.succeeded.length}`, "success");
    await bootstrap(false);
  } catch (err) {
    toast(err.message, "danger");
  }
}

function showModal(title, bodyHtml, footerButtons) {
  $("modal-title").textContent = title;
  $("modal-body").innerHTML = bodyHtml;
  const foot = $("modal-footer");
  foot.innerHTML = "";
  for (const btn of footerButtons) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `btn ${btn.cls || "btn-outline"}`;
    el.textContent = btn.label;
    el.addEventListener("click", btn.onClick);
    foot.appendChild(el);
  }
  $("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  $("modal-backdrop").classList.add("hidden");
}

function openDeleteModal(ids) {
  showModal(
    t("deleteConfirmTitle", ids.length),
    `<p>${escapeHtml(t("deleteConfirmDesc"))}</p>`,
    [
      { label: state.lang === "zh" ? "取消" : "Cancel", cls: "btn-outline", onClick: closeModal },
      { label: t("sel.delete"), cls: "btn-danger", onClick: async () => { closeModal(); await runBatchOp("delete", ids); } },
    ],
  );
}

function openMoveModal(session) {
  const others = state.workspaces.filter((w) => w.id !== session.workspaceId);
  const body = `
    <p>${escapeHtml(t("moveDesc"))}</p>
    <div class="ws-move-list">
      ${others.map((w) => `<button type="button" class="ws-move-option" data-ws="${escapeHtml(w.id)}"><strong>${escapeHtml(w.title)}</strong><span class="muted-text">${escapeHtml(w.path)}</span></button>`).join("")}
    </div>
  `;
  showModal(t("moveTitle"), body, [
    { label: state.lang === "zh" ? "取消" : "Cancel", cls: "btn-outline", onClick: closeModal },
  ]);
  $("modal-body").querySelectorAll(".ws-move-option").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const targetWorkspaceId = btn.dataset.ws;
      closeModal();
      try {
        const res = await api("/api/session/move", {
          method: "POST",
          body: JSON.stringify({ sessionId: session.id, targetWorkspaceId }),
        });
        toast(`→ ${res.toWorkspaceTitle}`, "success");
        await bootstrap(false);
      } catch (err) {
        toast(err.message, "danger");
      }
    });
  });
}

function syncFilterControls() {
  $("scope-content").classList.toggle("active", state.scope === "content");
  $("scope-title").classList.toggle("active", state.scope === "title");
  $("date-from").value = state.dateFrom;
  $("date-to").value = state.dateTo;
  $("sort-select").value = state.sortBy;
  $("date-filter-label").textContent = (state.dateFrom || state.dateTo)
    ? `${state.dateFrom || "…"} – ${state.dateTo || "…"}`
    : t("filters.allTime");
}

function clearAllFilters() {
  state.query = "";
  state.workspaceFilter = "all";
  state.dateFrom = "";
  state.dateTo = "";
  state.datePreset = "all";
  state.scope = "content";
  $("search-input").value = "";
  $("search-clear").classList.add("hidden");
  $("search-kbd").classList.remove("hidden");
  syncFilterControls();
  triggerContentSearch();
  renderAll();
}

function wireEvents() {
  // Navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = btn.dataset.view;
      state.selectedIds.clear();
      updateViewHeaders();
      renderAll();
      if (state.query.trim() && state.view !== "maintenance") triggerContentSearch();
    });
  });

  $("btn-ws-all").addEventListener("click", () => {
    state.workspaceFilter = "all";
    renderAll();
  });

  $("btn-reload").addEventListener("click", () => bootstrap(true));
  $("btn-lang").addEventListener("click", () => {
    state.lang = state.lang === "zh" ? "en" : "zh";
    localStorage.setItem("dsh_lang", state.lang);
    applyThemeAndLang();
  });
  $("btn-theme").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("dsh_theme", state.theme);
    applyThemeAndLang();
  });

  $("btn-undo-bar").addEventListener("click", async () => {
    try {
      const res = await api("/api/batch/undo", { method: "POST" });
      toast(`UNDO: ${res.result.succeeded.length}`, "success");
      await bootstrap(false);
    } catch (err) { toast(err.message, "danger"); }
  });

  // Search input
  const inp = $("search-input");
  inp.addEventListener("input", () => {
    state.query = inp.value;
    $("search-clear").classList.toggle("hidden", !state.query);
    $("search-kbd").classList.toggle("hidden", Boolean(state.query));
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(triggerContentSearch, 90);
    renderSessionList();
  });
  $("search-clear").addEventListener("click", () => {
    inp.value = "";
    state.query = "";
    $("search-clear").classList.add("hidden");
    $("search-kbd").classList.remove("hidden");
    triggerContentSearch();
    inp.focus();
  });

  // Scope
  $("scope-content").addEventListener("click", () => { state.scope = "content"; syncFilterControls(); triggerContentSearch(); });
  $("scope-title").addEventListener("click", () => { state.scope = "title"; syncFilterControls(); triggerContentSearch(); });

  // Date popover
  $("btn-date-filter").addEventListener("click", (e) => {
    e.stopPropagation();
    $("date-popover").classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".popover-wrap")) $("date-popover").classList.add("hidden");
  });
  const isoDay = (d) => d.toISOString().slice(0, 10);
  document.querySelectorAll(".preset-btn").forEach((b) => {
    b.addEventListener("click", () => {
      const p = b.dataset.preset;
      const now = new Date();
      if (p === "all") { state.dateFrom = ""; state.dateTo = ""; }
      else if (p === "today") { state.dateFrom = isoDay(now); state.dateTo = isoDay(now); }
      else {
        const days = parseInt(p, 10);
        const start = new Date(now.getTime() - (days - 1) * 86_400_000);
        state.dateFrom = isoDay(start);
        state.dateTo = isoDay(now);
      }
      syncFilterControls();
      $("date-popover").classList.add("hidden");
      triggerContentSearch();
      renderAll();
    });
  });
  $("date-from").addEventListener("change", (e) => { state.dateFrom = e.target.value; syncFilterControls(); triggerContentSearch(); renderAll(); });
  $("date-to").addEventListener("change", (e) => { state.dateTo = e.target.value; syncFilterControls(); triggerContentSearch(); renderAll(); });
  $("btn-date-clear").addEventListener("click", () => { state.dateFrom = ""; state.dateTo = ""; syncFilterControls(); $("date-popover").classList.add("hidden"); triggerContentSearch(); renderAll(); });

  // Sort & Collapse All
  $("sort-select").addEventListener("change", (e) => { state.sortBy = e.target.value; renderSessionList(); });
  $("btn-toggle-groups").addEventListener("click", () => {
    const groups = getFilteredGroups();
    const allCollapsed = groups.length > 0 && groups.every((g) => state.collapsedGroups.has(g.key));
    for (const g of groups) {
      if (allCollapsed) state.collapsedGroups.delete(g.key);
      else state.collapsedGroups.add(g.key);
    }
    renderSessionList();
  });

  // Selection toolbar
  $("select-all-visible").addEventListener("change", (e) => {
    const vis = getVisibleSessionIds();
    for (const id of vis) {
      if (e.target.checked) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
    }
    renderSessionList();
  });
  $("btn-clear-sel").addEventListener("click", () => { state.selectedIds.clear(); renderSessionList(); });
  $("btn-batch-archive").addEventListener("click", () => runBatchOp("archive", [...state.selectedIds]));
  $("btn-batch-restore").addEventListener("click", () => runBatchOp("restore", [...state.selectedIds]));
  $("btn-batch-delete").addEventListener("click", () => openDeleteModal([...state.selectedIds]));

  // Preview controls
  $("btn-preview-close").addEventListener("click", () => { state.previewSessionId = null; state.previewData = null; renderAll(); });
  $("btn-preview-expand").addEventListener("click", () => {
    state.previewExpanded = !state.previewExpanded;
    $("app").classList.toggle("preview-expanded", state.previewExpanded);
  });
  $("mode-formatted").addEventListener("click", () => { state.previewMode = "formatted"; renderPreview(); });
  $("mode-raw").addEventListener("click", () => { state.previewMode = "raw"; renderPreview(); });
  $("btn-match-prev").addEventListener("click", () => { state.activeMatchIdx -= 1; updateMatchStepper(); });
  $("btn-match-next").addEventListener("click", () => { state.activeMatchIdx += 1; updateMatchStepper(); });

  $("btn-copy-md").addEventListener("click", async () => {
    if (!state.previewSessionId) return;
    try {
      const exp = await api(`/api/export/${encodeURIComponent(state.previewSessionId)}`);
      await navigator.clipboard?.writeText(exp.markdown);
      toast(`${t("copied")} (${exp.filename})`, "success");
    } catch (e) { toast(e.message, "danger"); }
  });
  $("btn-export-md").addEventListener("click", () => {
    if (!state.previewSessionId) return;
    window.location.href = `/api/export/${encodeURIComponent(state.previewSessionId)}?download=true`;
  });
  $("btn-preview-move").addEventListener("click", () => {
    const s = state.sessions.find((x) => x.id === state.previewSessionId);
    if (s) openMoveModal(s);
  });
  $("btn-preview-toggle-archive").addEventListener("click", () => {
    const s = state.sessions.find((x) => x.id === state.previewSessionId);
    if (s) runBatchOp(s.archived ? "restore" : "archive", [s.id]);
  });
  $("btn-preview-copy-id").addEventListener("click", () => {
    if (state.previewSessionId) {
      navigator.clipboard?.writeText(state.previewSessionId);
      toast(`${t("copied")}: ${state.previewSessionId}`, "success");
    }
  });
  $("btn-preview-delete").addEventListener("click", () => {
    if (state.previewSessionId) openDeleteModal([state.previewSessionId]);
  });

  const stepSession = (delta) => {
    const vis = getVisibleSessionIds();
    const idx = vis.indexOf(state.previewSessionId);
    if (idx >= 0 && vis[idx + delta]) openPreview(vis[idx + delta]);
  };
  $("btn-prev-session").addEventListener("click", () => stepSession(-1));
  $("btn-next-session").addEventListener("click", () => stepSession(1));

  // Maintenance controls
  document.querySelectorAll("#idle-presets .chip-btn").forEach((b) => {
    b.addEventListener("click", () => { state.idleDays = Number(b.dataset.days); renderMaintenance(); });
  });
  $("idle-days-input").addEventListener("change", (e) => {
    const v = Math.max(1, Math.min(36500, parseInt(e.target.value, 10) || 30));
    state.idleDays = v;
    renderMaintenance();
  });
  $("btn-run-idle-archive").addEventListener("click", () => runBatchOp("archive", [...state.idleSelected], state.idleDays));
  $("btn-clean-orphans").addEventListener("click", async () => {
    try {
      const res = await api("/api/orphans/clean", { method: "POST", body: JSON.stringify({}) });
      toast(`Cleaned ${res.result.cleanedSessionIds.length} orphan(s)`, "success");
      await bootstrap(false);
    } catch (e) { toast(e.message, "danger"); }
  });

  const saveSettings = async () => {
    try {
      const loc = $("setting-entry-loc").value;
      const star = $("setting-star-mode").value;
      const autoCheckUpdates = $("setting-auto-update").value === "on";
      state.settings = await api("/api/settings", {
        method: "POST",
        body: JSON.stringify({ entryLocation: loc, sidebarEntry: loc !== "settings", sidebarFavoriteStar: star, autoCheckUpdates }),
      });
      toast("Settings saved", "success");
    } catch (e) { toast(e.message, "danger"); }
  };
  $("setting-entry-loc").addEventListener("change", saveSettings);
  $("setting-star-mode").addEventListener("change", saveSettings);
  $("setting-auto-update").addEventListener("change", saveSettings);
  $("btn-check-update").addEventListener("click", async () => {
    const btn = $("btn-check-update");
    btn.disabled = true;
    try {
      const res = await api("/api/update/check");
      if (res.error) {
        toast(`Update check failed: ${res.error}`, "danger");
      } else if (res.hasUpdate && res.latestVersion) {
        $("update-status-text").innerHTML = `发现新版本 <strong>v${escapeHtml(res.latestVersion)}</strong> (当前 v${escapeHtml(res.currentVersion)}) · <a href="${escapeHtml(res.releaseUrl)}" target="_blank" rel="noopener" style="color:var(--accent-bright)">查看 Release</a>`;
        toast(`New release available: v${res.latestVersion}`, "success");
      } else {
        $("update-status-text").textContent = `当前 v${res.currentVersion} 已是最新 Release。`;
        toast(`Up to date (v${res.currentVersion})`, "success");
      }
    } catch (e) { toast(e.message, "danger"); }
    finally { btn.disabled = false; }
  });

  // Modal close
  $("modal-close").addEventListener("click", closeModal);
  $("modal-backdrop").addEventListener("click", (e) => { if (e.target === $("modal-backdrop")) closeModal(); });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("modal-backdrop").classList.contains("hidden")) { closeModal(); return; }
      if (state.previewSessionId) { state.previewSessionId = null; state.previewData = null; renderAll(); return; }
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (document.activeElement?.matches("input, textarea, select")) return;
      e.preventDefault();
      if (state.view === "maintenance") { state.view = "archived"; renderAll(); }
      inp.focus();
      inp.select();
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && state.previewSessionId) {
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); stepSession(-1); }
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); stepSession(1); }
    }
  });
}

wireEvents();
applyThemeAndLang();
bootstrap(false).then(() => {
  // Auto-open the first archived session for a rich immediate split-view reading experience
  const first = getVisibleSessionIds()[0];
  if (first && window.innerWidth > 860) openPreview(first);
});
