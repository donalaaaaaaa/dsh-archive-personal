// Modified for DSH Personal Archive. See NOTICE.
import type { Translate, BatchProgress, BatchResult, OrganizeKind } from "./contracts.js";
import { errorCode } from "./contracts.js";
import { copySessionText } from "./archive-discovery.js";
import { Disclosure, NumberField } from "./plugin-ui.js";
import type { CacheRepairState } from "./cache-rebuild-client.js";
import type { CacheRebuildResult } from "./cache-rebuild-contract.js";
export { organizerZh, organizerEn } from "./i18n.js";

interface OrganizerPanelProps {
	placement?: "feedback" | "tools";
	t: Translate; archived: boolean; busy: boolean; ready: boolean; days: string | number; onDays(value: string): void;
	count: number; onPreview(): void; progress?: BatchProgress | null; result?: (BatchResult & { kind?: OrganizeKind }) | null;
	onRetry(): void; undoCount: number; onUndo(): void; onReload(): void;
	orphanCount?: number; orphanSizeBytes?: number; orphanCleaning?: boolean; onCleanOrphans?(): void;
	cacheCount?: number; cacheRepair?: CacheRepairState; onRebuildCaches?(): void; onRetryCaches?(): void; onReloadCaches?(): void; onDismissCaches?(): void;
}

