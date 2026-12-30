/** 零框架轻量 SVG 图标工厂（内联字符串，避免 React Element 分配）。 */

export const STAR_PATH = "M8 1.75l1.9 3.85 4.25.62-3.07 2.99.73 4.23L8 11.44 4.19 13.44l.73-4.23-3.07-2.99 4.25-.62L8 1.75z";

export function svgEl(markup: string, className?: string): SVGSVGElement | HTMLSpanElement {
	const wrap = document.createElement("span");
	wrap.className = className ? `dsham_svg ${className}` : "dsham_svg";
	wrap.setAttribute("aria-hidden", "true");
	wrap.innerHTML = markup;
	return wrap;
}

export const ICON_ARCHIVE = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 2.5H2.5C1.95 2.5 1.5 2.95 1.5 3.5V4.5C1.5 5.05 1.95 5.5 2.5 5.5H13.5C14.05 5.5 14.5 5.05 14.5 4.5V3.5C14.5 2.95 14.05 2.5 13.5 2.5Z"/><path d="M2.5 5.5V13.5C2.5 14.05 2.95 14.5 3.5 14.5H12.5C13.05 14.5 13.5 14.05 13.5 13.5V5.5"/><path d="M6.5 9.5H9.5"/></svg>`;

export const ICON_SEARCH = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.2" cy="7.2" r="4.8"/><path d="M10.8 10.8L14.2 14.2"/></svg>`;

export const ICON_FILTER = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 3.5H13.8M4.2 8H11.8M6.4 12.5H9.6"/></svg>`;

export const ICON_WRENCH = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 2.2l4 4-6.1 6.1a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4l6.1-6.1zM6.8 5.2l4 4"/></svg>`;

export const ICON_BACK = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`;

export const ICON_CHEVRON = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 3.5L10 8l-4.5 4.5"/></svg>`;

export const ICON_RESTORE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5a5 5 0 1 1 1.4 3.5"/><path d="M3 4v3.5h3.5"/></svg>`;

export const ICON_TRASH = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.2h11M6 4.2V2.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8v1.4M4 4.2l.6 8.8c0 .6.5 1 1.1 1h4.6c.6 0 1.1-.4 1.1-1l.6-8.8"/></svg>`;

export const ICON_EYE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.9"/></svg>`;

export const ICON_OPEN = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>`;

export const ICON_COPY = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.5"/><path d="M10.8 5.2V3.6A1.4 1.4 0 0 0 9.4 2.2H3.6A1.4 1.4 0 0 0 2.2 3.6v5.8a1.4 1.4 0 0 0 1.4 1.4h1.6"/></svg>`;

export const ICON_DOWNLOAD = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2v8.2M4.8 7.5L8 10.7l3.2-3.2M2.5 13.2h11"/></svg>`;

export const ICON_CALENDAR = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.8v2.4M10.5 1.8v2.4"/></svg>`;

export const ICON_CLOSE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>`;

export const ICON_COLLAPSE = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.2L8 3l3.5 3.2M4.5 9.8L8 13l3.5-3.2"/></svg>`;

export const ICON_FOLDER = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.8A1.3 1.3 0 0 1 3.3 2.5h3.1l1.4 1.6h4.9A1.3 1.3 0 0 1 14 5.4v6.8a1.3 1.3 0 0 1-1.3 1.3H3.3A1.3 1.3 0 0 1 2 12.2V3.8z"/></svg>`;

export const ICON_UP = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 10.2L8 6l4.2 4.2"/></svg>`;

export const ICON_DOWN = `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 5.8L8 10l4.2-4.2"/></svg>`;

export function starMarkup(filled: boolean, size = 14): string {
	return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;
}
