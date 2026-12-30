/**
 * 极薄宿主挂载桥（~25 行）：只负责把 DSH 的 React 插槽容器交给零框架 GPU 合成工作台接管，
 * 挂载后内部交互完全脱离 React 渲染树。
 */
import type * as ReactNS from "react";
import type { ArchiveProps } from "./types.js";
import { mountArchiveWorkbench, type WorkbenchInstance } from "../ui/workbench.js";

export function createWorkbenchSlotBridge(react: typeof ReactNS) {
	const h = react.createElement;
	return function ArchiveWorkbenchMount(props: ArchiveProps & { fromSidebar?: boolean }) {
		const hostRef = react.useRef<HTMLDivElement | null>(null);
		const instRef = react.useRef<WorkbenchInstance | null>(null);

		react.useEffect(() => {
			const el = hostRef.current;
			if (!el) return;
			const inst = mountArchiveWorkbench(el, props);
			instRef.current = inst;
			return () => {
				instRef.current = null;
				inst.destroy();
			};
		}, []);

		react.useEffect(() => {
			instRef.current?.update(props);
		}, [props]);

		return h("div", {
			ref: hostRef,
			className: "dsham_settings",
			style: { width: "100%", height: "100%", minWidth: 0, display: "flex", flexDirection: "column" },
		});
	};
}
