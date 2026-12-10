import React from "react";

type Create = typeof React.createElement;
export interface MonthGridCell { year: number; monthIndex: number; day: number; dateStr: string; isOutside: boolean; }

export function NumberField(props: { min?: number; max?: number; value: number | null; disabled?: boolean; "aria-label"?: string; onChange(v: number | null): void }) {
	return React.createElement("input", {
		className: "dsham_number", type: "number", min: props.min, max: props.max, value: props.value ?? "", disabled: props.disabled, "aria-label": props["aria-label"],
		onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
			const raw = e.target.value;
			if (raw === "") { props.onChange(null); return; }
			const n = Number(raw);
			props.onChange(Number.isNaN(n) ? null : n);
		},
	});
}

export function CalendarIcon(h: Create = React.createElement) {
	return h("svg", { className: "dsham_dateIcon", width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.25, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
		h("rect", { x: 2, y: 3, width: 12, height: 11, rx: 2 }), h("line", { x1: 2, y1: 6.5, x2: 14, y2: 6.5 }),
		h("line", { x1: 5.5, y1: 1.5, x2: 5.5, y2: 3.5 }), h("line", { x1: 10.5, y1: 1.5, x2: 10.5, y2: 3.5 }),
	);
}

const formatYmd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const parseYmd = (v: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m ? { year: Number(m[1]), monthIndex: Number(m[2]) - 1, day: Number(m[3]) } : null; };

export function buildMonthGrid(viewYear: number, viewMonth: number): MonthGridCell[] {
	const firstDay = new Date(viewYear, viewMonth, 1).getDay();
	const startOffset = (firstDay === 0 ? 7 : firstDay) - 1;
	const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
	const prevDays = new Date(viewYear, viewMonth, 0).getDate();
	const cells: MonthGridCell[] = [];
	for (let i = 0; i < 42; i++) {
		let year = viewYear; let monthIndex = viewMonth; let day: number; let isOutside = false;
		if (i < startOffset) { day = prevDays - startOffset + i + 1; if (--monthIndex < 0) { monthIndex = 11; year--; } isOutside = true; }
		else if (i < startOffset + daysInMonth) { day = i - startOffset + 1; }
		else { day = i - startOffset - daysInMonth + 1; if (++monthIndex > 11) { monthIndex = 0; year++; } isOutside = true; }
		cells.push({ year, monthIndex, day, dateStr: formatYmd(year, monthIndex, day), isOutside });
	}
	return cells;
}

export function getPresetRange(type: "all" | "today" | "7d" | "30d" | "90d", now = new Date()): { from: string; to: string } {
	if (type === "all") return { from: "", to: "" };
	const today = formatYmd(now.getFullYear(), now.getMonth(), now.getDate());
	if (type === "today") return { from: today, to: today };
	const past = new Date(now.getTime() - (type === "7d" ? 6 : type === "30d" ? 29 : 89) * 86400000);
	return { from: formatYmd(past.getFullYear(), past.getMonth(), past.getDate()), to: today };
}

export function shiftMonthClamped(year: number, monthIndex: number, day: number, delta: number): Date {
	const target = monthIndex + delta;
	return new Date(year, target, Math.min(day, new Date(year, target + 1, 0).getDate()));
}

const WEEKDAYS = { zh: ["一", "二", "三", "四", "五", "六", "日"], en: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] };
const monthFmt = new Map<string, Intl.DateTimeFormat>();
const PRESETS: ["all" | "today" | "7d" | "30d" | "90d", string, string][] = [
	["all", "discovery.allTime", "全部时间"], ["today", "discovery.today", "今天"],
	["7d", "discovery.last7Days", "近 7 天"], ["30d", "discovery.last30Days", "近 30 天"], ["90d", "discovery.last90Days", "近 90 天"],
];

