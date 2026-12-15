import { DateTime24 } from "./Time24";
import { chileStamp } from "./visitDateTime";
import {
  chileInput,
  followUpUtc,
  stageNumber,
  quoteState,
  quoteLabel,
  quoteText,
} from "./commercialFlow";
import "./CommercialFlow.css";
import { useEffect, useState, useRef } from "react";
import {
  apiErrorMessage,
  opportunityApi,
  visitApi,
  type Opportunity,
} from "./api";
import { buildVisitReportPdf } from "./visitReportPdf";
import AttachmentPreview from "./AttachmentPreview";
import { canPreviewAttachment } from "./attachmentPreviewSupport";

const priority: Record<string, string> = {
  0: "Baja",
  1: "Normal",
  2: "Alta",
  Low: "Baja",
  Normal: "Normal",
  High: "Alta",
};
const money = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});
const date = new Intl.DateTimeFormat("es-CL", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});
const stages: Record<string, string> = {
  0: "Detectada",
  1: "Levantamiento",
  2: "Esperando información",
  3: "Evaluación",
  4: "Lista para cotizar",
  5: "Postergada",
  6: "Perdida",
  Detected: "Detectada",
  Discovery: "Levantamiento",
  AwaitingInformation: "Esperando información",
  Evaluation: "Evaluación",
  ReadyToQuote: "Lista para cotizar",
  Postponed: "Postergada",
  Lost: "Perdida",
};
const stageOptions = [
  [0, "Detectada"],
  [1, "Levantamiento"],
  [2, "Esperando información"],
  [3, "Evaluación"],
  [4, "Lista para cotizar"],
  [5, "Postergada"],
  [6, "Perdida"],
] as const;
const localDateTime = chileInput;
const inheritedNextAction = "Definir próximo paso comercial";

