import { useEffect, useState } from "react";
import { visitApi } from "./api";
import type { Visit } from "./api";

const sample = [
  {
    id: 21,
    clientId: 1,
    sellerId: 1,
    startsAt: "2026-12-10T11:00:00-03:00",
    endsAt: "2026-12-10T12:00:00-03:00",
    location: "Planta San Antonio",
    objective: "Validar requerimientos para renovación de equipos",
    plannedActivities: "Recorrido técnico y reunión con operaciones",
    tasks: [
      {
        id: 1,
        title: "Preparar ficha técnica",
        dueAt: "2026-12-09T18:00:00-03:00",
      },
    ],
    status: 1,
    client: {
      id: 1,
      taxId: "76.541.320-8",
      businessName: "Puerto Norte",
      isActive: true,
      contacts: [],
    },
  },
  {
    id: 22,
    clientId: 2,
    sellerId: 1,
    startsAt: "2026-12-12T09:30:00-03:00",
    endsAt: "2026-12-12T11:00:00-03:00",
    location: "Rancagua",
    objective: "Presentar solución de automatización",
    plannedActivities: "Presentación, levantamiento y acuerdos",
    tasks: [],
    status: 1,
    client: {
      id: 2,
      taxId: "76.887.210-2",
      businessName: "Agrícola Los Robles",
      isActive: true,
      contacts: [],
    },
  },
] as Visit[];

export default function ApprovalsPage({
  onDone,
}: {
  onDone: (message: string) => void;
}) {
  const [items, setItems] = useState(sample),
    [selected, setSelected] = useState<Visit | null>(sample[0]),
    [task, setTask] = useState(""),
    [managerTasks, setManagerTasks] = useState<string[]>([]),
    [decision, setDecision] = useState<"changes" | "reject" | null>(null),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [offline, setOffline] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    visitApi
      .list(1)
      .then((data) => {
        setItems(data);
        setSelected(data[0] || null);
      })
      .catch(() => setOffline(true));
  }, []);
  const removeCurrent = (message: string) => {
    setItems((x) => x.filter((v) => v.id !== selected?.id));
    const next = items.find((v) => v.id !== selected?.id) || null;
    setSelected(next);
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
          assigneeId: selected.sellerId,
          dueAt: selected.startsAt,
        })),
      );
      removeCurrent("Visita aprobada y agregada al calendario");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo aprobar la visita.",
      );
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
      setError(
        e instanceof Error ? e.message : "No se pudo registrar la decisión.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="approvals-page">
      {offline && (
        <div className="offline-note">
          Bandeja demostrativa: inicia la API para registrar decisiones.
        </div>
      )}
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
              className={`approval-item ${selected?.id === v.id ? "selected" : ""}`}
              onClick={() => {
                setSelected(v);
                setManagerTasks([]);
                setDecision(null);
              }}
            >
              <time>
                <b>{new Date(v.startsAt).getDate()}</b>
                <small>DIC</small>
              </time>
              <span>
                <strong>{v.client?.tradeName || v.client?.businessName}</strong>
                <small>
                  {new Date(v.startsAt).toLocaleTimeString("es-CL", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {v.location}
                </small>
                <small>Solicitada por Nicolás Castro</small>
              </span>
            </button>
          ))}
        </section>
        <section className="approval-review panel">
          {selected ? (
            <>
              <div className="review-title">
                <div>
                  <small>Solicitud #{selected.id}</small>
                  <h2>
                    {selected.client?.tradeName ||
                      selected.client?.businessName}
                  </h2>
                  <p>
                    {new Date(selected.startsAt).toLocaleDateString("es-CL", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}{" "}
                    · {selected.location}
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
                      onClick={() =>
                        setManagerTasks((a) => a.filter((_, n) => n !== i))
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              {error && <div className="form-error">{error}</div>}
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
                    <button className="ghost" onClick={() => setDecision(null)}>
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
                <button className="primary" onClick={approve} disabled={busy}>
                  Aprobar visita
                </button>
              </div>
            </>
          ) : (
            <div className="empty">
              No quedan visitas pendientes de aprobación.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