function formatMonthTitle(lang: "zh" | "en", year: number, month: number): string {
	const locale = lang === "en" ? "en-US" : "zh-CN";
	try {
		let fmt = monthFmt.get(locale);
		if (!fmt) { fmt = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }); monthFmt.set(locale, fmt); }
		return fmt.format(new Date(year, month, 1));
	} catch { return lang === "zh" ? `${year}年 ${month + 1}月` : `${year}-${String(month + 1).padStart(2, "0")}`; }
}

export function DateRange(props: {
	React?: typeof React; from: string; to: string; label: string; fromLabel: string; toLabel: string;
	invalid?: boolean; defaultOpen?: boolean; t?: (key: string, params?: Record<string, unknown>) => string;
	onFrom(value: string): void; onTo(value: string): void; onClear(): void;
}) {
	const R = props.React || React;
	const containerRef = (R.useRef ?? ((v: unknown) => R.useState({ current: v })[0]))<HTMLDivElement>(null);
	const [open, setOpen] = R.useState(Boolean(props.defaultOpen));
	const init = parseYmd(props.from || props.to) ?? (() => { const d = new Date(); return { year: d.getFullYear(), monthIndex: d.getMonth(), day: d.getDate() }; })();
	const [viewYear, setViewYear] = R.useState(init.year);
	const [viewMonth, setViewMonth] = R.useState(init.monthIndex);
	const [tempStart, setTempStart] = R.useState<string | null>(null);
	const [hoverDate, setHoverDate] = R.useState<string | null>(null);
	const [focusedDate, setFocusedDate] = R.useState<string | null>(null);

	R.useEffect(() => {
		if (!open) return;
		const onDown = (e: MouseEvent | TouchEvent) => { if (containerRef.current && !containerRef.current.contains(e.target as Node)) { setOpen(false); setTempStart(null); } };
		const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); setTempStart(null); } };
		if (typeof document !== "undefined") document.addEventListener("mousedown", onDown, true);
		if (typeof window !== "undefined") window.addEventListener("keydown", onKey, true);
		return () => {
			if (typeof document !== "undefined") document.removeEventListener("mousedown", onDown, true);
			if (typeof window !== "undefined") window.removeEventListener("keydown", onKey, true);
		};
	}, [open]);

	R.useEffect(() => {
		if (open && focusedDate) containerRef.current?.querySelector<HTMLElement>(`[data-date="${focusedDate}"]`)?.focus();
	}, [open, focusedDate]);

	const lang: "zh" | "en" = (props.t?.("locale.language") || "").toLowerCase().startsWith("en") || props.t?.("discovery.today") === "Today" ? "en" : "zh";
	const change = (which: "from" | "to", value: string) => {
		if (!(which === "from" ? value : props.from) && !(which === "to" ? value : props.to)) { props.onClear(); return; }
		if (which === "from") props.onFrom(value); else props.onTo(value);
	};
	const shiftView = (delta: number, e: React.MouseEvent) => {
		e.stopPropagation();
		const next = viewMonth + delta;
		if (next < 0) { setViewMonth(11); setViewYear((y: number) => y - 1); }
		else if (next > 11) { setViewMonth(0); setViewYear((y: number) => y + 1); }
		else setViewMonth(next);
	};
	const handleDayClick = (dateStr: string) => {
		if (!tempStart) { setTempStart(dateStr); setHoverDate(dateStr); return; }
		const [a, b] = dateStr >= tempStart ? [tempStart, dateStr] : [dateStr, tempStart];
		props.onFrom(a); props.onTo(b); setTempStart(null); setOpen(false);
	};
	const moveFocusToDate = (d: Date) => {
		const next = formatYmd(d.getFullYear(), d.getMonth(), d.getDate());
		setFocusedDate(next);
		if (tempStart) setHoverDate(next);
		if (d.getFullYear() !== viewYear || d.getMonth() !== viewMonth) { setViewYear(d.getFullYear()); setViewMonth(d.getMonth()); }
	};
	const handleCellKey = (e: React.KeyboardEvent, dateStr: string) => {
		if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); handleDayClick(dateStr); return; }
		const p = parseYmd(dateStr);
		if (!p) return;
		const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
		if (e.key in delta) { e.preventDefault(); e.stopPropagation(); moveFocusToDate(new Date(p.year, p.monthIndex, p.day + delta[e.key])); }
		else if (e.key === "Home" || e.key === "End") {
			e.preventDefault(); e.stopPropagation();
			const cur = new Date(p.year, p.monthIndex, p.day);
			const dow = (cur.getDay() === 0 ? 7 : cur.getDay()) - 1;
			cur.setDate(cur.getDate() + (e.key === "Home" ? -dow : 6 - dow));
			moveFocusToDate(cur);
		} else if (e.key === "PageUp" || e.key === "PageDown") {
			e.preventDefault(); e.stopPropagation();
			moveFocusToDate(shiftMonthClamped(p.year, p.monthIndex, p.day, e.key === "PageUp" ? -1 : 1));
		}
	};

	const hasValue = Boolean(props.from || props.to);
	const displayText = props.from && props.to ? `${props.from} – ${props.to}` : props.from ? `${props.from} –` : props.to ? `– ${props.to}` : (props.t?.("discovery.timeRange") || `${props.fromLabel} – ${props.toLabel}`);
	const [curFrom, curTo] = tempStart && hoverDate ? (tempStart <= hoverDate ? [tempStart, hoverDate] : [hoverDate, tempStart]) : [props.from, props.to];
	const gridCells = (R.useMemo ?? ((fn: () => MonthGridCell[]) => fn()))(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
	const now = new Date();
	const todayStr = formatYmd(now.getFullYear(), now.getMonth(), now.getDate());
	const activeAnchor = focusedDate || curFrom || todayStr;
	const hasAnchor = gridCells.some((c) => !c.isOutside && c.dateStr === activeAnchor);

	return R.createElement("div", { ref: containerRef, className: "dsham_dateRange", role: "group", "aria-label": props.label },
		R.createElement("input", { className: "dsham_dateInputSrOnly", type: "date", tabIndex: -1, "aria-hidden": true, value: props.from, "aria-label": props.fromLabel, "aria-invalid": props.invalid || undefined, onChange: (e: React.ChangeEvent<HTMLInputElement>) => change("from", e.target.value) }),
		R.createElement("input", { className: "dsham_dateInputSrOnly", type: "date", tabIndex: -1, "aria-hidden": true, value: props.to, "aria-label": props.toLabel, "aria-invalid": props.invalid || undefined, onChange: (e: React.ChangeEvent<HTMLInputElement>) => change("to", e.target.value) }),
		R.createElement("div", {
			className: "dsham_dateTrigger" + (open ? " is-open" : ""), role: "button", tabIndex: 0, "aria-expanded": open, "aria-controls": open ? "dsham-date-popover" : undefined,
			onClick: () => { if (open) setTempStart(null); setOpen(!open); },
			onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (open) setTempStart(null); setOpen(!open); } },
		},
			CalendarIcon(R.createElement),
			R.createElement("span", { className: "dsham_dateText" + (hasValue ? "" : " placeholder") }, displayText),
			hasValue ? R.createElement("button", { type: "button", className: "dsham_dateClearBtn", "aria-label": "clear", title: "clear", onClick: (e: React.MouseEvent) => { e.stopPropagation(); props.onClear(); setTempStart(null); } }, "×") : null,
			R.createElement("span", { className: "dsham_dateChevron" }, foldChevron(R.createElement, open)),
		),
		open ? R.createElement("div", { id: "dsham-date-popover", className: "dsham_datePopover", role: "region", "aria-label": props.label, onClick: (e: React.MouseEvent) => e.stopPropagation() },
			R.createElement("div", { className: "dsham_datePresets" }, PRESETS.map(([type, key, fb]) => R.createElement("button", {
				key: type, type: "button", className: "dsham_datePresetBtn",
				onClick: () => { if (type === "all") props.onClear(); else { const r = getPresetRange(type); props.onFrom(r.from); props.onTo(r.to); } setTempStart(null); setOpen(false); },
			}, props.t ? props.t(key) : fb))),
			R.createElement("div", { className: "dsham_dateCalendar" },
				R.createElement("div", { className: "dsham_dateCalHeader" },
					R.createElement("button", { type: "button", className: "dsham_dateNavBtn", onClick: (e: React.MouseEvent) => shiftView(-1, e), "aria-label": "prev month" }, "‹"),
					R.createElement("span", { className: "dsham_dateMonthTitle" }, formatMonthTitle(lang, viewYear, viewMonth)),
					R.createElement("button", { type: "button", className: "dsham_dateNavBtn", onClick: (e: React.MouseEvent) => shiftView(1, e), "aria-label": "next month" }, "›"),
				),
				R.createElement("div", { className: "dsham_dateGrid" }, WEEKDAYS[lang].map((w, idx) => R.createElement("div", { key: idx, className: "dsham_dateWeekday" }, w))),
				R.createElement("div", { className: "dsham_dateGrid" }, gridCells.map((cell, i) => {
					const isStart = curFrom === cell.dateStr; const isEnd = curTo === cell.dateStr;
					const inRange = Boolean(curFrom && curTo && cell.dateStr > curFrom && cell.dateStr < curTo);
					const cls = "dsham_dateDay" + (cell.isOutside ? " is-outside" : "") + (cell.dateStr === todayStr ? " is-today" : "") + (isStart ? " is-start" : "") + (isEnd ? " is-end" : "") + (inRange ? " is-in-range" : "");
					const isTab = !cell.isOutside && (cell.dateStr === activeAnchor || (cell.day === 1 && !hasAnchor));
					return R.createElement("div", {
						key: i, className: cls, role: "button", tabIndex: isTab ? 0 : -1, "data-date": cell.dateStr, "aria-label": cell.dateStr, "aria-pressed": Boolean(isStart || isEnd || inRange),
						onClick: (e: React.MouseEvent) => { e.stopPropagation(); handleDayClick(cell.dateStr); },
						onKeyDown: (e: React.KeyboardEvent) => handleCellKey(e, cell.dateStr),
						onMouseEnter: () => { if (tempStart) setHoverDate(cell.dateStr); },
					}, cell.day);
				})),
			),
		) : null,
	);
}

