import { useEffect, useRef, useState } from "react";
import {
  apiErrorMessage,
  visitApi,
  type VisitDetail,
  type VisitReportInput,
  type TaskResolutionInput,
} from "./api";
import { fromChileFormParts, toChileFormParts } from "./visitDateTime";
import "./VisitGuide.css";

const labels = {
  Completed: "Completada",
  Rescheduled: "Reprogramada",
  Replaced: "Reemplazada",
  ClosedUnfulfilled: "Cerrada sin cumplir",
};
type Choice = keyof typeof labels;
type Draft = {
  status: Choice | "";
  reason: string;
  title: string;
  when: string;
};
const blank: Draft = { status: "", reason: "", title: "", when: "" };
const fields = [
  [
    "summary",
    "Resultado",
    "¿Qué resultado obtuvo el cliente?",
    4000,
    "Resumen de cierre",
  ],
  [
    "activitiesPerformed",
    "Actividades",
    "¿Qué realizaron durante la visita?",
    8000,
    "Actividades de cierre",
  ],
  ["needs", "Necesidad", "¿Qué necesidad detectaste?", 8000],
  ["agreements", "Acuerdos", "¿Qué acordaron?", 8000],
  ["nextSteps", "Próximo paso", "¿Qué harán después?", 4000],
  ["observations", "Observaciones", "¿Hay algo más que registrar?", 4000],
] as const;

function dueAt(when: string) {
  if (!when) return null;
  const [date, time] = when.split("T");
  const iso = fromChileFormParts(date, time);
  const shown = toChileFormParts(iso);
  return shown.date === date && shown.time === time ? iso : null;
}
function missing(item: Draft, now: number) {
  if (!item.status) return "Elige el resultado de esta tarea.";
  if (item.status === "Completed") return "";
  if (!item.reason.trim()) return "Explica el motivo para continuar.";
  if (item.status === "Replaced" && !item.title.trim())
    return "Escribe la nueva tarea.";
  if (item.status === "Rescheduled") {
    const iso = dueAt(item.when);
    if (!iso || Date.parse(iso) <= now)
      return "Elige una fecha y hora futuras de Santiago.";
  }
  return "";
}

