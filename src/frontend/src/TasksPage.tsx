import { useEffect, useState } from "react";
import { taskApi, type TaskList } from "./api";
import "./TasksPage.css";
import PlanTask from "./PlanTask";

const filters = [
  ["all", "Todas"],
  ["plans", "Planes de acción"],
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
  const [assignment,select]=useState<number>();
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
      {assignment && <PlanTask id={assignment} personal={personal} close={saved=>{
        select(undefined);
        if(saved)setRetry(n=>n+1);
      }}/>}
      <div className="task-intro">
        <div>
          <p>{filter === "followup"
            ? "Seguimientos acordados al cerrar una visita."
            : personal
              ? "Aquí tienes lo que requiere tu atención."
              : "Aquí tienes lo que requiere atención del equipo."}</p>
          <small>{filter === "followup"
            ? "Abre la visita para revisar el acuerdo y continuar el seguimiento."
            : "Ordenadas por fecha límite para ayudarte a decidir qué hacer primero."}</small>
        </div>
        {data && <span className="task-total">{data.total} {data.total === 1 ? "tarea" : "tareas"}</span>}
      </div>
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
            : filter === "all" || filter === "plans"
              ? "No hay tareas pendientes."
              : filter === "overdue"
                ? "No hay tareas vencidas."
                : "No hay tareas en curso."}
        </p>
      ) : (
        <>
          <ul>
            {data.rows.map((task) => (
              <li key={(task.visitId==null?"plan":"visit")+task.id}>
                <div>
                  <small className="task-context">
                    {task.client}
                    {task.visitId==null ? (task.client?" · ":"")+"Plan de acción · "+task.planName+" · Prioridad "+task.priority : " · Visita #" + task.visitId}
                  </small>
                  <h2>{task.title}</h2>
                  <div className="task-meta">
                    <span className={`task-state ${task.inProgress ? "is-active" : ""}`}>
                      {filter === "followup" ? "Seguimiento" : task.visitId == null ? "Pendiente de revisión" : task.inProgress ? "En curso" : "Por hacer"}
                    </span>
                    <span>{task.assignee || "Responsable no disponible"}</span>
                    {task.visitId == null && <span>Avance informado: {task.progress ?? 0}%</span>}
                  </div>
                  {task.original && (
                    <small>Tarea original: {task.original}</small>
                  )}
                </div>
                <div className={`task-due ${task.overdue ? "task-late" : ""}`}>
                  {task.dueAt ? (
                    <>
                      <strong>{task.overdue ? "Vencida" : "Fecha límite"}</strong>
                      <time dateTime={task.dueAt}>
                        {task.visitId==null?new Date(task.dueAt).toLocaleDateString("es-CL",{timeZone:"America/Santiago"}):date.format(new Date(task.dueAt))}
                      </time>
                    </>
                  ) : (
                    <><strong>Fecha límite</strong><span>Sin fecha</span></>
                  )}
                </div>
                {task.visitId==null?<button className="task-open" onClick={()=>select(task.id)}>Registrar avance</button>:<button className="task-open"
                  aria-label={"Ver tarea en la visita: " + task.title}
                  onClick={() => onOpen(task.visitId!, task.id)}
                >
                  Ver tarea en la visita
                </button>}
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
