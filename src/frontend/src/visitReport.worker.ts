import type { ReportWorkerInput, ReportWorkerResult } from "./visitReportExport";
import { buildVisitReportPdf } from "./visitReportPdf";

self.onmessage = async (event: MessageEvent<ReportWorkerInput>) => {
  const { detail, photos } = event.data;
  try {
    const pdf = await buildVisitReportPdf(detail, async id => {
      const photo = photos.get(id);
      if (!photo) throw new Error("Missing report photo.");
      return photo;
    });
    self.postMessage({ pdf } satisfies ReportWorkerResult);
  } catch {
    self.postMessage({ error: true } satisfies ReportWorkerResult);
  }
};
