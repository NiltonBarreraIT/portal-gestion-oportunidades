import type { VisitDetail } from "./api";
import { isPhoto } from "./visitReportContent";
import { buildVisitReportPdf } from "./visitReportPdf";

export type ReportWorkerInput = { detail: VisitDetail; photos: Map<number, Blob> };
export type ReportWorkerResult = { pdf: Blob } | { error: true };

export async function prepareVisitReport(
  detail: VisitDetail,
  loadAttachment: (id: number) => Promise<Blob>,
): Promise<Blob> {
  if (typeof Worker === "undefined") return buildVisitReportPdf(detail, loadAttachment);

  const entries = await Promise.all(detail.attachments.filter(isPhoto).map(async file => {
    try {
      return [file.id, await loadAttachment(file.id)] as const;
    } catch {
      return undefined;
    }
  }));
  const photos = new Map(entries.filter(entry => entry !== undefined));

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./visitReport.worker.ts", import.meta.url), { type: "module" });
    const finish = (result: ReportWorkerResult) => {
      window.clearTimeout(timeout);
      worker.terminate();
      if ("pdf" in result) resolve(result.pdf);
      else reject(new Error("Visit report generation failed."));
    };
    const timeout = window.setTimeout(() => finish({ error: true }), 60000);
    worker.onmessage = (event: MessageEvent<ReportWorkerResult>) => finish(event.data);
    worker.onerror = () => finish({ error: true });
    worker.onmessageerror = () => finish({ error: true });
    try {
      worker.postMessage({ detail, photos } satisfies ReportWorkerInput);
    } catch {
      finish({ error: true });
    }
  });
}
