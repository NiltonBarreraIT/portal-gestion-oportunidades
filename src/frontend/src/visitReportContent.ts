import type { VisitAttachment, VisitDetail } from "./api";
import { groupPlanActions } from "./visitPlanActions";

const resolutionLabel: Record<string, string> = {
  Completed: "Completada", Rescheduled: "Reprogramada", Replaced: "Reemplazada",
  ClosedUnfulfilled: "Cerrada sin cumplir", 2: "Completada", 3: "Reprogramada",
  4: "Reemplazada", 5: "Cerrada sin cumplir",
};
const chileDate = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium", timeStyle: "short", hourCycle: "h23", timeZone: "America/Santiago",
});
const stamp = (value: string) => chileDate.format(new Date(value));
export const isPhoto = (file: VisitAttachment) => /^image\/(jpeg|png)$/i.test(file.contentType);


type ReportFields = [string, string | null | undefined][];

export function visitReportContent(detail: VisitDetail) {
  const references = new Map(detail.attachments.map((file, index) => [file.id, "E" + (index + 1)]));
  const reference = (id?: number | null) => id == null ? "" : references.get(id) ?? "No disponible";
  const metadata: ReportFields = [
    ["Fecha y horario", stamp(detail.startsAt) + " a " + stamp(detail.endsAt)],
    ["Lugar", detail.location],
    ["Contacto del cliente", detail.contact?.fullName],
    ["Vendedor responsable", detail.seller.displayName],
    ["Asistentes", detail.attendees.map(item => item.displayName).join(", ")],
  ];

  const results: ReportFields = [
    ["Resumen", detail.report?.summary],
    ["Actividades realizadas", detail.report?.activitiesPerformed],
    ["Necesidades detectadas", detail.report?.needs],
    ["Acuerdos", detail.report?.agreements],
    ["Próximos pasos", detail.report?.nextSteps],
    ["Observaciones", detail.report?.observations],
  ];

  const tasks = detail.tasks.map(task => [
    task.title,
    resolutionLabel[String(task.status)] || String(task.status),
    [task.resolutionNote, task.followUpTask && ("Seguimiento: " + task.followUpTask.title +
      (task.followUpTask.dueAt ? " · " + stamp(task.followUpTask.dueAt) : ""))].filter(Boolean).join("\n"),
    task.evidenceNotApplicable ? "No aplica" : reference(task.evidenceId),
  ]);
  const plans = Array.from(groupPlanActions(detail.planActions).values(), plan => ({
    name: plan.name,
    rows: plan.actions.map(action => [
      action.title,
      action.resultProgress == null ? "Sin resultado" : action.resultProgress === 0 ? "Pendiente" : action.resultProgress + " %",
      action.comment ?? "",
      reference(action.attachmentId),
    ]),
  }));
  const planning: ReportFields = [["Objetivo", detail.objective], ["Actividades planificadas", detail.plannedActivities]];
  return {
    metadata, results, tasks, plans, planning, reference,
    taskHeaders: ["Tarea", "Estado", "Resultado y seguimiento", "Evidencia"],
    planHeaders: ["Acción", "Avance", "Resultado", "Evidencia"],
  };
}
