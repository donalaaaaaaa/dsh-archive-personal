declare const globalThis: {
	__dshArchiveReactDOM: typeof import("react-dom");
	__dshArchiveReactDOMClient?: { createRoot?: unknown };
};
const RD = globalThis.__dshArchiveReactDOM;
export default RD;
export const { createPortal } = RD;
export const createRoot = globalThis.__dshArchiveReactDOMClient?.createRoot;
