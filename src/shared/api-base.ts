/** API 基址解析：将根绝对路径端点解析到页面实际 base 之下，兼容带路径前缀的反向代理。 */
function pageBaseHref(): string | undefined {
	const doc = (globalThis as unknown as { document?: { baseURI?: unknown } }).document;
	if (typeof doc === "undefined" || doc === null) return undefined;
	const raw = doc.baseURI;
	if (typeof raw !== "string" || raw === "") return undefined;
	try {
		const url = new URL(raw);
		const lastSlash = url.pathname.lastIndexOf("/");
		const lastSegment = url.pathname.slice(lastSlash + 1);
		if (/\.(html?|php|aspx?|jsp)$/i.test(lastSegment)) {
			url.pathname = url.pathname.slice(0, lastSlash + 1);
		} else if (!url.pathname.endsWith("/")) {
			url.pathname += "/";
		}
		return url.href;
	} catch {
		return undefined;
	}
}

export function resolveApiUrl(path: string): string {
	if (typeof path !== "string" || path.charAt(0) !== "/" || path.charAt(1) === "/") return path;
	const base = pageBaseHref();
	if (base === undefined) return path;
	try {
		return new URL(path.slice(1), base).href;
	} catch {
		return path;
	}
}
