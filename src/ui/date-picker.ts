/** 轻量原生 DOM 日期范围选择器（无 React 依赖）及纯日期网格算法。 */
import type { Translate } from "../shared/contracts.js";
import { ICON_CALENDAR, svgEl } from "./icons.js";

export interface MonthGridCell {
	year: number;
	monthIndex: number;
	day: number;
	dateStr: string;
	isOutside: boolean;
}

const formatYmd = (y: number, m: number, d: number) =>
	`${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const parseYmd = (v: string) => {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
	return m ? { year: Number(m[1]), monthIndex: Number(m[2]) - 1, day: Number(m[3]) } : null;
};

export function buildMonthGrid(viewYear: number, viewMonth: number): MonthGridCell[] {
	const firstDay = new Date(viewYear, viewMonth, 1).getDay();
	const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
	const prevDays = new Date(viewYear, viewMonth, 0).getDate();
	const cells: MonthGridCell[] = [];
	const push = (y: number, m: number, d: number, isOutside: boolean) => {
		const dt = new Date(y, m, d);
		cells.push({ year: dt.getFullYear(), monthIndex: dt.getMonth(), day: dt.getDate(), dateStr: formatYmd(dt.getFullYear(), dt.getMonth(), dt.getDate()), isOutside });
	};
	for (let i = firstDay - 1; i >= 0; i--) push(viewYear, viewMonth - 1, prevDays - i, true);
	for (let d = 1; d <= daysInMonth; d++) push(viewYear, viewMonth, d, false);
	for (let d = 1; cells.length < 42; d++) push(viewYear, viewMonth + 1, d, true);
	return cells;
}

export function getPresetRange(type: "all" | "today" | "7d" | "30d" | "90d", now = new Date()): { from: string; to: string } {
	if (type === "all") return { from: "", to: "" };
	const to = formatYmd(now.getFullYear(), now.getMonth(), now.getDate());
	if (type === "today") return { from: to, to };
	const delta = type === "7d" ? 6 : type === "30d" ? 29 : 89;
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - delta);
	return { from: formatYmd(start.getFullYear(), start.getMonth(), start.getDate()), to };
}

export function shiftMonthClamped(year: number, monthIndex: number, day: number, delta: number): Date {
	const targetMonth = new Date(year, monthIndex + delta, 1);
	const maxDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
	return new Date(targetMonth.getFullYear(), targetMonth.getMonth(), Math.min(day, maxDay));
}

export interface DateRangeWidget {
	element: HTMLElement;
	sync(state: { from: string; to: string; t: Translate }): void;
	close(): void;
	destroy(): void;
}

export function createDateRangeWidget(callbacks: {
	onRange(from: string, to: string): void;
}): DateRangeWidget {
	const root = document.createElement("div");
	root.className = "dsham_dateWrap";

	const trigger = document.createElement("button");
	trigger.type = "button";
	trigger.className = "dsham_btn is-sm";
	trigger.style.width = "100%";
	trigger.style.justifyContent = "space-between";
	const triggerText = document.createElement("span");
	triggerText.style.overflow = "hidden";
	triggerText.style.textOverflow = "ellipsis";
	trigger.append(triggerText, svgEl(ICON_CALENDAR));

	const pop = document.createElement("div");
	pop.className = "dsham_datePop";
	pop.hidden = true;

	const presetsRow = document.createElement("div");
	presetsRow.className = "dsham_datePresets";

	const calHead = document.createElement("div");
	calHead.className = "dsham_calHead";
	const prevBtn = document.createElement("button");
	prevBtn.type = "button";
	prevBtn.className = "dsham_btn is-sm is-ghost";
	prevBtn.textContent = "‹";
	const monthTitle = document.createElement("span");
	const nextBtn = document.createElement("button");
	nextBtn.type = "button";
	nextBtn.className = "dsham_btn is-sm is-ghost";
	nextBtn.textContent = "›";
	calHead.append(prevBtn, monthTitle, nextBtn);

	const calGrid = document.createElement("div");
	calGrid.className = "dsham_calGrid";

	const inputsRow = document.createElement("div");
	inputsRow.className = "dsham_dateInputs";
	const fromInput = document.createElement("input");
	fromInput.type = "date";
	const toInput = document.createElement("input");
	toInput.type = "date";
	inputsRow.append(fromInput, toInput);

	pop.append(presetsRow, calHead, calGrid, inputsRow);
	root.append(trigger, pop);

	let fromVal = "";
	let toVal = "";
	let open = false;
	const now = new Date();
	let viewYear = now.getFullYear();
	let viewMonth = now.getMonth();
	let translate: Translate = (k) => k;

	const render = () => {
		const isZh = translate("locale.language") === "zh";
		triggerText.textContent = fromVal || toVal ? `${fromVal || "…"} ~ ${toVal || "…"}` : translate("discovery.allTime");
		trigger.classList.toggle("is-active", Boolean(fromVal || toVal));
		fromInput.value = fromVal;
		toInput.value = toVal;
		fromInput.setAttribute("aria-label", translate("discovery.from"));
		toInput.setAttribute("aria-label", translate("discovery.to"));
		monthTitle.textContent = isZh
			? `${viewYear}年${viewMonth + 1}月`
			: new Date(viewYear, viewMonth, 1).toLocaleString("en-US", { month: "short", year: "numeric" });

		presetsRow.replaceChildren();
		const presets: [type: "all" | "today" | "7d" | "30d" | "90d", key: string][] = [
			["all", "discovery.allTime"],
			["today", "discovery.today"],
			["7d", "discovery.last7Days"],
			["30d", "discovery.last30Days"],
			["90d", "discovery.last90Days"],
		];
		for (const [type, key] of presets) {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "dsham_pill";
			const range = getPresetRange(type);
			if (range.from === fromVal && range.to === toVal) b.classList.add("is-on");
			b.textContent = translate(key);
			b.addEventListener("click", () => {
				callbacks.onRange(range.from, range.to);
				if (type === "all") { open = false; pop.hidden = true; }
			});
			presetsRow.appendChild(b);
		}

		calGrid.replaceChildren();
		const dows = isZh ? ["日", "一", "二", "三", "四", "五", "六"] : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
		for (const d of dows) {
			const h = document.createElement("span");
			h.className = "dsham_calDow";
			h.textContent = d;
			calGrid.appendChild(h);
		}
		for (const cell of buildMonthGrid(viewYear, viewMonth)) {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "dsham_calDay";
			b.textContent = String(cell.day);
			if (cell.isOutside) b.classList.add("is-out");
			if (cell.dateStr === fromVal || cell.dateStr === toVal) b.classList.add("is-edge");
			else if (fromVal && toVal && cell.dateStr > fromVal && cell.dateStr < toVal) b.classList.add("is-in");
			b.addEventListener("click", () => {
				if (!fromVal || (fromVal && toVal)) callbacks.onRange(cell.dateStr, "");
				else if (cell.dateStr < fromVal) callbacks.onRange(cell.dateStr, fromVal);
				else callbacks.onRange(fromVal, cell.dateStr);
			});
			calGrid.appendChild(b);
		}
	};

	trigger.addEventListener("click", (e) => {
		e.stopPropagation();
		open = !open;
		pop.hidden = !open;
		if (open) {
			const anchor = parseYmd(fromVal || toVal);
			if (anchor) { viewYear = anchor.year; viewMonth = anchor.monthIndex; }
			render();
		}
	});
	prevBtn.addEventListener("click", () => {
		const d = shiftMonthClamped(viewYear, viewMonth, 1, -1);
		viewYear = d.getFullYear(); viewMonth = d.getMonth();
		render();
	});
	nextBtn.addEventListener("click", () => {
		const d = shiftMonthClamped(viewYear, viewMonth, 1, 1);
		viewYear = d.getFullYear(); viewMonth = d.getMonth();
		render();
	});
	fromInput.addEventListener("change", () => callbacks.onRange(fromInput.value, toVal));
	toInput.addEventListener("change", () => callbacks.onRange(fromVal, toInput.value));

	const onDocClick = (e: MouseEvent) => {
		if (!open) return;
		if (e.target instanceof Node && root.contains(e.target)) return;
		open = false;
		pop.hidden = true;
	};
	if (typeof document !== "undefined") document.addEventListener("mousedown", onDocClick);

	return {
		element: root,
		sync(state) {
			fromVal = state.from;
			toVal = state.to;
			translate = state.t;
			render();
		},
		close() { open = false; pop.hidden = true; },
		destroy() {
			if (typeof document !== "undefined") document.removeEventListener("mousedown", onDocClick);
		},
	};
}