export function Disclosure(props: { title: React.ReactNode; open: boolean; onToggle(): void; className?: string; children?: React.ReactNode }) {
	return React.createElement("div", { className: props.className },
		React.createElement("button", { type: "button", className: "dsham_disclosure", "aria-expanded": props.open, onClick: props.onToggle }, foldChevron(React.createElement, props.open), props.title),
		props.open ? React.createElement("div", null, props.children) : null,
	);
}

export function foldChevron(h: Create, open: boolean) {
	return h("svg", { className: "dsham_foldChevron" + (open ? " is-open" : ""), viewBox: "0 0 16 16", width: 12, height: 12, fill: "none", stroke: "currentColor", strokeWidth: 1.5, "aria-hidden": true },
		h("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }),
	);
}

export function SelectionCheckbox(props: { checked: boolean; indeterminate?: boolean; disabled?: boolean; label: string; onChange: (e: { target: { checked: boolean } }) => void }) {
	const ref = React.useRef<HTMLInputElement>(null);
	React.useEffect(() => { if (ref.current) ref.current.indeterminate = Boolean(props.indeterminate) && !props.checked; }, [props.indeterminate, props.checked]);
	return React.createElement("input", {
		ref, className: "dsham_checkbox", type: "checkbox", checked: props.checked, disabled: props.disabled, "aria-label": props.label,
		onChange: (e: React.ChangeEvent<HTMLInputElement>) => props.onChange({ target: { checked: e.target.checked } }),
	});
}
