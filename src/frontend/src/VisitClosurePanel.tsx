import type { VisitAttachment } from "./api";
import { DateTime24 } from "./Time24";
import { useEffect, useRef, useState } from "react";
import {
  apiErrorMessage,
  visitApi,
  type VisitDetail,
  type VisitReportInput,
  type TaskResolutionInput,
} from "./api";
import { validTime24, fromChileFormParts, toChileFormParts } from "./visitDateTime";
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
  evidenceId: number | null;
  evidenceNotApplicable: boolean;
  title: string;
  when: string;
};
const blank: Draft = { status: "", reason: "", evidenceId: null, evidenceNotApplicable: false, title: "", when: "" };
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
  if (!date || !time || !validTime24(time)) return null;
  const iso = fromChileFormParts(date, time);
  const shown = toChileFormParts(iso);
  return shown.date === date && shown.time === time ? iso : null;
}
function missing(item: Draft, now: number) {
  if (!item.status) return "Elige el resultado de esta tarea.";

  if (!item.reason.trim()) return "Describe el resultado o el motivo.";
  if (!item.evidenceId && !item.evidenceNotApplicable) return "Vincula una evidencia o marca No aplica.";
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
  onEvidenceUploaded?: (file: VisitAttachment) => void;
};
export default function VisitClosurePanel({
  detail,
  initialReport,
  onClosed,
  onCancel,
  onBusy,
  onDirty,
  onEvidenceUploaded,
}: Props) {
  const [files, setFiles] = useState(detail.attachments);
  const [uploading, setUploading] = useState<number>();
  const [uploadError, setUploadError] = useState("");
  async function upload(taskId: number, file: File) {
    setUploading(taskId);
    setUploadError("");
    onBusy?.(true);
    try {
      const saved = await visitApi.uploadAttachment(detail.id, file, "");
      setFiles(current => [...current, saved]);
      onEvidenceUploaded?.(saved);
      update(taskId, { evidenceId: saved.id, evidenceNotApplicable: false });
      onDirty?.();
    } catch (error) {
      setUploadError(apiErrorMessage(error));
    } finally {
      setUploading(undefined);
      onBusy?.(false);
    }
  }
  const [step, setStep] = useState(0);
  const pending=(detail.planActions??[]).filter(a=>a.progress<100 && a.state!=="cancelled");
  const [outcomes,setOutcomes]=useState(()=>Object.fromEntries(pending.map(a=>[a.assignmentId,{
    status:"",percent:String(Math.max(1,a.progress)),comment:"",attachment:""
  }])));
  const actionResults=pending.map(a=>{
    const item=outcomes[a.assignmentId];
    return {assignmentId:a.assignmentId,comment:item.comment.trim(),
      progress:item.status==="completed"?100:item.status==="partial"?Number(item.percent):0,
      attachmentId:item.attachment?Number(item.attachment):undefined};
  });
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
  const ready = detail.tasks.every((t) => !missing(drafts[t.id], now)) && pending.every(a=>{
    const item=outcomes[a.assignmentId];
    return item.status && item.comment.trim() && (item.status!=="partial" ||
      (Number.isInteger(Number(item.percent)) && Number(item.percent)>=Math.max(1,a.progress) && Number(item.percent)<100));
  });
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
          justification: item.reason.trim(),
          evidenceId: item.evidenceId,
          evidenceNotApplicable: item.evidenceNotApplicable,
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
          { ...report, resolutions, newTasks: [], ...(actionResults.length?{actionResults}:{}) },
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
          <p className="closure-outcome-intro">
            Registra aquí qué ocurrió con las acciones durante la visita. Indica el avance acumulado y deja un comentario para cada resultado.
          </p>
          {pending.map(a=>{
            const item=outcomes[a.assignmentId];
            const updateResult=(patch:Partial<typeof item>)=>setOutcomes(current=>({
              ...current,[a.assignmentId]:{...current[a.assignmentId],...patch}
            }));
            return <article key={a.assignmentId}>
              <small>Plan de acción · {a.planName} · Avance actual {a.progress} %</small>
              <h4>{a.title}</h4><p>{a.deliverable}</p>
              <label>Resultado de {a.title}
                <select aria-label={"Resultado de "+a.title} value={item.status} onChange={e=>updateResult({status:e.target.value})}>
                  <option value="">Selecciona el resultado</option>
                  <option value="pending">Pendiente · conservar avance</option>
                  <option value="partial">Cumplimiento parcial</option>
                  <option value="completed">Enviar a revisión · 100 %</option>
                </select>
              </label>
              {item.status==="partial"&&<label>Avance acumulado (%)
                <input type="number" min={Math.max(1,a.progress)} max={99} value={item.percent} onChange={e=>updateResult({percent:e.target.value})}/>
              </label>}
              <label>Comentario de {a.title}
                <textarea maxLength={3000} value={item.comment} onChange={e=>updateResult({comment:e.target.value})}/>
              </label>
              {!!files.length&&<label>Evidencia de la visita (opcional)
                <select value={item.attachment} onChange={e=>updateResult({attachment:e.target.value})}>
                  <option value="">Sin evidencia vinculada</option>
                  {files.map(file=><option key={file.id} value={file.id}>{file.originalName}</option>)}
                </select>
              </label>}
            </article>
          })}
          {!detail.tasks.length&&!pending.length&&<p>Esta visita no tiene acciones pendientes. Continúa para revisar el informe.</p>}
          {detail.tasks.map((task, index) => {
            const item = drafts[task.id];
            return (
              <article key={task.id}>
                <details name="closure-task" open={index === 0}>
                  <summary>
                    <strong>{task.title}</strong>
                    <span>{item.status ? labels[item.status] : "Sin resultado"} · {
                      item.evidenceNotApplicable ? "Evidencia no aplica" :
                        item.evidenceId ? "Evidencia vinculada" : "Sin evidencia"
                    }</span>
                  </summary>
                  <div className="closure-task-fields">
                <label>
                  Resultado
                  <select
                    aria-label={"Resolución de " + task.title}
                    value={item.status}
                    onChange={(e) =>
                      update(task.id, {
                        title: "", when: "",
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
                {item.status && (
                  <label>
                    {item.status === "Completed" ? "¿Qué se logró?" : "Motivo"}
                    <textarea
                      aria-label={(item.status === "Completed" ? "Resultado de " : "Justificación de ") + task.title}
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
                  <DateTime24
                    label={"Nueva fecha de " + task.title}
                    value={item.when}
                    onValue={(when) => update(task.id, { when })}
                  />
                )}
                {item.status && (
                  <fieldset className="task-evidence" disabled={uploading != null}>
                    <legend>Evidencia</legend>
                    <label className="task-evidence-exempt">
                      <input type="checkbox" checked={item.evidenceNotApplicable}
                        aria-label={"Evidencia no aplica para " + task.title}
                        onChange={e => update(task.id, { evidenceNotApplicable: e.target.checked, evidenceId: null })} />
                      No aplica
                    </label>
                    {!item.evidenceNotApplicable && (
                      <div className="task-evidence-controls">
                        <label>
                          Vincular archivo
                          <select aria-label={"Evidencia de " + task.title} value={item.evidenceId ?? ""}
                            onChange={e => update(task.id, { evidenceId: Number(e.target.value) || null })}>
                            <option value="">Selecciona una evidencia</option>
                            {files.map(file => <option key={file.id} value={file.id}>{file.originalName}</option>)}
                          </select>
                        </label>
                        {detail.capabilities.canUploadAttachment && (
                          <label>
                            Subir archivo
                            <input type="file" accept="image/jpeg,image/png,application/pdf"
                              aria-label={"Subir evidencia para " + task.title}
                              onChange={e => {
                                const file = e.currentTarget.files?.[0];
                                e.currentTarget.value = "";
                                if (file) void upload(task.id, file);
                              }} />
                          </label>
                        )}
                      </div>
                    )}
                  </fieldset>
                )}
                {missing(item, now) && <small>{missing(item, now)}</small>}
                  </div>
                </details>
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
            {actionResults.map((r,index)=><div key={r.assignmentId}>
              <dt>{pending[index].title}</dt>
              <dd>{r.progress?r.progress+" %":"Pendiente"} · {r.comment}
                {r.attachmentId&&" · "+files.find(file=>file.id===r.attachmentId)?.originalName}</dd>
            </div>)}
            {detail.tasks.map((task) => {
              const item = drafts[task.id];
              return (
                <div key={task.id}>
                  <dt>{task.title}</dt>
                  <dd>
                    {item.status && labels[item.status]}
                    {item.reason && " · " + item.reason}
                    {item.evidenceNotApplicable && <div>Evidencia: no aplica</div>}
                    {item.evidenceId && <div>Evidencia: {files.find(file => file.id === item.evidenceId)?.originalName}</div>}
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
      {uploading != null && <p role="status">Subiendo evidencia…</p>}
      {uploadError && <p role="alert">{uploadError}</p>}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="closure-actions">
        {!closed && (
          <button
            type="button"
            disabled={busy || uploading != null}
            onClick={step ? () => changeStep(step - 1) : onCancel}
          >
            {step ? "Atrás" : "Volver al detalle"}
          </button>
        )}
        {step < 2 ? (
          <button
            key="next"
            type="button"
            className="primary"
            disabled={uploading != null || (step === 0 ? !validReport : !ready)}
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