type Props = {
  detail: VisitDetail;
  initialReport?: VisitReportInput;
  onClosed: (detail: VisitDetail) => void;
  onCancel: () => void;
  onBusy?: (busy: boolean) => void;
  onDirty?: () => void;
};
export default function VisitClosurePanel({
  detail,
  initialReport,
  onClosed,
  onCancel,
  onBusy,
  onDirty,
}: Props) {
  const [step, setStep] = useState(0);
  const [report, setReport] = useState<VisitReportInput>(
    () =>
      Object.fromEntries(
        fields.map(([key]) => [
          key,
          (initialReport ?? detail.report)?.[key] ?? "",
        ]),
      ) as VisitReportInput,
  );
  const [drafts, setDrafts] = useState<Record<number, Draft>>(() =>
    Object.fromEntries(
      detail.tasks.map((t) => [
        t.id,
        {
          ...blank,
          status: t.status === 2 || t.status === "Completed" ? "Completed" : "",
        },
      ]),
    ),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [key] = useState(
    () =>
      globalThis.crypto?.randomUUID?.() ||
      "close-" + detail.id + "-" + Date.now(),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.closest(".visit-detail-scroll")?.scrollTo?.(0, 0);
  }, [step]);
  const validReport = Boolean(
    report.summary.trim() && report.activitiesPerformed.trim(),
  );
  const ready = detail.tasks.every((t) => !missing(drafts[t.id], now));
  function changeStep(next: number) {
    setConfirmed(false);
    setError("");
    setNow(Date.now());
    setStep(next);
  }
  function update(id: number, change: Partial<Draft>) {
    setNow(Date.now());
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...change },
    }));
  }
  async function submit() {
    if (lock.current || !confirmed || !validReport) return;
    const resolutions: TaskResolutionInput[] = [];
    if (!closed)
      for (const task of detail.tasks) {
        const item = drafts[task.id];
        if (!item.status || missing(item, Date.now())) {
          changeStep(1);
          return;
        }
        resolutions.push({
          taskId: task.id,
          version: task.version,
          status: item.status,
          justification:
            item.status === "Completed" ? null : item.reason.trim(),
          followUpDueAt:
            item.status === "Rescheduled" ? dueAt(item.when) : null,
          followUpTitle: item.status === "Replaced" ? item.title.trim() : null,
        });
      }
    lock.current = true;
    setBusy(true);
    onBusy?.(true);
    setError("");
    let saved = closed;
    try {
      if (!saved) {
        await visitApi.close(
          detail.id,
          { ...report, resolutions, newTasks: [] },
          key,
        );
        saved = true;
        setClosed(true);
      }
      onClosed(await visitApi.getDetail(detail.id));
    } catch (e) {
      setError(
        saved
          ? "La visita se cerró. Vuelve a cargar el detalle para ver el informe."
          : apiErrorMessage(e),
      );
    } finally {
      lock.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  const field = ([
    name,
    ,
    prompt,
    maxLength,
    aria,
  ]: (typeof fields)[number]) => (
    <label key={name}>
      <span>{prompt}</span>
      <textarea
        aria-label={aria}
        required={!!aria}
        value={report[name]}
        maxLength={maxLength}
        onChange={(e) => setReport({ ...report, [name]: e.target.value })}
      />
    </label>
  );
  return (
    <section
      className="closure-panel"
      aria-labelledby="closure-title"
      onChangeCapture={onDirty}
    >
      <div className="closure-heading">
        <h3 id="closure-title" tabIndex={-1} ref={heading}>
          Cerrar visita
        </h3>
        <span>Paso {step + 1} de 3</span>
      </div>
      <ol className="closure-steps">
        {["Informe", "Tareas", "Confirmación"].map((text, i) => (
          <li
            key={text}
            aria-current={step === i ? "step" : undefined}
            className={i <= step ? "active" : ""}
          >
            {text}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <div className="closure-fields">
          <p>
            Completa los dos campos obligatorios. Podrás revisarlos antes de
            cerrar.
          </p>
          {fields.slice(0, 2).map(field)}
          <details
            open={fields.slice(2).some(([name]) => report[name].length > 0)}
          >
            <summary>Necesidades, acuerdos y otros detalles (opcional)</summary>
            <div className="closure-report-grid">
              {fields.slice(2).map(field)}
            </div>
          </details>
        </div>
      )}
      {step === 1 && (
        <div className="closure-task-list">
          <p>
            {detail.tasks.length
              ? "Indica qué pasó con cada tarea. Revisa las que ya figuran como completadas."
              : "Esta visita no tiene tareas. Continúa para revisar el informe."}
          </p>
          {detail.tasks.map((task) => {
            const item = drafts[task.id];
            return (
              <article key={task.id}>
                <strong>{task.title}</strong>
                <label>
                  Resultado
                  <select
                    aria-label={"Resolución de " + task.title}
                    value={item.status}
                    onChange={(e) =>
                      update(task.id, {
                        ...blank,
                        status: e.target.value as Choice,
                      })
                    }
                  >
                    <option value="" disabled>
                      Elige un resultado
                    </option>
                    {Object.entries(labels).map(([key, value]) => (
                      <option key={key} value={key}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                {item.status && item.status !== "Completed" && (
                  <label>
                    Motivo
                    <textarea
                      aria-label={"Justificación de " + task.title}
                      maxLength={2000}
                      value={item.reason}
                      onChange={(e) =>
                        update(task.id, { reason: e.target.value })
                      }
                    />
                  </label>
                )}
                {item.status === "Replaced" && (
                  <label>
                    Nueva tarea
                    <input
                      aria-label={"Nueva tarea para " + task.title}
                      maxLength={500}
                      value={item.title}
                      onChange={(e) =>
                        update(task.id, { title: e.target.value })
                      }
                    />
                  </label>
                )}
                {item.status === "Rescheduled" && (
                  <label>
                    Nueva fecha y hora de Santiago
                    <input
                      aria-label={"Nueva fecha de " + task.title}
                      type="datetime-local"
                      value={item.when}
                      onChange={(e) =>
                        update(task.id, { when: e.target.value })
                      }
                    />
                  </label>
                )}
                {missing(item, now) && <small>{missing(item, now)}</small>}
              </article>
            );
          })}
        </div>
      )}

      {step === 2 && (
        <div className="closure-confirm">
          <h4>Revisa antes de cerrar</h4>
          <dl>
            {fields.map(
              ([name, label]) =>
                report[name].trim() && (
                  <div key={name}>
                    <dt>{label}</dt>
                    <dd>{report[name]}</dd>
                  </div>
                ),
            )}
            {detail.tasks.map((task) => {
              const item = drafts[task.id];
              return (
                <div key={task.id}>
                  <dt>{task.title}</dt>
                  <dd>
                    {item.status && labels[item.status]}
                    {item.reason && " · " + item.reason}
                    {item.title && " · " + item.title}
                    {item.when &&
                      " · " + item.when.replace("T", " ") + " (Santiago)"}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p>Al cerrar, el informe quedará disponible solo para consulta.</p>
          <label className="closure-check">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || closed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Confirmo que la información corresponde a la visita realizada.
          </label>
        </div>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="closure-actions">
        {!closed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (step ? changeStep(step - 1) : onCancel)}
          >
            {step ? "Atrás" : "Volver al detalle"}
          </button>
        )}
        {step < 2 ? (
          <button
            key="next"
            type="button"
            className="primary"
            disabled={step === 0 ? !validReport : !ready}
            onClick={() => changeStep(step + 1)}
          >
            Continuar
          </button>
        ) : (
          <button
            key="submit"
            type="button"
            className="primary"
            disabled={busy || !confirmed}
            onClick={submit}
          >
            {busy
              ? "Procesando…"
              : closed
                ? "Volver a cargar el detalle"
                : "Cerrar visita definitivamente"}
          </button>
        )}
      </div>
    </section>
  );
}
