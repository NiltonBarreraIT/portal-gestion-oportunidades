import type { VisitAttachment, VisitDetail } from "./api";
import { groupPlanActions } from "./visitPlanActions";

const colors = {
  navy: "#07334d",
  blue: "#0079ad",
  paper: "#edf3f6",
  muted: "#52697a",
  rule: "#d4e1ea",
};
const resolutionLabel: Record<string, string> = {
  Completed: "Completada", Rescheduled: "Reprogramada", Replaced: "Reemplazada",
  ClosedUnfulfilled: "Cerrada sin cumplir", 2: "Completada", 3: "Reprogramada",
  4: "Reemplazada", 5: "Cerrada sin cumplir",
};
const chileDate = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: "America/Santiago",
});
const stamp = (value: string) => chileDate.format(new Date(value));
const isPhoto = (file: VisitAttachment) => /^image\/(jpeg|png)$/i.test(file.contentType);

function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function loadLogo() {
  try {
    const response = await fetch("/its-solutions-logo.png");
    return response.ok ? await dataUrl(await response.blob()) : undefined;
  } catch {
    return undefined;
  }
}

export async function buildVisitReportPdf(
  detail: VisitDetail, loadAttachment?: (id: number) => Promise<Blob>,
): Promise<Blob> {
  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), loadLogo()]);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const left = 17, right = 193, width = right - left, bottom = 275;
  const client = detail.client.tradeName || detail.client.businessName;
  const files = new Map(detail.attachments.map(file => [file.id, file]));
  const linked = new Set<number>();
  const images = new Map<number, Promise<string | undefined>>();
  doc.setProperties({ title: "Informe de visita #" + detail.id, author: "IT Solutions" });
  let y = 0;

  function header() {
    doc.setFillColor(colors.navy);
    doc.rect(0, 0, 210, 16, "F");
    let textX = left;
    if (logo) {
      try {
        const size = doc.getImageProperties(logo);
        const scale = Math.min(22 / size.width, 10 / size.height);
        doc.setFillColor("#ffffff");
        doc.roundedRect(left, 2, 25, 12, 1, 1, "F");
        doc.addImage(logo, "PNG", left + (25 - size.width * scale) / 2,
          2 + (12 - size.height * scale) / 2, size.width * scale, size.height * scale, "its-logo");
        textX += 29;
      } catch { /* The company name remains available if the logo cannot be decoded. */ }
    }
    doc.setTextColor("#ffffff").setFont("helvetica", "bold").setFontSize(10);
    doc.text("IT Solutions", textX, 10);
    doc.setFont("helvetica", "normal");
    doc.text("Visita #" + detail.id, right, 10, { align: "right" });
    y = 25;
  }

  function ensure(height: number) {
    if (y + height > bottom) {
      doc.addPage();
      header();
    }
  }

  function write(text: string, { size = 10, bold = false, color = colors.navy } = {}) {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    const lines: string[] = doc.splitTextToSize(text, width);
    const lineHeight = size * 0.43;
    for (const line of lines) {
      ensure(lineHeight);
      doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
      doc.text(line, left, y + lineHeight * 0.74);
      y += lineHeight;
    }
    y += 2;
  }

  function section(title: string) {
    ensure(20);
    y += 3;
    doc.setFillColor(colors.paper);
    doc.rect(left, y, width, 9, "F");
    doc.setFillColor(colors.blue);
    doc.rect(left, y, 1, 9, "F");
    y += 2;
    write(title, { size: 12, bold: true });
    y += 4;
  }

  function field(label: string, value?: string | null) {
    if (!value?.trim()) return;
    ensure(13);
    write(label, { size: 9, bold: true, color: colors.muted });
    write(value);
  }

  async function evidence(file: VisitAttachment, context?: string) {
    if (!isPhoto(file)) {
      field("Documento adjunto", file.originalName);
      return;
    }
    if (!images.has(file.id)) {
      images.set(file.id, loadAttachment
        ? loadAttachment(file.id).then(dataUrl).catch(() => undefined)
        : Promise.resolve(undefined));
    }
    const source = await images.get(file.id);
    if (source) {
      try {
        const size = doc.getImageProperties(source);
        const scale = Math.min(width / size.width, 105 / size.height);
        const imageWidth = size.width * scale, imageHeight = size.height * scale;
        ensure(imageHeight + 18);
        if (context) write("Evidencia de " + context, { size: 9, bold: true, color: colors.blue });
        ensure(imageHeight + 9);
        doc.addImage(source, size.fileType, left + (width - imageWidth) / 2,
          y, imageWidth, imageHeight, "evidence-" + file.id, "FAST");
        y += imageHeight + 3;
        write(file.description || file.originalName, { size: 9, color: colors.muted });
        return;
      } catch { /* Record the missing image in the exported document. */ }
    }
    write("Foto no disponible: " + file.originalName, { size: 9, color: colors.muted });
  }

  async function linkedEvidence(id?: number | null, title?: string) {
    const file = id != null ? files.get(id) : undefined;
    if (!file) return;
    linked.add(file.id);
    await evidence(file, title);
  }

  header();
  write("Informe de visita", { size: 25, bold: true });
  write(client, { size: 17, bold: true, color: colors.blue });
  write(stamp(detail.startsAt) + " a " + stamp(detail.endsAt), { color: colors.muted });
  field("Lugar", detail.location);
  field("Contacto del cliente", detail.contact?.fullName);
  field("Vendedor responsable", detail.seller.displayName);
  field("Asistentes", detail.attendees.map(item => item.displayName).join(", "));

  section("Resultado de la visita");
  field("Resumen", detail.report?.summary);
  field("Actividades realizadas", detail.report?.activitiesPerformed);
  field("Necesidades detectadas", detail.report?.needs);
  field("Acuerdos", detail.report?.agreements);
  field("Próximos pasos", detail.report?.nextSteps);
  field("Observaciones", detail.report?.observations);

  section("Resolución de tareas");
  if (!detail.tasks.length) write("No se registraron tareas.");
  for (const task of detail.tasks) {
    ensure(21);
    write(task.title, { size: 11, bold: true });
    write(resolutionLabel[String(task.status)] || String(task.status), { size: 9, bold: true, color: colors.blue });
    if (task.resolutionNote) write(task.resolutionNote);
    if (task.followUpTask) field("Seguimiento", task.followUpTask.title +
      (task.followUpTask.dueAt ? " · " + stamp(task.followUpTask.dueAt) : ""));
    if (task.evidenceNotApplicable) write("Evidencia: no aplica", { size: 9, color: colors.muted });
    await linkedEvidence(task.evidenceId, task.title);
    y += 2;
  }

  for (const plan of groupPlanActions(detail.planActions).values()) {
    section("Plan de acción");
    write(plan.name, { size: 11, bold: true });
    for (const action of plan.actions) {
      ensure(18);
      write(action.title, { size: 11, bold: true });
      write(action.resultProgress == null ? "Sin resultado en esta visita" :
        action.resultProgress === 0 ? "Pendiente" : action.resultProgress + " % de avance acumulado");
      if (action.comment) write(action.comment);
      await linkedEvidence(action.attachmentId, action.title);
    }
  }

  section("Planificación");
  field("Objetivo", detail.objective);
  field("Actividades planificadas", detail.plannedActivities);

  if (detail.attachments.length) {
    section("Evidencias y documentos");
    for (const file of detail.attachments) {
      field(file.originalName, [file.description, file.uploadedBy.displayName].filter(Boolean).join(" · "));
      if (isPhoto(file) && !linked.has(file.id)) await evidence(file);
    }
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(colors.rule).line(left, 282, right, 282);
    doc.setTextColor(colors.muted).setFont("helvetica", "normal").setFontSize(8);
    doc.text("IT Solutions  |  Informe de visita #" + detail.id, left, 288);
    doc.text("Página " + page + " de " + pages, right, 288, { align: "right" });
  }
  return doc.output("blob");
}

export function downloadVisitReport(blob: Blob, visitId: number) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "informe-visita-" + visitId + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
