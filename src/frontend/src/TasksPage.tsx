import { useEffect, useState } from "react";
import { taskApi, type TaskList } from "./api";
import "./TasksPage.css";

const filters = [
  ["all", "Todas"],
  ["overdue", "Vencidas"],
  ["progress", "En curso"],
  ["followup", "Después del cierre"],
] as const;

const date = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type Props = {
  personal: boolean;
  refresh: number;
  onOpen: (visitId: number, taskId: number) => void;
};

export default function TasksPage({ personal, refresh, onOpen }: Props) {
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("all");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: TaskList }>();
  const key = [filter, page, retry, refresh].join(":");
  const loaded = result?.key === key;
  const data = loaded ? result.data : undefined;
  useEffect(() => {
    const controller = new AbortController();
    taskApi
      .list(filter, page, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key });
      });
    return () => controller.abort();
  }, [key, filter, page]);

  return (
    <section className="task-work" aria-label="Tareas pendientes">
      {filter === "followup" ? (
        <p>
          Seguimientos registrados al cerrar una visita. Abre la visita para
          consultar el acuerdo original y sus oportunidades.
        </p>
      ) : (
        <p>
          {personal
            ? "Tareas que tienes pendientes en tus visitas activas."
            : "Tareas pendientes del equipo en visitas activas."}{" "}
          Las más urgentes aparecen primero.
        </p>
      )}
      <div role="group" aria-label="Filtrar tareas" className="task-filters">
        {filters.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => {
              setFilter(value);
              setPage(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {!loaded ? (
        <p role="status">Cargando tareas…</p>
      ) : !data ? (
        <div role="alert">
          No se pudieron cargar las tareas.{" "}
          <button onClick={() => setRetry(retry + 1)}>Reintentar</button>
        </div>
      ) : !data.total ? (
        <p role="status">
          {filter === "followup"
            ? "No hay seguimientos registrados al cierre."
            : filter === "all"
              ? "No hay tareas pendientes en las visitas activas."
              : filter === "overdue"
                ? "No hay tareas vencidas."
                : "No hay tareas en curso."}
        </p>
      ) : (
        <>
          <p role="status">
            {data.total === 1 ? "1 tarea" : data.total + " tareas"}
          </p>
          <ul>
            {data.rows.map((task) => (
              <li key={task.id}>
                <div>
                  <small>
                    {task.client}
                    {" · Visita #" + task.visitId}
                  </small>
                  <h2>{task.title}</h2>
                  <span>
                    {filter === "followup"
                      ? "Seguimiento"
                      : task.inProgress
                        ? "En curso"
                        : "Por hacer"}{" "}
                    · {task.assignee || "Responsable no disponible"}
                  </span>
                  {task.original && (
                    <small>Tarea original: {task.original}</small>
                  )}
                </div>
                <div className={task.overdue ? "task-late" : ""}>
                  {task.dueAt ? (
                    <>
                      <strong>{task.overdue ? "Vencida" : "Vence"}</strong>
                      <time dateTime={task.dueAt}>
                        {date.format(new Date(task.dueAt))}
                      </time>
                    </>
                  ) : (
                    "Sin vencimiento"
                  )}
                </div>
                <button
                  aria-label={"Ver tarea en la visita: " + task.title}
                  onClick={() => onOpen(task.visitId, task.id)}
                >
                  Ver tarea en la visita
                </button>
              </li>
            ))}
          </ul>
          {data.total > data.size && (
            <div className="task-pages">
              <button
                disabled={!data.page}
                onClick={() => setPage(data.page - 1)}
              >
                Anterior
              </button>
              <span>
                Página {data.page + 1} de {Math.ceil(data.total / data.size)}
              </span>
              <button
                disabled={(data.page + 1) * data.size >= data.total}
                onClick={() => setPage(data.page + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
