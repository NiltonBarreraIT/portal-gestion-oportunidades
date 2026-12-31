import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { apiErrorMessage, opportunityApi, type Opportunity } from "./api";
import { chileInput, followUpUtc, quoteState, stageNumber, stageOptions } from "./commercialFlow";
import { DateTime24 } from "./Time24";
import { useDialogFocus } from "./useDialogFocus";

export default function OpportunityFollowUpForm({ item, onSaved, onCancel, editStage = false, prepareQuote = false }: {
  item: Opportunity;
  editStage?: boolean;
  prepareQuote?: boolean;
  onSaved: (item: Opportunity) => void;
  onCancel: () => void;
}) {
  const dialog = useDialogFocus();
  const issued = quoteState(item) === "issued";
  const [action, setAction] = useState(prepareQuote ? "Preparar solicitud de cotización" : issued ? "" : item.nextAction || "");
  const [date, setDate] = useState(() => {
    if (prepareQuote && !(Date.parse(item.followUpAt) > Date.now()))
      return chileInput(new Date(Date.now() + 86400000).toISOString());
    return editStage ? chileInput(item.followUpAt) : "";
  });
  const [stage, setStage] = useState(prepareQuote ? 4 : stageNumber(item.stage));
  const [reason, setReason] = useState(item.outcomeReason || "");
  const lost = stage === 6;
  const needsReason = stage === 5 || lost;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const followUpAt = followUpUtc(date);
    const nextAction = action.trim();
    if (!lost && (!nextAction || (issued && /^preparar (?:la )?solicitud\b/i.test(nextAction)))) {
      setError(issued ? "Describe el próximo paso tras la emisión de la cotización." : "Describe la próxima acción.");
      return;
    }
    if (!lost && (!followUpAt || Date.parse(followUpAt) <= Date.now())) {
      setError("Elige una fecha y hora futuras para el seguimiento.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      onSaved(await opportunityApi.updateTracking(item.id, {
        stage, nextAction, followUpAt: lost ? null : followUpAt, version: item.version,
        reason: editStage && !issued ? (needsReason ? reason.trim() : null) : item.outcomeReason,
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
            {editStage && !issued && (
              <label>Etapa
                <select value={stage} onChange={event => {
                  const nextStage = Number(event.target.value);
                  setStage(nextStage);
                  setAction(nextStage === 4 ? "Preparar solicitud de cotización"
                    : nextStage === stageNumber(item.stage) ? item.nextAction : "");
                }}>
                  {stageOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                {stage === 4 && <small>Puedes pasar directamente a cotización cuando el cliente confirma su solicitud.</small>}
              </label>
            )}
            {!lost && <>
            <label>Próxima acción
              <input required maxLength={500} value={action} onChange={event => setAction(event.target.value)}
                placeholder="Ej. Confirmar recepción de la cotización"/>
            </label>
            <DateTime24 label="Fecha de seguimiento" value={date} onValue={setDate}/>
            </>}
            {editStage && needsReason && (
              <label>Motivo
                <textarea required maxLength={2000} value={reason}
                  onChange={event => setReason(event.target.value)}/>
              </label>
            )}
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
