import { useEffect, useState } from "react";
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
const stages: Record<string, string> = {0:"Detectada",1:"Levantamiento",2:"Esperando información",3:"Evaluación",4:"Lista para cotizar",5:"Postergada",6:"Perdida",Detected:"Detectada",Discovery:"Levantamiento",AwaitingInformation:"Esperando información",Evaluation:"Evaluación",ReadyToQuote:"Lista para cotizar",Postponed:"Postergada",Lost:"Perdida"};
const stageOptions = [[0,"Detectada"],[1,"Levantamiento"],[2,"Esperando información"],[3,"Evaluación"],[4,"Lista para cotizar"],[5,"Postergada"],[6,"Perdida"]] as const;
const localDateTime=(value:string)=>{const d=new Date(value),offset=d.getTimezoneOffset();return new Date(d.getTime()-offset*60000).toISOString().slice(0,16)};
const inheritedNextAction="Definir próximo paso comercial";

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
}: {
  opportunityId: number;
  onBack: () => void;
  onUpdated?: (opportunity: Opportunity) => void;
}) {
  const [item, setItem] = useState<Opportunity | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [now] = useState(()=>Date.now()),
    [editing, setEditing] = useState(false),
    [tracking, setTracking] = useState({stage:0,nextAction:"",followUpAt:"",reason:""}),
    [preview, setPreview] = useState<Opportunity["attachments"][number] | null>(
      null,
    );
  useEffect(() => {
    let active = true;
    opportunityApi
      .get(opportunityId)
      .then((value) => {
        if (active) { setItem(value); setTracking({stage:Number(value.stage),nextAction:value.nextAction,followUpAt:localDateTime(value.followUpAt),reason:value.outcomeReason||""}); }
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
  }, [opportunityId]);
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
        await buildVisitReportPdf(detail),
        `informe-visita-${item.visitId}.pdf`,
      );
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const saveTracking=async()=>{
    if(!item)return;setBusy("tracking");setError("");
    try { const requiresReason=tracking.stage===5||tracking.stage===6;const saved=await opportunityApi.updateTracking(item.id,{stage:tracking.stage,nextAction:tracking.nextAction.trim(),followUpAt:tracking.stage===6?null:new Date(tracking.followUpAt).toISOString(),reason:requiresReason?tracking.reason.trim()||null:null,version:item.version});setItem(saved);setTracking({stage:Number(saved.stage),nextAction:saved.nextAction,followUpAt:localDateTime(saved.followUpAt),reason:saved.outcomeReason||""});setEditing(false);onUpdated?.(saved); }
    catch(e){setError(apiErrorMessage(e))}finally{setBusy("")}
  };
  return (
    <section className="opportunity-detail" aria-label="Detalle de oportunidad">
      <div className="opportunity-detail-nav">
        <button type="button" onClick={onBack}>
          ‹ Volver
        </button>
        <span>Oportunidad #{opportunityId}</span>
      </div>
      {loading && <p role="status">Cargando oportunidad…</p>}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {item && (
        <>
          <header className="opportunity-detail-head">
            <div>
              <span>{stages[String(item.stage)] || item.stage}</span>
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
          <section className="opportunity-tracking">
            <div className="opportunity-tracking-head"><div><small>Próxima acción</small><strong>{item.nextAction}</strong><span className={new Date(item.followUpAt).getTime()<now?"is-overdue":""}>Seguimiento: {new Date(item.followUpAt).toLocaleString("es-CL")}</span></div><button type="button" onClick={()=>setEditing(!editing)}>{editing?"Cancelar":"Actualizar seguimiento"}</button></div>
            {editing&&<div className="opportunity-tracking-form">
              <label>Etapa<select value={tracking.stage} onChange={e=>{const stage=Number(e.target.value),reactivating=tracking.stage===5&&stage<5;setTracking({...tracking,stage,nextAction:reactivating?"":tracking.nextAction,reason:stage===5||stage===6?tracking.reason:""})}}>{stageOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
              {tracking.stage!==6&&<><label>Próxima acción<input maxLength={500} value={tracking.nextAction} placeholder="Ej. Llamar al cliente para validar el alcance" onFocus={()=>{if(tracking.nextAction===inheritedNextAction)setTracking({...tracking,nextAction:""})}} onChange={e=>setTracking({...tracking,nextAction:e.target.value})}/></label><label>Fecha de seguimiento<input type="datetime-local" value={tracking.followUpAt} onChange={e=>setTracking({...tracking,followUpAt:e.target.value})}/></label></>}
              {(tracking.stage===5||tracking.stage===6)&&<label className="wide">Motivo<textarea maxLength={2000} value={tracking.reason} onChange={e=>setTracking({...tracking,reason:e.target.value})}/></label>}
              <button type="button" disabled={busy==="tracking"||tracking.stage!==6&&(!tracking.nextAction.trim()||!tracking.followUpAt)||(tracking.stage===5||tracking.stage===6)&&!tracking.reason.trim()} onClick={saveTracking}>{busy==="tracking"?"Guardando…":"Guardar seguimiento"}</button>
            </div>}
          </section>
          <div className="opportunity-detail-body">
            <section>
              <h3>Necesidad comercial</h3>
              <p>{item.description}</p>
              {item.needs && (
                <>
                  <h4>Necesidades registradas en la visita</h4>
                  <p>{item.needs}</p>
                </>
              )}
            </section>
            <aside>
              <h3>Origen</h3>
              <p>Visita #{item.visitId}</p>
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
          {!!item.stageHistory?.length&&<details className="opportunity-history">
            <summary><span>Historial comercial</span><small>{item.stageHistory.length} cambio{item.stageHistory.length===1?"":"s"}</small></summary>
            <ol>{item.stageHistory.map(change=><li key={change.id}>
              <div className="opportunity-history-marker" aria-hidden="true"/>
              <div><strong>{stages[String(change.fromStage)]||change.fromStage} → {stages[String(change.toStage)]||change.toStage}</strong><p>{change.nextAction}</p>{change.reason&&<blockquote>Motivo: {change.reason}</blockquote>}<small>{change.changedByName} · {new Date(change.createdAt).toLocaleString("es-CL")} · seguimiento {new Date(change.followUpAt).toLocaleString("es-CL")}</small></div>
            </li>)}</ol>
          </details>}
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
