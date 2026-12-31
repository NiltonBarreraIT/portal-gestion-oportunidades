import { useEffect, useState } from "react";
import { apiErrorMessage, visitApi, type VisitAttachment, type VisitDetail } from "./api";
import { useDialogFocus } from "./useDialogFocus";
import AttachmentPreview from "./AttachmentPreview";
import { isPhoto, visitReportContent } from "./visitReportContent";

function ReportFields({ rows }: { rows: ReturnType<typeof visitReportContent>["results"] }) {
  return (
    <dl className="report-fields">
      {rows.filter(([, value]) => value?.trim()).map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function ReportTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="report-table-scroll">
      <table>
        <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map((cells, index) => (
          <tr key={index}>{cells.map((cell, column) => <td key={column}>{cell || "—"}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function VisitReportPreview({ visitId, onClose }: {
  visitId: number;
  onClose: () => void;
}) {
  const dialog = useDialogFocus();
  const [detail, setDetail] = useState<VisitDetail>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState<VisitAttachment>();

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

  const content = detail && visitReportContent(detail);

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
            <span>IT Solutions · Visita #{visitId}</span>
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
          </div> : !detail || !content ? <p role="status">Cargando informe…</p> : (
            <>
              <h3>{detail.client.tradeName || detail.client.businessName}</h3>
              <ReportFields rows={content.metadata} />
              <section>
                <h4>Resultado de la visita</h4>
                <ReportFields rows={content.results} />
              </section>
              <section>
                <h4>Resolución de tareas</h4>
                {content.tasks.length
                  ? <ReportTable headers={content.taskHeaders} rows={content.tasks} />
                  : <p>No se registraron tareas.</p>}
              </section>
              {content.plans.map(plan => (
                <section key={plan.name}>
                  <h4>Plan de acción</h4>
                  <p>{plan.name}</p>
                  <ReportTable headers={content.planHeaders} rows={plan.rows} />
                </section>
              ))}
              <section>
                <h4>Planificación</h4>
                <ReportFields rows={content.planning} />
              </section>
              {!!detail.attachments.length && (
                <section>
                  <h4>Evidencias y documentos</h4>
                  <ul className="report-evidence">
                    {detail.attachments.map(file => (
                      <li key={file.id}>
                        <strong>{content.reference(file.id)} · {file.originalName}</strong>
                        <p>{[file.description, "Adjuntado por " + file.uploadedBy.displayName].filter(Boolean).join(" · ")}</p>
                        {isPhoto(file) && (
                          <button type="button" className="secondary" onClick={() => setPhoto(file)}>Ver foto</button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </section>
      {photo && (
        <AttachmentPreview
          name={photo.originalName}
          contentType={photo.contentType}
          load={() => visitApi.downloadAttachment(visitId, photo.id)}
          onClose={() => setPhoto(undefined)}
        />
      )}
    </div>
  );
}
