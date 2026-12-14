import { useEffect, useState } from "react";
import { apiErrorMessage, visitApi } from "./api";
import type { Visit } from "./api";

export default function ApprovalsPage({
  initialVisitId,
  onDone,
  onApproved,
}: {
  initialVisitId?: number;
  onDone: (message: string) => void;
  onApproved?: (visitId: number) => void;
}) {
  const [retry, setRetry] = useState(0),
    [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Visit[]>([]),
    [selected, setSelected] = useState<Visit | null>(null),
    [task, setTask] = useState(""),
    [managerTasks, setManagerTasks] = useState<string[]>([]),
    [decision, setDecision] = useState<"changes" | "reject" | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    visitApi
      .list(1)
      .then((data) => {
        if (!current) return;
        setItems(data);
        const target =
          initialVisitId === undefined
            ? data[0]
            : data.find((visit) => visit.id === initialVisitId);
        setSelected(target ?? null);
        if (initialVisitId !== undefined && !target) {
          setLoadError(
            "La visita seleccionada ya no está pendiente de aprobación.",
          );
        }
      })
      .catch((error) => {
        if (!current) return;
        setItems([]);
        setSelected(null);
        setLoadError(apiErrorMessage(error));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [initialVisitId, retry]);
  const removeCurrent = (message: string) => {
    setItems((x) => x.filter((v) => v.id !== selected?.id));
    const next = items.find((v) => v.id !== selected?.id) || null;
    setSelected(next);
    setTask("");
    setManagerTasks([]);
    setDecision(null);
    setReason("");
    onDone(message);
  };
  const approve = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await visitApi.approve(
        selected.id,
        managerTasks.map((title) => ({
          title,
          dueAt: selected.startsAt,
        })),
      );
      const approvedId = selected.id;
      removeCurrent("Visita aprobada y agregada al calendario");
      onApproved?.(approvedId);
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const decide = async () => {
    if (!selected || !decision || !reason.trim()) {
      setError("Ingresa una observación para continuar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (decision === "changes")
        await visitApi.requestChanges(selected.id, reason);
      else await visitApi.reject(selected.id, reason);
      removeCurrent(
        decision === "changes"
          ? "Visita devuelta para corrección"
          : "Visita rechazada",
      );
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="approvals-page">
      {loadError && (
        <div className="form-error" role="alert">
          {loadError}{" "}
          <button
            className="secondary"
            onClick={() => {
              setLoadError("");
              setLoading(true);
              setRetry((x) => x + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Consultando solicitudes…</p>
      ) : (
        <div className="approval-layout">
          <section className="approval-list panel">
            <div className="approval-list-head">
              <div>
                <strong>{items.length}</strong>
                <span>Pendientes de revisión</span>
              </div>
            </div>
            {items.map((v) => (
              <button
                key={v.id}
                disabled={busy}
                aria-pressed={selected?.id === v.id}
                className={`approval-item ${selected?.id === v.id ? "selected" : ""}`}
                onClick={() => {
                  setSelected(v);
                  setTask("");
                  setReason("");
                  setError("");
                  setLoadError("");
                  setManagerTasks([]);
                  setDecision(null);
                }}
              >
                <time>
                  <b>
                    {new Date(v.startsAt).toLocaleDateString("es-CL", {
                      day: "numeric",
                      timeZone: "America/Santiago",
                    })}
                  </b>
                  <small>
                    {new Date(v.startsAt).toLocaleDateString("es-CL", {
                      month: "short",
                      timeZone: "America/Santiago",
                    })}
                  </small>
                </time>
                <span>
                  <strong>
                    Cliente: {v.client?.tradeName || v.client?.businessName}
                  </strong>
                  <small>
                    Hora:{" "}
                    {new Date(v.startsAt).toLocaleTimeString("es-CL", {
                      hourCycle: "h23",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "America/Santiago",
                    })}{" "}
                    · Lugar: {v.location}
                  </small>
                  <small>Vendedor asignado: #{v.sellerId}</small>
                </span>
              </button>
            ))}
          </section>
          <section className="approval-review panel">
            {selected ? (
              <>
                <div className="review-title">
                  <div>
                    <small>Solicitud de visita #{selected.id}</small>
                    <h2>
                      Cliente:{" "}
                      {selected.client?.tradeName ||
                        selected.client?.businessName}
                    </h2>
                    <p>
                      Fecha:{" "}
                      {new Date(selected.startsAt).toLocaleDateString("es-CL", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        timeZone: "America/Santiago",
                      })}{" "}
                      · Lugar: {selected.location}
                    </p>
                  </div>
                  <span className="status pending">Pendiente</span>
                </div>
                <div className="review-block">
                  <h3>Objetivo</h3>
                  <p>{selected.objective}</p>
                </div>
                <div className="review-block">
                  <h3>Actividades planificadas</h3>
                  <p>{selected.plannedActivities}</p>
                </div>
                <div className="review-block">
                  <h3>Tareas propuestas por el vendedor</h3>
                  {selected.tasks?.length ? (
                    selected.tasks.map((t, index) => (
                      <div className="review-task" key={`${t.title}-${index}`}>
                        ✓ {t.title}
                      </div>
                    ))
                  ) : (
                    <p className="muted">Sin tareas declaradas.</p>
                  )}
                </div>
                <div className="manager-tasks">
                  <div>
                    <h3>Tareas adicionales del gerente</h3>
                    <p>Quedarán como obligatorias para el vendedor.</p>
                  </div>
                  <div className="inline">
                    <input
                      aria-label="Nueva tarea para el vendedor"
                      value={task}
                      onChange={(e) => setTask(e.target.value)}
                      placeholder="Ej. Incluir comparativo de costos"
                    />
                    <button
                      onClick={() => {
                        if (task.trim()) {
                          setManagerTasks((x) => [...x, task.trim()]);
                          setTask("");
                        }
                      }}
                    >
                      Agregar
                    </button>
                  </div>
                  {managerTasks.map((x, i) => (
                    <span className="manager-task" key={x}>
                      {x}
                      <button
                        aria-label={"Quitar " + x}
                        onClick={() =>
                          setManagerTasks((a) => a.filter((_, n) => n !== i))
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                {error && (
                  <div className="form-error" role="alert">
                    {error}
                  </div>
                )}
                {decision && (
                  <div className="decision-box">
                    <label>
                      {decision === "changes"
                        ? "Observaciones para el vendedor"
                        : "Motivo del rechazo"}
                      <textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        autoFocus
                      />
                    </label>
                    <div>
                      <button
                        className="ghost"
                        onClick={() => setDecision(null)}
                      >
                        Cancelar
                      </button>
                      <button
                        className={
                          decision === "reject" ? "danger-button" : "secondary"
                        }
                        onClick={decide}
                        disabled={busy}
                      >
                        Confirmar
                      </button>
                    </div>
                  </div>
                )}
                {!decision && (
                  <div className="review-actions">
                    <button
                      className="danger-link"
                      onClick={() => setDecision("reject")}
                    >
                      Rechazar
                    </button>
                    <button
                      className="ghost-border"
                      onClick={() => setDecision("changes")}
                    >
                      Solicitar correcciones
                    </button>
                    <button
                      className="primary"
                      onClick={approve}
                      disabled={busy}
                    >
                      Aprobar visita
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="empty">
                {loadError
                  ? items.length
                    ? "Selecciona otra solicitud."
                    : "No se pudo mostrar la solicitud."
                  : "No quedan visitas pendientes de aprobación."}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
