import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { apiErrorMessage, opportunityApi, type Opportunity } from "./api";
import { followUpUtc, quoteState, stageNumber } from "./commercialFlow";
import { DateTime24 } from "./Time24";
import { useDialogFocus } from "./useDialogFocus";

export default function OpportunityFollowUpForm({ item, onSaved, onCancel }: {
  item: Opportunity;
  onSaved: (item: Opportunity) => void;
  onCancel: () => void;
}) {
  const dialog = useDialogFocus();
  const issued = quoteState(item) === "issued";
  const [action, setAction] = useState(issued ? "" : item.nextAction || "");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const followUpAt = followUpUtc(date);
    const nextAction = action.trim();
    if (!nextAction || (issued && /^preparar (?:la )?solicitud\b/i.test(nextAction))) {
      setError(issued ? "Describe el próximo paso tras la emisión de la cotización." : "Describe la próxima acción.");
      return;
    }
    if (!followUpAt || Date.parse(followUpAt) <= Date.now()) {
      setError("Elige una fecha y hora futuras para el seguimiento.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      onSaved(await opportunityApi.updateTracking(item.id, {
        stage: stageNumber(item.stage), nextAction, followUpAt, version: item.version,
        reason: item.outcomeReason,
      }));
    } catch (failure) {
      setError(apiErrorMessage(failure));
      setBusy(false);
    }
  }

  return createPortal(
    <div className="backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget && !busy) onCancel();
    }}>
      <section className="modal client-follow-up-modal" role="dialog" aria-modal="true"
        aria-labelledby="client-follow-up-title" ref={dialog} tabIndex={-1}
        onKeyDown={event => {
          if (event.key === "Escape" && !busy) {
            event.stopPropagation();
            onCancel();
          }
        }}>
        <header>
          <h2 id="client-follow-up-title">Actualizar seguimiento</h2>
          <p>{item.title}</p>
        </header>
        <form className="client-follow-up-form" onSubmit={save}>
          <fieldset disabled={busy}>
            <label>Próxima acción
              <input required maxLength={500} value={action} onChange={event => setAction(event.target.value)}
                placeholder="Ej. Confirmar recepción de la cotización"/>
            </label>
            <DateTime24 label="Fecha de seguimiento" value={date} onValue={setDate}/>
            {error && <p role="alert">{error}</p>}
            <div className="client-follow-up-actions">
              <button className="secondary" type="button" onClick={onCancel}>Cancelar</button>
              <button className="primary" type="submit">{busy ? "Guardando…" : "Guardar seguimiento"}</button>
            </div>
          </fieldset>
        </form>
      </section>
    </div>,
    document.body,
  );
}
