import type { VisitCapabilities } from "./api";

export const visitStates = [
  ["Draft", "Borrador", "La planificación todavía no se ha enviado."],
  [
    "PendingApproval",
    "Pendiente de aprobación",
    "La solicitud está en revisión. Espera la respuesta antes de realizar la visita.",
  ],
  [
    "ChangesRequested",
    "Con observaciones",
    "La persona que creó la visita debe corregirla y volver a enviarla.",
  ],
  [
    "Rejected",
    "Rechazada",
    "La solicitud fue rechazada. Consulta el motivo de la decisión.",
  ],
  [
    "Approved",
    "Aprobada",
    "Revisa el lugar, el horario y las tareas de preparación.",
  ],
  [
    "InPreparation",
    "En preparación",
    "Revisa las tareas y los asistentes antes de la visita.",
  ],
  [
    "ReportPending",
    "Informe pendiente",
    "La visita terminó. Falta que el vendedor responsable complete el informe.",
  ],
  ["Closed", "Cerrada", "El informe quedó disponible para consulta."],
  [
    "Cancelled",
    "Anulada",
    "La visita no se realizará. Consulta el motivo de la anulación.",
  ],
  [
    "InExecution",
    "En ejecución",
    "La visita está en curso. Revisa el avance de las tareas.",
  ],
] as const;

export function visitState(status: number | string) {
  const row = visitStates.find(
    ([name], i) => name === status || String(i) === String(status),
  );
  return (
    row ?? (["Unknown", "Visita", "Consulta el detalle de la visita."] as const)
  );
}

export function guide(
  status: number | string,
  permissions?: Partial<VisitCapabilities>,
) {
  const [name, label, info] = visitState(status);
  if (name === "ChangesRequested" && permissions?.canEditPlanning)
    return {
      label,
      info: "Revisa la observación, corrige los datos y vuelve a enviar la visita.",
      action: "Corregir",
    };
  if (name === "Draft" && permissions?.canEditPlanning)
    return {
      label,
      info: "Completa los datos y envía la visita para aprobación.",
      action: "Continuar planificación",
    };
  if (name === "PendingApproval" && permissions?.canDecide)
    return {
      label,
      info: "Revisa la solicitud para aprobarla, pedir cambios o rechazarla.",
      action: "Revisar",
    };
  if (
    (name === "Approved" || name === "InPreparation") &&
    permissions?.canStartVisit
  )
    return {
      label,
      info: "Cuando estés con el cliente, registra el inicio de la visita.",
      action: "Iniciar visita",
    };
  if (name === "InExecution" && permissions?.canFinishVisit)
    return {
      label,
      info: "Cuando termine la reunión, finaliza la visita para preparar el informe.",
      action: "Finalizar visita",
    };
  if (name === "ReportPending" && permissions?.canClose)
    return {
      label,
      info: "Agrega las evidencias que necesites antes de cerrar. Podrás revisar el informe y las tareas antes de confirmar.",
      action: "Completar informe",
    };
  return { label, info, action: "Ver visita" };
}
