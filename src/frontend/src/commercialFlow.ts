import type { Opportunity, VisitDetail } from "./api";
import { validTime24, fromChileFormParts, toChileFormParts } from "./visitDateTime";

export const stageNames = [
  "Detected",
  "Discovery",
  "AwaitingInformation",
  "Evaluation",
  "ReadyToQuote",
  "Postponed",
  "Lost",
];
export function stageNumber(stage: number | string) {
  return typeof stage === "string" && !/^\d+$/.test(stage)
    ? stageNames.indexOf(stage)
    : Number(stage);
}
export const stageOptions = [
  [0, "Detectada"],
  [1, "Levantamiento"],
  [2, "Esperando información"],
  [3, "Evaluación"],
  [4, "Lista para cotizar"],
  [5, "Postergada"],
  [6, "Perdida"],
] as const;
export function opportunityStageLabel(stage: number | string) {
  return stageOptions[stageNumber(stage)]?.[1] ?? String(stage);
}
export const quoteStatuses: Record<string, string> = {
  pending: "Pendiente de envío",
  temporary_error: "Error temporal",
  validation_error: "Error de validación",
  received: "Recibida",
  in_preparation: "En preparación",
  requires_information: "Requiere información",
  issued: "Emitida",
  rejected: "Rechazada",
  cancelled: "Cancelada",
};
export function quoteState(item: Opportunity) {
  return (
    item.quoteStatus ||
    (item.quoteRequestId || item.quoteNumber || item.quoteRequestedAt
      ? "unknown"
      : "")
  );
}
export function quoteLabel(item: Opportunity) {
  const state = quoteState(item);
  return state
    ? quoteStatuses[state] || "Estado por confirmar"
    : "Sin solicitud";
}
export function quoteText(item: Opportunity) {
  return [
    ...new Set(
      [item.title, item.description, item.needs]
        .map((value) => value?.trim())
        .filter(Boolean),
    ),
  ].join("\n\n");
}

export function suggestedFields(detail: VisitDetail) {
  const needs = detail.report?.needs?.trim() || "";
  const next = detail.report?.nextSteps?.trim() || "";
  return {
    title: needs.split(/\r?\n/)[0].slice(0, 200),
    description: needs || detail.report?.summary?.trim() || "",
    nextAction:
      next.slice(0, 500) || "Contactar al cliente para acordar el próximo paso",
  };
}

export function chileInput(value: string) {
  if (!value) return "";
  const { date, time } = toChileFormParts(value);
  return date + "T" + time;
}
export function followUpUtc(value: string) {
  const [date, time] = value.split("T");
  if (!date || !time || !validTime24(time)) return null;
  const iso = fromChileFormParts(date, time);
  return chileInput(iso) === value ? iso : null;
}
