import { useState } from "react";
import { createPortal } from "react-dom";
import { apiErrorMessage, taskApi, type PendingTask } from "./api";
import { followUpUtc } from "./commercialFlow";
import { DateTime24 } from "./Time24";
import { useDialogFocus } from "./useDialogFocus";

type Props = { task: PendingTask; close: (saved: boolean) => void };

export default function TaskFollowUp({ task, close }: Props) {
  const ref = useDialogFocus();
  const [result, setResult] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || task.visitId == null || task.version == null) return;
    const dueAt = followUpUtc(date);
    if (!dueAt || Date.parse(dueAt) <= Date.now()) {
      setError("Elige una fecha y hora futuras en Santiago.");
      return;
    }
    if (!result.trim() || !nextAction.trim()) {
      setError("Escribe el resultado y la próxima acción.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await taskApi.schedule(task.visitId, task.id, {
        result: result.trim(),
        nextAction: nextAction.trim(),
        dueAt,
        version: task.version,
      });
      close(true);
    } catch (reason) {
      setError(apiErrorMessage(reason));
      setBusy(false);
    }
  }

  return createPortal(
    <div className="assignment-backdrop">
      <section
        ref={ref}
        className="assignment-panel task-follow-up"
        role="dialog"
        aria-modal="true"
        aria-label="Registrar seguimiento"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) close(false);
        }}
      >
        <header>
          <div>
            <span>
              {task.client}
              {task.contactName && " · Contacto de la visita: " + task.contactName}
              {task.contactName && task.contactPosition && " · " + task.contactPosition}
            </span>
            <strong>{task.title}</strong>
          </div>
          <button disabled={busy} onClick={() => close(false)}>
            Cerrar
          </button>
        </header>
        <form onSubmit={save}>
          <label>
            Resultado del contacto
            <textarea
              required
              maxLength={1400}
              value={result}
              onChange={(event) => setResult(event.target.value)}
            />
          </label>
          <label>
            Próxima acción
            <input
              required
              maxLength={500}
              value={nextAction}
              onChange={(event) => setNextAction(event.target.value)}
            />
          </label>
          <DateTime24
            label="Próximo seguimiento (Santiago)"
            value={date}
            onValue={setDate}
          />
          <p>
            Se guardará el resultado en la tarea y se actualizará su fecha
            límite.
          </p>
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Guardar seguimiento"}
          </button>
        </form>
      </section>
    </div>,
    document.body,
  );
}