const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export default function OpportunityDetail({
  opportunityId,
  onBack,
  onUpdated,
  readOnly = false,
}: {
  opportunityId: number;
  onBack: () => void;
  readOnly?: boolean;
  onUpdated?: (opportunity: Opportunity) => void;
}) {
  const [retry,setRetry]=useState(0);
  const [selection,selectActions]=useState<{version:number;ids:number[]}|null>(null);
  const formTitle = useRef<HTMLHeadingElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const [item, setItem] = useState<Opportunity | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [now] = useState(() => Date.now()),
    [checking, setChecking] = useState(false),
    [syncError, setSyncError] = useState(false),
    [editing, setEditing] = useState(false),
    [quoteOpen, setQuoteOpen] = useState(false),
    [quoteForm, setQuoteForm] = useState({
      quoteType: "Comercial",
      dueDate: "",
      description: "",
      contactName: "",
      contactPosition: "",
      contactEmail: "",
      contactPhone: "",
    }),
    [tracking, setTracking] = useState({
      stage: 0,
      nextAction: "",
      followUpAt: "",
      reason: "",
    }),
    [preview, setPreview] = useState<Opportunity["attachments"][number] | null>(
      null,
    );
  useEffect(() => {
    let active = true;
    opportunityApi
      .get(opportunityId)
      .then((value) => {
        if (active) {
          setItem(value);
          setTracking({
            stage: stageNumber(value.stage),
            nextAction: value.nextAction,
            followUpAt: localDateTime(value.followUpAt),
            reason: value.outcomeReason || "",
          });
          setQuoteForm({
            quoteType: "Comercial",
            dueDate: "",
            description: quoteText(value),
            contactName: value.contactName || "",
            contactPosition: value.contactPosition || "",
            contactEmail: value.contactEmail || "",
            contactPhone: value.contactPhone || "",
          });
        }
      })
      .catch((e) => {
        if (active) setError(apiErrorMessage(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [opportunityId,retry]);
  useEffect(() => {
    if (
      checking ||
      !item ||
      !["pending", "temporary_error"].includes(item.quoteStatus || "")
    )
      return;
    let active = true;
    const timer = window.setTimeout(() => {
      opportunityApi
        .get(opportunityId)
        .then((value) => {
          if (active) {
            setItem(value);
            setSyncError(false);
            if (
              value.version !== item.version ||
              value.quoteStatus !== item.quoteStatus
            )
              onUpdated?.(value);
          }
        })
        .catch(() => {
          if (active) setSyncError(true);
        });
    }, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [item, opportunityId, onUpdated, checking]);
  useEffect(() => {
    if (quoteOpen) {
      formTitle.current?.focus();
      formTitle.current
        ?.closest(".visit-detail-scroll,.opportunity-detail-modal")
        ?.scrollTo?.(0, 0);
    }
  }, [quoteOpen]);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);
  const downloadEvidence = async (id: number, name: string) => {
    if (!item) return;
    setBusy(`evidence-${id}`);
    setError("");
    try {
      saveBlob(await visitApi.downloadAttachment(item.visitId, id), name);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const downloadReport = async () => {
    if (!item) return;
    setBusy("report");
    setError("");
    try {
      const detail = await visitApi.getDetail(item.visitId);
      saveBlob(
        await buildVisitReportPdf(detail, (id) =>
          visitApi.downloadAttachment(item.visitId, id),
        ),
        `informe-visita-${item.visitId}.pdf`,
      );
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const saveTracking = async () => {
    if (!item || readOnly || busy || quoteState(item)) return;
    const followUpAt = followUpUtc(tracking.followUpAt);
    if (
      tracking.stage !== 6 &&
      (!followUpAt || Date.parse(followUpAt) <= Date.now())
    ) {
      setError("Elige una fecha de seguimiento futura en hora de Santiago.");
      return;
    }
    setBusy("tracking");
    setError("");
    try {
      const requiresReason = tracking.stage === 5 || tracking.stage === 6;
      const saved = await opportunityApi.updateTracking(item.id, {
        stage: tracking.stage,
        nextAction: tracking.nextAction.trim(),
        followUpAt: tracking.stage === 6 ? null : followUpAt,
        reason: requiresReason ? tracking.reason.trim() || null : null,
        version: item.version,
      });
      setItem({...saved,planActions:item.planActions});
      setTracking({
        stage: stageNumber(saved.stage),
        nextAction: saved.nextAction,
        followUpAt: localDateTime(saved.followUpAt),
        reason: saved.outcomeReason || "",
      });
      setEditing(false);
      onUpdated?.(saved);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy("");
    }
  };
  async function saveLinks(){
    if(!item||!selection||busy||readOnly)return;
    setBusy("links");
    setError("");
    try{
      const changes=await opportunityApi.linkActions(item.id,selection.version,selection.ids);
      const updated={...item,...changes};
      setItem(updated);
      selectActions(null);
      onUpdated?.(updated);
    }catch(e){setError(apiErrorMessage(e))}
    finally{setBusy("")}
  }
  const requestQuote = async () => {
    if (
      !item ||
      readOnly ||
      busy ||
      quoteState(item) ||
      stageNumber(item.stage) !== 4
    )
      return;
    setBusy("quote");
    setError("");
    try {
      const result = await opportunityApi.requestQuote(item.id, {
        ...quoteForm,
        dueDate: quoteForm.dueDate || null,
        contactPhone: quoteForm.contactPhone || null,
        version: item.version,
      });
      const updated = {
        ...item,
        quoteRequestId: result.internalId,
        quoteNumber: result.number,
        quoteStatus: result.status,
        quoteRequestedAt: result.receivedAt,
        quoteLastError: result.lastError,
        version: item.version + 1,
      };
      setItem(updated);
      onUpdated?.(updated);
      setQuoteOpen(false);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const state = item ? quoteState(item) : "";
  const stage = item ? stageNumber(item.stage) : -1;
  const refreshQuote = async () => {
    if (!item || checking) return;
    setChecking(true);
    try {
      const latest = await opportunityApi.get(item.id);
      setItem(latest);
      onUpdated?.(latest);
      setSyncError(false);
    } catch {
      setSyncError(true);
    } finally {
      setChecking(false);
    }
  };
  const quoteMissing = [
    quoteForm.contactName.trim().split(/\s+/).length < 2 && "nombre y apellido",
    !quoteForm.contactPosition.trim() && "cargo",
    !/^[^@\s]+@[^@\s]+$/.test(quoteForm.contactEmail.trim()) && "correo válido",
    !quoteForm.description.trim() && "requerimiento",
    quoteForm.description.trim().length > 5000 &&
      "requerimiento de hasta 5.000 caracteres",
  ].filter(Boolean);
  const appliedQuoteStatusHistory = (
    item?.quoteStatusHistory?.filter((event) => event.result === "applied") ??
    []
  ).filter(
    (event, index, events) =>
      index === 0 || events[index - 1].newStatus !== event.newStatus,
  );
  return (
    <section
      className={
        quoteOpen ? "opportunity-detail preparing-quote" : "opportunity-detail"
      }
      aria-label="Detalle de oportunidad"
      onKeyDown={event=>{
        if(event.key==="Escape" && (quoteOpen||editing||busy)){
          event.stopPropagation();
          if(!busy){setQuoteOpen(false);setEditing(false)}
        }
      }}
    >
      <div className="opportunity-detail-nav">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => (quoteOpen ? setQuoteOpen(false) : onBack())}
        >
          {quoteOpen ? "Volver a la oportunidad" : "‹ Volver"}
        </button>
        <span>Oportunidad #{opportunityId}</span>
      </div>
      {loading && <p role="status">Cargando oportunidad…</p>}
      {error && (
        <div className="form-error" role="alert" ref={errorBox} tabIndex={-1}>
          {error}
          {!item&&!loading&&<button className="secondary" onClick={()=>{setRetry(x=>x+1);setError("");setLoading(true)}}>Reintentar</button>}
        </div>
      )}
      {item && (
        <>
          <header className="opportunity-detail-head">
            <div>
              <span>
                {state
                  ? quoteLabel(item)
                  : stages[String(item.stage)] || item.stage}
              </span>
              <h2>{item.title}</h2>
              <p>{item.clientName}</p>
              <p className="opportunity-contact">
                Contacto cliente:{" "}
                {item.contactName || "Sin contacto específico"}
              </p>
            </div>
            <dl>
              <div>
                <dt>Prioridad</dt>
                <dd>{priority[String(item.priority)] || item.priority}</dd>
              </div>
              <div>
                <dt>Monto estimado</dt>
                <dd>
                  {item.estimatedAmount == null
                    ? "Por definir"
                    : money.format(item.estimatedAmount)}
                </dd>
              </div>
              <div>
                <dt>Cierre estimado</dt>
                <dd>
                  {item.estimatedCloseDate
                    ? date.format(
                        new Date(`${item.estimatedCloseDate}T12:00:00`),
                      )
                    : "Por definir"}
                </dd>
              </div>
            </dl>
          </header>
          {!state ? (
            <section className="opportunity-tracking">
              <div className="opportunity-tracking-head">
                <div>
                  <small>Próxima acción</small>
                  <strong>{item.nextAction}</strong>
                  <span
                    className={
                      item.followUpAt && new Date(item.followUpAt).getTime() < now
                        ? "is-overdue"
                        : ""
                    }
                  >
                    Seguimiento:{" "}
                    {chileStamp(item.followUpAt)}
                  </span>
                </div>
                {!readOnly && stage !== 6 && !quoteOpen && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => {
                      setTracking({
                        stage,
                        nextAction: item.nextAction,
                        followUpAt: chileInput(item.followUpAt),
                        reason: item.outcomeReason || "",
                      });
                      setEditing(!editing);
                    }}
                  >
                    {editing ? "Cancelar" : "Actualizar seguimiento"}
                  </button>
                )}
              </div>
              {editing && (
                <div className="opportunity-tracking-form">
                  <label>
                    Etapa
                    <select
                      value={tracking.stage}
                      onChange={(e) => {
                        const stage = Number(e.target.value),
                          stageChanged = stage !== tracking.stage;
                        setTracking({
                          ...tracking,
                          stage,
                          nextAction: stageChanged
                            ? stage === 4
                              ? "Preparar solicitud de cotización"
                              : ""
                            : tracking.nextAction,
                          reason:
                            stage === 5 || stage === 6 ? tracking.reason : "",
                        });
                      }}
                    >
                      {stageOptions.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {tracking.stage === 4 && (
                      <small className="opportunity-tracking-direct">
                        Puedes pasar directamente a cotización cuando el cliente
                        confirma su solicitud.
                      </small>
                    )}
                  </label>
                  {tracking.stage !== 6 && (
                    <>
                      <label>
                        Próxima acción
                        <input
                          maxLength={500}
                          value={tracking.nextAction}
                          placeholder="Ej. Llamar al cliente para validar el alcance"
                          onFocus={() => {
                            if (tracking.nextAction === inheritedNextAction)
                              setTracking({ ...tracking, nextAction: "" });
                          }}
                          onChange={(e) =>
                            setTracking({
                              ...tracking,
                              nextAction: e.target.value,
                            })
                          }
                        />
                      </label>
                      <DateTime24
                        label="Fecha de seguimiento (Santiago)"
                        value={tracking.followUpAt}
                        onValue={(followUpAt) => setTracking({ ...tracking, followUpAt })}
                      />
                    </>
                  )}
                  {(tracking.stage === 5 || tracking.stage === 6) && (
                    <label className="wide">
                      Motivo
                      <textarea
                        maxLength={2000}
                        value={tracking.reason}
                        onChange={(e) =>
                          setTracking({ ...tracking, reason: e.target.value })
                        }
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={
                      busy === "tracking" ||
                      (tracking.stage !== 6 &&
                        (!tracking.nextAction.trim() ||
                          !tracking.followUpAt)) ||
                      ((tracking.stage === 5 || tracking.stage === 6) &&
                        !tracking.reason.trim())
                    }
                    onClick={saveTracking}
                  >
                    {busy === "tracking" ? "Guardando…" : "Guardar seguimiento"}
                  </button>
                </div>
              )}
            </section>
          ) : null}
          <section
            className={`quote-request-panel${item.quoteStatus === "requires_information" ? " requires-information" : ""}`}
          >
            <div className="quote-request-summary">
              <div>
                <small>Solicitud de cotización</small>
                <strong>{item.quoteNumber || quoteLabel(item)}</strong>
                {item.quoteNumber && <span>{quoteLabel(item)}</span>}
                {state === "pending" && (
                  <span>
                    Tu solicitud quedó registrada y espera envío. No necesitas
                    enviarla otra vez.
                  </span>
                )}
                {state === "temporary_error" && (
                  <span>El sistema volverá a intentar el envío.</span>
                )}
                {state === "validation_error" && (
                  <span>
                    Revisa los datos indicados y solicita la corrección al
                    administrador.
                  </span>
                )}
                {state === "unknown" && (
                  <span>
                    Ya existe una solicitud. Actualiza el estado antes de
                    continuar.
                  </span>
                )}
                {item.quoteRemoteChangedAt && (
                  <span>
                    Actualizada:{" "}
                    {chileStamp(item.quoteRemoteChangedAt)}
                  </span>
                )}
                {item.quoteStatusReason && (
                  <span>{item.quoteStatusReason}</span>
                )}
                {item.quoteLastError && (
                  <span className="is-overdue">{item.quoteLastError}</span>
                )}
              </div>
              {item.quoteUrl && (
                <a
                  className="button-link"
                  href={item.quoteUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir en Cotizaciones
                </a>
              )}
              {state && (
                <button
                  type="button"
                  disabled={checking}
                  onClick={refreshQuote}
                >
                  {checking ? "Consultando…" : "Actualizar estado"}
                </button>
              )}
              {!state &&
                !readOnly &&
                !editing &&
                !quoteOpen &&
                stage !== 6 &&
                (stage === 4 ? (
                  <button type="button" onClick={() => setQuoteOpen(true)}>
                    Preparar solicitud
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(true);
                      setTracking({
                        ...tracking,
                        stage: 4,
                        nextAction: "Preparar solicitud de cotización",
                        followUpAt:
                          Date.parse(item.followUpAt) > Date.now()
                            ? tracking.followUpAt
                            : chileInput(
                                new Date(Date.now() + 86400000).toISOString(),
                              ),
                      });
                    }}
                  >
                    Revisar paso a cotización
                  </button>
                ))}
            </div>
            {syncError && (
              <p role="alert" className="quote-request-hint">
                No se pudo actualizar. Se muestra el último estado conocido.
              </p>
            )}
            {item.quoteStatus === "requires_information" && (
              <p className="quote-request-hint">
                El cotizador necesita una aclaración. Revisa el motivo y
                responde directamente en Cotizaciones.
              </p>
            )}
            {!!appliedQuoteStatusHistory.length && (
              <details className="quote-status-history">
                <summary>
                  Historial de sincronización (
                  {appliedQuoteStatusHistory.length})
                </summary>
                <ul>
                  {appliedQuoteStatusHistory.map((event) => (
                    <li key={event.id}>
                      <strong>
                        {{
                          received: "Recibida",
                          in_preparation: "En preparación",
                          requires_information: "Requiere información",
                          issued: "Emitida",
                          rejected: "Rechazada",
                          cancelled: "Cancelada",
                        }[event.newStatus] ?? event.newStatus}
                      </strong>
                      <span>
                        {chileStamp(event.remoteChangedAt)}
                      </span>
                      {event.reason && <p>{event.reason}</p>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!state && !readOnly && stage !== 4 && stage !== 6 && (
              <p className="quote-request-hint">
                Si el cliente solicitó una cotización, revisa la etapa y guarda
                el seguimiento. Luego podrás preparar la solicitud.
              </p>
            )}
            {quoteOpen && !state && !readOnly && stage === 4 && (
              <div className="quote-request-form">
                <header>
                  <div>
                    <h3 tabIndex={-1} ref={formTitle}>
                      Nueva solicitud de cotización
                    </h3>
                    <p>
                      Revisa el contacto y el requerimiento antes de enviar. La
                      fecha límite es opcional.
                    </p>
                  </div>
                  <aside>
                    <span>Oportunidad #{item.id}</span>
                    <strong>{item.clientName}</strong>
                    <small>{item.title}</small>
                  </aside>
                </header>
                <fieldset>
                  <legend>Datos de la solicitud</legend>
                  <div className="quote-request-grid">
                    <label>
                      Tipo de cotización
                      <select
                        value={quoteForm.quoteType}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            quoteType: e.target.value,
                          })
                        }
                      >
                        <option>Comercial</option>
                        <option>Referencial</option>
                        <option>Técnica-Comercial</option>
                        <option>Técnica</option>
                      </select>
                    </label>
                    <label>
                      Vendedor
                      <input value={item.sellerName} readOnly />
                    </label>
                    <label>
                      Cliente
                      <input value={item.clientName} readOnly />
                    </label>
                    <label>
                      Fecha límite de entrega (opcional)
                      <input
                        type="date"
                        value={quoteForm.dueDate}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            dueDate: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Persona de contacto</legend>
                  <div className="quote-request-grid">
                    <label>
                      Nombre y apellido
                      <input
                        maxLength={150}
                        value={quoteForm.contactName}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            contactName: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Cargo
                      <input
                        maxLength={150}
                        value={quoteForm.contactPosition}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            contactPosition: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Correo del cliente
                      <input
                        type="email"
                        maxLength={254}
                        value={quoteForm.contactEmail}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            contactEmail: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Teléfono del cliente (opcional)
                      <input
                        maxLength={50}
                        value={quoteForm.contactPhone}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            contactPhone: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Requerimiento</legend>
                  <label>
                    Requerimiento o comentarios
                    <textarea
                      rows={7}
                      maxLength={5000}
                      value={quoteForm.description}
                      onChange={(e) =>
                        setQuoteForm({
                          ...quoteForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </label>
                </fieldset>
                {quoteMissing.length > 0 && (
                  <p className="quote-request-hint" role="status">
                    Revisa estos datos: {quoteMissing.join(", ")}.
                  </p>
                )}
                <div className="quote-request-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => setQuoteOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!!busy || !!quoteMissing.length}
                    onClick={requestQuote}
                  >
                    {busy === "quote" ? "Enviando…" : "Enviar a cotización"}
                  </button>
                </div>
              </div>
            )}
          </section>
          <div className="opportunity-detail-body">
            <section>
              <h3>Necesidad comercial</h3>
              <p>{item.description}</p>
              {item.needs && item.needs.trim() !== item.description.trim() && (
                <>
                  <h4>Necesidades registradas en la visita</h4>
                  <p>{item.needs}</p>
                </>
              )}
            </section>
            <aside>
              <h3>Origen</h3>
              <p>Visita #{item.visitId}</p>
              {!!item.planActions?.length&&<div className="opportunity-links">
                <strong>Acciones de origen</strong>
                {selection&&!readOnly?<>
                  {item.planActions.map(a=><label key={a.assignmentId}>
                    <input type="checkbox" checked={selection.ids.includes(a.assignmentId)} disabled={!!busy}
                      onChange={e=>selectActions({...selection,ids:e.target.checked
                        ?[...selection.ids,a.assignmentId]:selection.ids.filter(id=>id!==a.assignmentId)})}/>
                    <span>{a.planName} · {a.initiative} · {a.title}</span>
                  </label>)}
                  {!selection.ids.length&&<p>Al guardar, la oportunidad quedará sin acciones vinculadas.</p>}
                  <button type="button" disabled={!!busy} onClick={saveLinks}>Guardar vínculos</button>
                  <button type="button" disabled={!!busy} onClick={()=>selectActions(null)}>Cancelar edición</button>
                </>:<>
                  {item.planActions.filter(a=>a.linked).map(a=><p key={a.assignmentId}>{a.planName} · {a.initiative} · {a.title}</p>)}
                  {!item.planActions.some(a=>a.linked)&&<p>Sin acciones vinculadas</p>}
                  {!readOnly&&<button type="button" disabled={!!busy}
                    onClick={()=>selectActions({version:item.version,ids:item.planActions!.filter(a=>a.linked).map(a=>a.assignmentId)})}>
                    Editar vínculos</button>}
                </>}
              </div>}
              <span>Vendedor: {item.sellerName}</span>
              <span>Registrada el {date.format(new Date(item.createdAt))}</span>
              <button
                type="button"
                disabled={busy === "report"}
                onClick={downloadReport}
              >
                {busy === "report"
                  ? "Generando…"
                  : "Descargar informe de visita"}
              </button>
            </aside>
          </div>
          {!!item.stageHistory?.length && (
            <details className="opportunity-history">
              <summary>
                <span>Historial comercial</span>
                <small>
                  {item.stageHistory.length} cambio
                  {item.stageHistory.length === 1 ? "" : "s"}
                </small>
              </summary>
              <ol>
                {item.stageHistory.map((change) => (
                  <li key={change.id}>
                    <div
                      className="opportunity-history-marker"
                      aria-hidden="true"
                    />
                    <div>
                      <strong>
                        {stages[String(change.fromStage)] || change.fromStage} →{" "}
                        {stages[String(change.toStage)] || change.toStage}
                      </strong>
                      <p>{change.nextAction}</p>
                      {change.reason && (
                        <blockquote>Motivo: {change.reason}</blockquote>
                      )}
                      <small>
                        {change.changedByName} ·{" "}
                        {chileStamp(change.createdAt)} ·
                        seguimiento{" "}
                        {chileStamp(change.followUpAt)}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <section className="opportunity-evidence">
            <div>
              <h3>Evidencias vinculadas</h3>
              <span>
                {item.attachments.length} archivo
                {item.attachments.length === 1 ? "" : "s"} seleccionado
                {item.attachments.length === 1 ? "" : "s"} para esta oportunidad
              </span>
            </div>
            {item.attachments.length ? (
              <ul>
                {item.attachments.map((file) => (
                  <li key={file.id}>
                    <div>
                      <strong>{file.originalName}</strong>
                      <span>{file.description || "Sin descripción"}</span>
                    </div>
                    <div className="opportunity-evidence-actions">
                      {canPreviewAttachment(file.contentType) && (
                        <button type="button" onClick={() => setPreview(file)}>
                          Ver
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy === `evidence-${file.id}`}
                        onClick={() =>
                          downloadEvidence(file.id, file.originalName)
                        }
                      >
                        {busy === `evidence-${file.id}`
                          ? "Descargando…"
                          : "Descargar"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-copy">
                Esta oportunidad no tiene evidencias vinculadas.
              </p>
            )}
          </section>
        </>
      )}
      {preview && item && (
        <AttachmentPreview
          name={preview.originalName}
          contentType={preview.contentType}
          load={() => visitApi.downloadAttachment(item.visitId, preview.id)}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}