function formatBytes(bytes?: number): string {
	if (!bytes || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function createOrganizerPanel(React: typeof import("react"), Button?: import("react").ComponentType<Record<string, unknown>>) {
	const h = React.createElement;
	const textButton = (label: string, props: { disabled?: boolean; onClick(): void }) => {
		const Control = Button ?? ((p: { disabled?: boolean; onClick?: () => void; children?: import("react").ReactNode }) => h("button", { type: "button", disabled: p.disabled, onClick: p.onClick }, p.children));
		return h(Control, { variant: "outline", size: "sm", ...props }, label);
	};

	function FailureDetails({ title, failures, separator, cacheTranslate }: { title: string; failures: CacheRebuildResult["failures"]; separator: string; cacheTranslate?: Translate }) {
		const [open, setOpen] = React.useState(false);
		const [copyStatus, setCopyStatus] = React.useState<{ message: string; failed?: boolean } | null>(null);
		const lines = failures.map((f) => f.sessionId + separator + (f.stage && cacheTranslate ? cacheTranslate(`organizer.cacheFailure.${f.stage}`) + separator : "") + f.message);
		const list = h("ul", { style: cacheTranslate ? { overflowWrap: "anywhere", userSelect: "text" } : undefined }, failures.map((f, i) => h("li", { key: f.sessionId }, lines[i])));
		const copy = cacheTranslate && textButton(cacheTranslate("organizer.cacheCopyFailures"), {
			onClick: async () => {
				try { await copySessionText(lines.join("\n")); setCopyStatus({ message: cacheTranslate("organizer.cacheCopied") }); }
				catch (error) { setCopyStatus({ message: cacheTranslate(String(errorCode(error) ?? "copy.denied")), failed: true }); }
			},
		});
		return h(Disclosure, { title, open, onToggle: () => setOpen((v) => !v) }, list, copy, copyStatus && h("p", { role: copyStatus.failed ? "alert" : "status" }, copyStatus.message));
	}

	return function OrganizerPanel({
		placement, t, archived, busy, ready, days, onDays, count, onPreview, progress, result, onRetry, undoCount, onUndo, onReload,
		orphanCount = 0, orphanSizeBytes = 0, orphanCleaning = false, onCleanOrphans,
		cacheCount = 0, cacheRepair, onRebuildCaches, onRetryCaches, onReloadCaches, onDismissCaches,
	}: OrganizerPanelProps) {
		const showTools = placement !== "feedback";
		const showFeedback = placement !== "tools";
		const hasDiagnostics = orphanCount > 0 || cacheCount > 0;
		return h(React.Fragment, null,
			showTools && (!archived || !ready || hasDiagnostics) && h("details", { className: "dsham_maintenance" },
				h("summary", null, t("organizer.tools"), hasDiagnostics && h("span", null, t("organizer.maintenanceAvailable"))),
				(!archived || !ready) && h("div", { className: "dsham_organizer" },
					h("div", { className: "dsham_organizerControls" },
						!ready && textButton(t("organizer.reloadFavorites"), { disabled: busy, onClick: onReload }),
						!archived && h(React.Fragment, null,
							h("label", null, t("organizer.idleDays"), h(NumberField, { min: 1, max: 36500, value: days === "" ? null : Number(days), disabled: busy, "aria-label": t("organizer.idleDays"), onChange: (v) => onDays(v == null ? "" : String(v)) })),
							h("div", { className: "dsham_idlePresets" }, [7, 14, 30, 90].map((preset) => h("button", {
								key: preset, type: "button", className: "dsham_idleChip", "data-active": String(days) === String(preset) || undefined, disabled: busy, onClick: () => onDays(String(preset)),
							}, `${preset}d`))),
							textButton(t("organizer.preview", { n: count }), { disabled: busy || !ready || count === 0, onClick: onPreview }),
						),
					),
					!archived && h("p", null, t("organizer.rules")),
				),
				orphanCount > 0 && h("div", { className: "dsham_organizer" },
					h("div", { className: "dsham_organizerControls" },
						h("strong", null, t("organizer.orphanTitle", { n: orphanCount })),
						onCleanOrphans && textButton(t(orphanCleaning ? "organizer.cleaning" : "organizer.cleanOrphans"), { disabled: busy || orphanCleaning, onClick: onCleanOrphans }),
					),
					h("p", null, t("organizer.orphanDesc", { size: formatBytes(orphanSizeBytes) })),
				),
				cacheCount > 0 && h("div", { className: "dsham_organizer" },
					h("div", { className: "dsham_organizerControls" },
						h("strong", null, t("organizer.cacheTitle", { n: cacheCount })),
						onRebuildCaches && textButton(t(cacheRepair?.busy ? "organizer.cacheRebuilding" : "organizer.cacheRebuild"), { disabled: busy || cacheRepair?.busy, onClick: onRebuildCaches }),
					),
					h("p", null, t("organizer.cacheDesc")),
				),
			),
			showFeedback && orphanCleaning && h("p", { className: "dsham_batchFeedback", role: "status" }, t("organizer.cleaning")),
			showFeedback && cacheRepair && (cacheRepair.busy || cacheRepair.result || cacheRepair.progress || cacheRepair.error || cacheRepair.refreshError) && h("section", { className: "dsham_batchFeedback", "aria-label": t("organizer.cacheRebuild") },
				cacheRepair.busy && !cacheRepair.progress && h("p", { role: "status" }, t("organizer.cacheRebuilding")),
				cacheRepair.progress && h("div", { role: "status" }, h("progress", { "aria-label": t("organizer.cacheRebuild"), value: cacheRepair.progress.done, max: Math.max(1, cacheRepair.progress.total) }), t("organizer.progressCount", cacheRepair.progress)),
				cacheRepair.result && h("div", { role: "status" },
					h("p", null, t("organizer.result", { succeeded: cacheRepair.result.rebuiltSessionIds.length, skipped: cacheRepair.result.skippedSessionIds.length, failed: cacheRepair.result.failures.length })),
					!!cacheRepair.result.missingSourceSessionIds?.length && h("p", null, t("organizer.cacheMissing", { n: cacheRepair.result.missingSourceSessionIds.length })),
					cacheRepair.result.failures.length > 0 && h(FailureDetails, { title: t("organizer.failureDetails"), failures: cacheRepair.result.failures, separator: t("common.separator"), cacheTranslate: t }),
					cacheRepair.result.failures.length > 0 && onRetryCaches && textButton(t("organizer.cacheRetry", { n: cacheRepair.result.failures.length }), { disabled: busy || cacheRepair.busy, onClick: onRetryCaches }),
				),
				cacheRepair.error && h("p", { role: "alert" }, t("organizer.cacheError", { detail: cacheRepair.error })),
				cacheRepair.refreshError && h("p", { role: "alert" }, t("organizer.refreshError", { detail: cacheRepair.refreshError })),
				h("div", { className: "dsham_organizerControls" },
					onReloadCaches && textButton(t("organizer.cacheCheck"), { disabled: busy || cacheRepair.busy, onClick: onReloadCaches }),
					onDismissCaches && textButton(t("organizer.dismiss"), { disabled: busy || cacheRepair.busy, onClick: onDismissCaches }),
				),
			),
			showFeedback && (progress || result || undoCount > 0) && h("section", { className: "dsham_batchFeedback", "aria-label": t("organizer.feedback") },
				progress && h("div", { role: "status", "aria-live": "polite" }, h("progress", { value: progress.done, max: Math.max(1, progress.total), "aria-label": t("organizer.progress") }), t("organizer.progressCount", { done: progress.done, total: progress.total })),
				result && h("div", { role: "status" },
					h("div", { className: "dsham_resultLine" }, h("strong", null, t(`organizer.${result.kind ?? "archive"}Result`)), h("p", null, t("organizer.result", { succeeded: result.succeeded.length, skipped: result.skipped.length, failed: result.failures.length }))),
					result.failures.length > 0 && h(FailureDetails, { title: t("organizer.failureDetails"), failures: result.failures, separator: t("common.separator") }),
					result.refreshError && h("p", { role: "alert" }, t("organizer.refreshError", { detail: result.refreshError })),
					result.remaining.length > 0 && textButton(t("organizer.retry", { n: result.remaining.length }), { disabled: busy, onClick: onRetry }),
				),
				undoCount > 0 && h("div", { className: "dsham_organizerControls" }, textButton(t("organizer.undo", { n: undoCount }), { disabled: busy, onClick: onUndo }), h("p", null, t("organizer.undoHint"))),
			),
		);
	};
}
