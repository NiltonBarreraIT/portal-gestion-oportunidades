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
  const references = new Map(detail.attachments.map((file, index) => [file.id, "E" + (index + 1)]));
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
    doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(colors.navy);
    doc.text(title, left + 4, y + 4);
    y += 7;
    y += 3;
  }

  function table(headers: string[], widths: number[], rows: string[][]) {
    const lineHeight = 4.3;
    const padding = 3;
    function cells(values: string[][], height: number, heading: boolean, alternate = false) {
      let x = left;
      doc.setFillColor(heading ? colors.navy : alternate ? colors.paper : "#ffffff");
      doc.rect(left, y, width, height, "F");
      values.forEach((lines, column) => {
        doc.setFont("helvetica", heading || column === 0 ? "bold" : "normal").setFontSize(9);
        doc.setTextColor(heading ? "#ffffff" : colors.navy);
        doc.text(lines, x + padding, y + padding + 2.8, { lineHeightFactor: lineHeight / (9 * 25.4 / 72) });
        x += widths[column];
      });
      y += height;
      doc.setDrawColor(colors.rule).line(left, y, right, y);
    }
    const repeatHeader = () => cells(headers.map(label => [label]), 9, true);
    ensure(21);
    repeatHeader();
    rows.forEach((row, index) => {
      const lines = row.map((value, column) => {
        doc.setFont("helvetica", column === 0 ? "bold" : "normal").setFontSize(9);
        return doc.splitTextToSize(value || "—", widths[column] - 2 * padding) as string[];
      });
      const count = Math.max(...lines.map(cell => cell.length));
      for (let start = 0; start < count;) {
        const remaining = Math.floor((bottom - y - 2 * padding) / lineHeight);
        const maximum = Math.floor((bottom - 25 - 9 - 2 * padding) / lineHeight);
        if (remaining < 1 || (start === 0 && count > remaining && count <= maximum)) {
          doc.addPage();
          header();
          repeatHeader();
          continue;
        }
        const length = Math.min(remaining, count - start);
        cells(lines.map(cell => cell.slice(start, start + length)), length * lineHeight + 2 * padding,
          false, index % 2 === 1);
        start += length;
      }
    });
    y += 3;
  }

  function fields(rows: [string, string | null | undefined][]) {
    const populated = rows.filter((row): row is [string, string] => Boolean(row[1]?.trim()));
    if (populated.length) table(["Campo", "Detalle"], [47, 129], populated);
  }

  function attachmentCaption(file: VisitAttachment) {
    write(reference(file.id) + " · " + file.originalName, { size: 11, bold: true, color: colors.blue });
    write([file.description, "Adjuntado por " + file.uploadedBy.displayName].filter(Boolean).join(" · "),
      { size: 9, color: colors.muted });
  }

  async function evidence(file: VisitAttachment) {
    if (!images.has(file.id)) {
      images.set(file.id, loadAttachment
        ? loadAttachment(file.id).then(dataUrl).catch(() => undefined)
        : Promise.resolve(undefined));
    }
    const source = await images.get(file.id);
    if (source) {
      try {
        const size = doc.getImageProperties(source);
        const scale = Math.min(width / size.width, 85 / size.height);
        const imageWidth = size.width * scale, imageHeight = size.height * scale;
        ensure(imageHeight + 25);
        attachmentCaption(file);
        ensure(imageHeight + 3);
        doc.addImage(source, size.fileType, left + (width - imageWidth) / 2,
          y, imageWidth, imageHeight, "evidence-" + file.id, "FAST");
        y += imageHeight + 3;

        return;
      } catch { /* Record the missing image in the exported document. */ }
    }
    attachmentCaption(file);
    write("No se pudo incorporar la foto.", { size: 9, color: colors.muted });
  }

  function reference(id?: number | null) {
    return id == null ? "" : references.get(id) ?? "No disponible";
  }

  header();
  write("Informe de visita", { size: 25, bold: true });
  write(client, { size: 17, bold: true, color: colors.blue });
  fields([
    ["Fecha y horario", stamp(detail.startsAt) + " a " + stamp(detail.endsAt)],
    ["Lugar", detail.location],
    ["Contacto del cliente", detail.contact?.fullName],
    ["Vendedor responsable", detail.seller.displayName],
    ["Asistentes", detail.attendees.map(item => item.displayName).join(", ")],
  ]);

  section("Resultado de la visita");
  fields([
    ["Resumen", detail.report?.summary],
    ["Actividades realizadas", detail.report?.activitiesPerformed],
    ["Necesidades detectadas", detail.report?.needs],
    ["Acuerdos", detail.report?.agreements],
    ["Próximos pasos", detail.report?.nextSteps],
    ["Observaciones", detail.report?.observations],
  ]);

  section("Resolución de tareas");
  if (!detail.tasks.length) write("No se registraron tareas.");
  else table(["Tarea", "Estado", "Resultado y seguimiento", "Evidencia"], [53, 30, 69, 24],
    detail.tasks.map(task => [
      task.title,
      resolutionLabel[String(task.status)] || String(task.status),
      [task.resolutionNote, task.followUpTask && ("Seguimiento: " + task.followUpTask.title +
        (task.followUpTask.dueAt ? " · " + stamp(task.followUpTask.dueAt) : ""))].filter(Boolean).join("\n"),
      task.evidenceNotApplicable ? "No aplica" : reference(task.evidenceId),
    ]));

  for (const plan of groupPlanActions(detail.planActions).values()) {
    section("Plan de acción");
    write(plan.name, { size: 11, bold: true });
    table(["Acción", "Avance", "Resultado", "Evidencia"], [53, 30, 69, 24], plan.actions.map(action => [
      action.title,
      action.resultProgress == null ? "Sin resultado" : action.resultProgress === 0 ? "Pendiente" : action.resultProgress + " %",
      action.comment ?? "",
      reference(action.attachmentId),
    ]));
  }

  section("Planificación");
  fields([["Objetivo", detail.objective], ["Actividades planificadas", detail.plannedActivities]]);

  if (detail.attachments.length) {
    section("Evidencias y documentos");
    for (const file of detail.attachments) {
      ensure(25);
      if (isPhoto(file)) await evidence(file);
      else attachmentCaption(file);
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
