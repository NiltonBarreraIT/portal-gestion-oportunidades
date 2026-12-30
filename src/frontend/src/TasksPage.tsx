import { useEffect, useState } from "react";
import { taskApi, type TaskList, type PendingTask } from "./api";
import { overdueLabel, toChileFormParts } from "./visitDateTime";
import "./TasksPage.css";
import PlanTask from "./PlanTask";
import TaskFollowUp from "./TaskFollowUp";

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
});

function groupTasks(rows: PendingTask[]) {
  const groups: {
    source: string;
    day: string;
    overdue: boolean;
    tasks: PendingTask[];
  }[] = [];
  for (const task of rows) {
    const source =
      task.visitId == null
        ? [task.planName || "Plan de acción", task.client]
            .filter(Boolean)
            .join(" · ")
        : task.client + " · Visita #" + task.visitId;
    const day = task.dueAt ? toChileFormParts(task.dueAt).date : "";
    const previous = groups.at(-1);
    if (
      previous &&
      previous.source === source &&
      previous.day === day &&
      previous.overdue === task.overdue &&
      previous.tasks[0].assignee === task.assignee
    ) {
      previous.tasks.push(task);
    } else {
      groups.push({ source, day, overdue: task.overdue, tasks: [task] });
    }
  }
  return groups;
}

type Props = {
  personal: boolean;
  onOpenQuote?: (id: number) => void;
  refresh: number;
  onOpen: (visitId: number, taskId: number) => void;
};

export default function TasksPage({
  personal,
  refresh,
  onOpen,
  onOpenQuote,
}: Props) {
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("all");
  const state = (task: PendingTask) =>
    filter === "followup"
      ? "Seguimiento"
      : task.inProgress
        ? "En curso"
        : "Por hacer";
  const [page, setPage] = useState(0);
  const [followUp, setFollowUp] = useState<PendingTask>();
  const [notice, setNotice] = useState("");
  const [assignment, select] = useState<number>();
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
      {followUp && (
        <TaskFollowUp
          task={followUp}
          close={(saved) => {
            setFollowUp(undefined);
            if (saved) {
              setNotice("Seguimiento guardado.");
              setRetry((n) => n + 1);
            }
          }}
        />
      )}
      {assignment && (
        <PlanTask
          id={assignment}
          personal={personal}
          close={(saved) => {
            select(undefined);
            if (saved) setRetry((n) => n + 1);
          }}
        />
      )}
      <div className="task-toolbar">
        <div role="group" aria-label="Filtrar tareas" className="task-filters">
          {filters.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setNotice("");
                setFilter(value);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {data && data.total <= data.size && (
          <span className="task-total">
            {data.total} {data.total === 1 ? "tarea" : "tareas"}
          </span>
        )}
        {data && data.total > data.size && (
          <div className="task-pages">
            <button
              disabled={!data.page}
              onClick={() => setPage(data.page - 1)}
            >
              Anterior
            </button>
            <span>
              {data.page * data.size + 1}–
              {data.page * data.size + data.rows.length} de {data.total}
            </span>
            <button
              disabled={(data.page + 1) * data.size >= data.total}
              onClick={() => setPage(data.page + 1)}
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
      {notice && <div role="status">{notice}</div>}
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
        <div className="task-groups">
          {groupTasks(data.rows).map(({ source, overdue, tasks }, index) => {
            const { dueAt, assignee, contactName, contactPosition, quotes } =
              tasks[0];
            const sharedState =
              tasks[0].visitId != null &&
              tasks.every((t) => t.inProgress === tasks[0].inProgress);
            return (
              <section className="task-group" key={index}>
                <div className="task-group-head">
                  <h2>{source}</h2>
                  {sharedState && (
                    <span
                      className={
                        tasks[0].inProgress
                          ? "task-active"
                          : "task-shared-state"
                      }
                    >
                      {state(tasks[0])}
                    </span>
                  )}
                  {!personal && (
                    <span>{assignee || "Responsable no disponible"}</span>
                  )}
                  {contactName && (
                    <span>
                      {contactName}
                      {contactPosition && " · " + contactPosition}
                    </span>
                  )}
                  {onOpenQuote &&
                    quotes?.map((quote) => (
                      <button
                        key={quote.opportunityId}
                        className="task-quote"
                        title={quote.title}
                        onClick={() => onOpenQuote(quote.opportunityId)}
                      >
                        {quote.number
                          ? "Cotización " + quote.number
                          : "Cotización · " + quote.title}
                      </button>
                    ))}
                  <span className={overdue ? "task-late" : ""}>
                    {overdue && dueAt && (
                      <strong>{overdueLabel(dueAt)} · </strong>
                    )}
                    {dueAt ? date.format(new Date(dueAt)) : "Sin fecha límite"}
                  </span>
                </div>
                <ul>
                  {tasks.map((task) => (
                    <li
                      key={(task.visitId == null ? "plan" : "visit") + task.id}
                    >
                      <div className="task-title">
                        <h3>
                          {task.visitId == null ? (
                            task.title
                          ) : (
                            <button
                              className="task-link"
                              aria-label={
                                "Ver tarea en la visita: " + task.title
                              }
                              onClick={() => onOpen(task.visitId!, task.id)}
                            >
                              {task.title}
                            </button>
                          )}
                        </h3>
                        {task.original && (
                          <small>Tarea original: {task.original}</small>
                        )}
                      </div>
                      <div className="task-meta">
                        {task.visitId == null ? (
                          <>
                            {task.priority && (
                              <span>Prioridad {task.priority}</span>
                            )}
                            <span className="task-progress">
                              <progress
                                aria-label={"Avance de " + task.title}
                                value={task.progress ?? 0}
                                max={100}
                              />
                              {task.progress ?? 0}%
                            </span>
                          </>
                        ) : (
                          <>
                            {!sharedState && (
                              <span
                                className={task.inProgress ? "task-active" : ""}
                              >
                                {state(task)}
                              </span>
                            )}
                            {task.dueAt && (
                              <time dateTime={task.dueAt}>
                                {toChileFormParts(task.dueAt).time}
                              </time>
                            )}
                          </>
                        )}
                      </div>
                      {task.visitId == null ? (
                        <button
                          className="task-open"
                          onClick={() => select(task.id)}
                        >
                          Registrar avance
                        </button>
                      ) : (
                        personal &&
                        task.version != null && (
                          <button
                            className="task-open task-follow-button"
                            aria-label={"Registrar seguimiento: " + task.title}
                            onClick={() => {
                              setNotice("");
                              setFollowUp(task);
                            }}
                          >
                            Seguimiento
                          </button>
                        )
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
