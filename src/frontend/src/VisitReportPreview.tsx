import { useEffect, useState } from "react";
import { apiErrorMessage, visitApi, type VisitDetail } from "./api";
import { useDialogFocus } from "./useDialogFocus";
import { chileStamp } from "./visitDateTime";

export default function VisitReportPreview({ visitId, onClose }: {
  visitId: number;
  onClose: () => void;
}) {
  const dialog = useDialogFocus();
  const [detail, setDetail] = useState<VisitDetail>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setError("El informe tardó demasiado en cargar.");
    }, 15000);
    visitApi.getDetail(visitId, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setDetail(result);
      })
      .catch(reason => {
        if (!controller.signal.aborted) setError(apiErrorMessage(reason));
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [visitId, attempt]);

  const report = detail?.report;
  const fields = report ? [
    ["Resumen", report.summary],
    ["Actividades realizadas", report.activitiesPerformed],
    ["Necesidades detectadas", report.needs],
    ["Acuerdos", report.agreements],
    ["Próximos pasos", report.nextSteps],
    ["Observaciones", report.observations],
  ].filter(([, value]) => value?.trim()) : [];

  return (
    <div className="attachment-preview-backdrop" onMouseDown={event => {
      event.stopPropagation();
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="attachment-preview visit-report-preview" role="dialog" aria-modal="true"
        aria-labelledby="visit-report-preview-title" ref={dialog} tabIndex={-1}
        onKeyDown={event => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          onClose();
        }}>
        <header>
          <div>
            <span>Visita #{visitId}</span>
            <h2 id="visit-report-preview-title">Informe de visita</h2>
          </div>
          <button type="button" aria-label="Cerrar informe" onClick={onClose}>×</button>
        </header>
        <div className="visit-report-preview-body">
          {error ? <div role="alert">
            <p>{error}</p>
            <button className="secondary" type="button" onClick={() => {
              setError("");
              setAttempt(value => value + 1);
            }}>Reintentar</button>
          </div> : !detail ? <p role="status">Cargando informe…</p> : (
            <>
              <h3>{detail.client.tradeName || detail.client.businessName}</h3>
              <p>{chileStamp(detail.startsAt)} · {detail.seller.displayName}</p>
              {fields.length ? fields.map(([label, value]) => (
                <section key={label}>
                  <h4>{label}</h4>
                  <p>{value}</p>
                </section>
              )) : <p>No hay contenido de informe registrado para esta visita.</p>}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
