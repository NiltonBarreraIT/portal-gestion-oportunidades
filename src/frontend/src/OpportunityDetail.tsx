import OpportunityFollowUpForm from "./OpportunityFollowUpForm";
import { chileStamp } from "./visitDateTime";
import {
  chileInput,
  stageNumber,
  opportunityStageLabel,
  quoteState,
  quoteLabel,
  quoteText,
} from "./commercialFlow";
import "./CommercialFlow.css";
import { useEffect, useState, useRef } from "react";
import {
  ApiError,
  apiErrorMessage,
  opportunityApi,
  visitApi,
  type Opportunity,
} from "./api";
import { prepareVisitReport } from "./visitReportExport";
import AttachmentPreview from "./AttachmentPreview";
import VisitReportPreview from "./VisitReportPreview";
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
  prepareQuoteOnOpen = false,
  onBack,
  onUpdated,
  readOnly = false,
}: {
  opportunityId: number;
  prepareQuoteOnOpen?: boolean;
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
    [editing, setEditing] = useState<"tracking" | "quote" | null>(null),
    [quoteOpen, setQuoteOpen] = useState(prepareQuoteOnOpen && !readOnly),
    [quoteStep, setQuoteStep] = useState(0),
    [quoteReview, setQuoteReview] = useState(false),
    [correctingQuote, setCorrectingQuote] = useState(false),
    [reviewReason, setReviewReason] = useState(""),
    [quoteError, setQuoteError] = useState<{ message: string; retry: boolean }>(),
    [quoteForm, setQuoteForm] = useState({
      quoteType: "Comercial",
      dueDate: "",
      description: "",
      contactName: "",
      contactPosition: "",
      contactEmail: "",
      contactPhone: "",
    }),
    [reportPreview, setReportPreview] = useState(false),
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
          if (quoteState(value) || stageNumber(value.stage) !== 4) setQuoteOpen(false);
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
  }, [loading, quoteOpen, quoteStep, quoteReview]);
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
  const loadReport = async (visitId: number) => {
    const detail = await visitApi.getDetail(visitId);
    return prepareVisitReport(detail, id => visitApi.downloadAttachment(visitId, id));
  };
  const downloadReport = async () => {
    if (!item) return;
    setBusy("report");
    setError("");
    try {
      saveBlob(await loadReport(item.visitId), `informe-visita-${item.visitId}.pdf`);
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
      (quoteState(item) && !correctingQuote) ||
      stageNumber(item.stage) !== 4
    )
      return;
    setBusy("quote");
    setError("");
    setQuoteError(undefined);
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
      setCorrectingQuote(false);
    } catch (e) {
      const retry = e instanceof ApiError && e.status === 503;
      const fields = e instanceof ApiError ? Object.values(e.errors ?? {}).flat() : [];
      setQuoteError({ message: retry ? "No se pudo validar con Cotizaciones. Reintenta la validación." : fields.join(" ") || apiErrorMessage(e), retry });
    } finally {
      setBusy("");
    }
  };
  const state = item ? quoteState(item) : "";
  const stage = item ? stageNumber(item.stage) : -1;
  const reviewQuote = async () => {
    if (!item || busy || readOnly) return;
    setBusy("review-quote");
    setError("");
    try {
      const result = await opportunityApi.reviewQuote(item.id);
      if (result.draft) {
        setQuoteForm({ ...result.draft, dueDate: result.draft.dueDate || "", contactPhone: result.draft.contactPhone || "" });
        setReviewReason(result.reason || "");
        setCorrectingQuote(true);
        startQuote();
      } else if (result.recovered) {
        const updated = await opportunityApi.get(item.id);
        setItem(updated);
        onUpdated?.(updated);
      }
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 503
        ? "No se pudo verificar el envío en Cotizaciones. Vuelve a pulsar Revisar envío."
        : apiErrorMessage(failure));
    } finally {
      setBusy("");
    }
  };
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
  const contactMissing = [
    quoteForm.contactName.trim().split(/\s+/).length < 2 && "nombre y apellido",
    !quoteForm.contactPosition.trim() && "cargo",
    !/^[^@\s]+@[^@\s]+$/.test(quoteForm.contactEmail.trim()) && "correo válido",
  ].filter(Boolean);
  const requestMissing = [
    !quoteForm.description.trim() && "requerimiento",
    quoteForm.description.trim().length > 5000 &&
      "requerimiento de hasta 5.000 caracteres",
  ].filter(Boolean);
  const quoteSteps = ["Cliente", "Contacto", "Pedido"];
  const requestDate = chileInput(new Date(now).toISOString()).slice(0, 10);
  const invalidDueDate = Boolean(quoteForm.dueDate && quoteForm.dueDate < requestDate);
  const quoteMissing = quoteStep === 1 ? contactMissing : quoteStep === 2 ? requestMissing
    : invalidDueDate ? ["una fecha límite igual o posterior a la fecha de solicitud"] : [];
  const startQuote = () => {
    setQuoteStep(0);
    setQuoteReview(false);
    setQuoteError(undefined);
    setQuoteOpen(true);
  };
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
          if(!busy){setQuoteOpen(false);setEditing(null)}
        }
      }}
    >
      <div className="opportunity-detail-sticky">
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
        {item && (
          <header className="opportunity-detail-head">
            <div>
              <span>
                {state
                  ? quoteLabel(item)
                  : opportunityStageLabel(item.stage)}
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
        )}
      </div>
      {editing && item && (
        <OpportunityFollowUpForm
          item={item}
          editStage
          prepareQuote={editing === "quote"}
          onCancel={() => setEditing(null)}
          onSaved={saved => {
            setItem({ ...saved, planActions: item.planActions });
            setEditing(null);
            setError("");
            onUpdated?.(saved);
          }}
        />
      )}
      {loading && <p role="status">Cargando oportunidad…</p>}
      {error && (
        <div className="form-error" role="alert" ref={errorBox} tabIndex={-1}>
          {error}
          {!item&&!loading&&<button className="secondary" onClick={()=>{setRetry(x=>x+1);setError("");setLoading(true)}}>Reintentar</button>}
        </div>
      )}
      {item && (
        <>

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
                    onClick={() => setEditing("tracking")}
                  >
                    Actualizar seguimiento
                  </button>
                )}
              </div>
            </section>
          ) : null}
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
              <div className="origin-report-actions">
                <button type="button" onClick={() => setReportPreview(true)}>Ver informe</button>
                <button
                  type="button"
                  disabled={busy === "report"}
                  onClick={downloadReport}
                >
                  {busy === "report"
                    ? "Generando…"
                    : "Descargar informe de visita"}
                </button>
              </div>
            </aside>
          </div>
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
              {state === "validation_error" && !readOnly && (
                <button type="button" disabled={!!busy} onClick={reviewQuote}>
                  {busy === "review-quote" ? "Revisando…" : "Revisar envío"}
                </button>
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
                  <button type="button" onClick={startQuote}>
                    Preparar solicitud
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditing("quote")}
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
            {quoteOpen && (!state || correctingQuote) && !readOnly && stage === 4 && (
              <div className="quote-request-form">
                <header>
                  <div>
                    <h3 tabIndex={-1} ref={formTitle}>
                      Nueva solicitud de cotización
                    </h3>
                    <p>
                      Paso {quoteStep + 1} de {quoteSteps.length} · {quoteSteps[quoteStep]}
                    </p>
                  </div>
                  <aside>
                    <span>Oportunidad #{item.id}</span>
                    <strong>{item.clientName}</strong>
                    <small>{item.title}</small>
                  </aside>
                </header>
                {correctingQuote && reviewReason && <p className="form-error">{reviewReason}</p>}
                <ol className="quote-steps" aria-label="Pasos de la solicitud">
                  {quoteSteps.map((label, index) => (
                    <li key={label} aria-current={index === quoteStep ? "step" : undefined}
                      className={index < quoteStep ? "completed" : undefined}>{label}</li>
                  ))}
                </ol>
                {quoteStep === 0 && (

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
                      Fecha de solicitud
                      <input type="date" value={requestDate} readOnly />
                    </label>
                    <label>
                      Fecha límite de entrega (opcional)
                      <input
                        type="date"
                        min={requestDate}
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
                )}
                {quoteStep === 1 && (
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
                )}
                {quoteStep === 2 && !quoteReview && (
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
                  <div className="quote-library">
                    <a href="https://cotizaciones.its-dataforge.online/biblioteca/" target="_blank" rel="noopener noreferrer">
                      Ver biblioteca de formularios técnicos
                    </a>
                  </div>
                </fieldset>
                )}
                {quoteStep === 2 && (
                  <details className="quote-transfer-files">
                    <summary>Documentos que se enviarán ({item.attachments.length + 1})</summary>
                    <ul>
                      <li>Informe de visita #{item.visitId}</li>
                      {item.attachments.map(file => <li key={file.id}>{file.originalName}</li>)}
                    </ul>
                  </details>
                )}
                {quoteReview && (
                  <section className="quote-review" aria-label="Revisión de la solicitud">
                    <h4>Revisa antes de enviar</h4>
                    <dl>
                      <dt>Cliente</dt><dd>{item.clientName}</dd>
                      <dt>Vendedor</dt><dd>{item.sellerName}</dd>
                      <dt>Tipo de cotización</dt><dd>{quoteForm.quoteType}</dd>
                      <dt>Fecha límite</dt><dd>{quoteForm.dueDate || "Sin fecha límite"}</dd>
                      <dt>Contacto</dt><dd>{quoteForm.contactName} · {quoteForm.contactPosition}</dd>
                      <dt>Correo</dt><dd>{quoteForm.contactEmail}</dd>
                      {quoteForm.contactPhone && <><dt>Teléfono</dt><dd>{quoteForm.contactPhone}</dd></>}
                      <dt>Requerimiento</dt><dd>{quoteForm.description}</dd>
                    </dl>
                  </section>
                )}
                {quoteMissing.length > 0 && (
                  <p className="quote-request-hint" role="status">
                    Revisa estos datos: {quoteMissing.join(", ")}.
                  </p>
                )}
                {quoteReview && quoteError && <p className="form-error" role="alert">{quoteError.message}</p>}
                <div className="quote-request-actions">
                  <button type="button" className="secondary" disabled={!!busy}
                    onClick={() => {
                      if (quoteReview) { setQuoteReview(false); setQuoteError(undefined); }
                      else if (quoteStep > 0) setQuoteStep(step => step - 1);
                      else setQuoteOpen(false);
                    }}>
                    {quoteStep === 0 ? "Cancelar" : "Atrás"}
                  </button>
                  {quoteReview ? (
                    <button type="button" disabled={!!busy || invalidDueDate || !!contactMissing.length || !!requestMissing.length}
                      onClick={requestQuote}>
                      {busy === "quote" ? "Validando y enviando…" : quoteError?.retry ? "Reintentar validación" : "Enviar a cotización"}
                    </button>
                  ) : (
                    <button type="button" disabled={!!busy || !!quoteMissing.length}
                      onClick={() => {
                        if (quoteStep === 2) setQuoteReview(true);
                        else setQuoteStep(step => step + 1);
                      }}>
                      {quoteStep === 2 ? "Revisar solicitud" : "Continuar"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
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
                        {opportunityStageLabel(change.fromStage)} →{" "}
                        {opportunityStageLabel(change.toStage)}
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
          <details className="opportunity-evidence">
            <summary>
              <span>Evidencias vinculadas</span>
              <small>{item.attachments.length} {item.attachments.length === 1 ? "archivo" : "archivos"}</small>
            </summary>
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
          </details>
        </>
      )}
      {reportPreview && item && (
        <VisitReportPreview
          visitId={item.visitId}
          onClose={() => setReportPreview(false)}
        />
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
