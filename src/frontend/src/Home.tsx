import { toChileFormParts } from "./visitDateTime";
import { guide } from "./visitGuide";
import { useEffect, useState } from "react";
import { homeApi, type HomeData, type HomeGroup, type HomeRow } from "./api";
import type { AppRole } from "./access";
import "./Home.css";
import PlanTask from "./PlanTask";

const dateOptions = {
  timeZone: "America/Santiago",
  day: "numeric",
  month: "short",
  year: "numeric",
} as const;
const planDate = new Intl.DateTimeFormat("es-CL", dateOptions);
const date = new Intl.DateTimeFormat("es-CL", {
  ...dateOptions,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
const stamp = (value?: string | null) =>
  value ? date.format(new Date(value)) : "Sin registro";

function overdueLabel(value: string) {
  const today = toChileFormParts(new Date().toISOString()).date;
  const due = toChileFormParts(value).date;
  const days = (Date.parse(today) - Date.parse(due)) / 86400000;
  if (days <= 0) return "Vencida hoy";
  return days === 1 ? "Vencida hace 1 día" : `Vencida hace ${days} días`;
}

function groupTasks(rows: HomeRow[]) {
  const groups: {
    client: string;
    day: string;
    overdue: boolean;
    tasks: HomeRow[];
  }[] = [];
  for (const row of rows) {
    const day = row.date ? toChileFormParts(row.date).date : "";
    const previous = groups.at(-1);
    if (
      previous &&
      previous.client === row.client &&
      previous.day === day &&
      previous.overdue === Boolean(row.overdue)
    ) {
      previous.tasks.push(row);
    } else {
      groups.push({
        client: row.client,
        day,
        overdue: Boolean(row.overdue),
        tasks: [row],
      });
    }
  }
  return groups;
}

type Props = {
  role: AppRole;
  refresh: string;
  review: () => void;
  openPlans?: () => void;
  open: (key: HomeGroup["key"], id: number, taskId?: number) => void;
};

export default function Home({
  role,
  refresh,
  review,
  open,
  openPlans,
}: Props) {
  const manager = role === "CommercialManager";
  const admin = role === "Administrator";
  const board = role === "Board";
  const [seller, setSeller] = useState("");
  const [assignment, select] = useState<number>();
  const [period, setPeriod] = useState("all");
  const [paging, setPaging] = useState({ section: "", page: 0 });
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([seller, period, paging, refresh, retry]);
  const [result, setResult] = useState<{ key: string; data?: HomeData }>();
  const data = result?.key === requestKey ? result.data : undefined;
  const failed = result?.key === requestKey && !data;
  const labels = {
    review: [
      "Solicitudes por aprobar",
      guide("PendingApproval", { canDecide: true }).action,
    ],
    correct: [
      "Visitas con observaciones",
      guide("ChangesRequested", { canEditPlanning: true }).action,
    ],
    reports: [
      "Informes pendientes",
      guide("ReportPending", { canClose: role === "Seller" }).action,
    ],
    tasks: [manager ? "Tareas vencidas" : "Mis tareas pendientes", "Ver tarea"],
    plans: ["Acciones pendientes", "Ver acción"],
    agenda: ["Mi agenda", "Ver visita"],
    errors: ["Cotizaciones con errores registrados", "Ver oportunidad"],
    done: ["Visitas realizadas", "Ver visita"],
    created: ["Oportunidades creadas", "Ver oportunidad"],
  };

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      period,
      section: paging.section,
      page: String(paging.page),
    });
    if (seller) params.set("sellerId", seller);
    homeApi
      .load(params.toString(), controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(result?.groups))
          throw new Error("Respuesta incompleta");
        setResult({ key: requestKey, data: result });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key: requestKey });
      });
    return () => controller.abort();
  }, [seller, period, paging, requestKey]);

  function list(group: HomeGroup) {
    const { key, rows, total, page, previous } = group;
    const [heading, action] = labels[key];
    const size = group.size ?? 5;
    const grouped = role === "Seller" && key === "tasks";
    function openRow(row: HomeRow) {
      if (row.planName) select(row.id);
      else if (row.taskId) open(key, row.id, row.taskId);
      else open(key, row.id);
    }
    const agenda = key === "agenda";
    const plans = key === "plans";
    const compact = role === "Seller" && key === "correct" && !total;
    return (
      <section className={`home-list home-${key}`} key={key}>
        <div className="home-heading">
          <h2>
            {compact ? (
              "Sin visitas con observaciones"
            ) : (
              <>
                {heading} <span>{total}</span>
              </>
            )}
          </h2>
          {plans && <button onClick={openPlans}>Ver todos los planes</button>}
          {!plans && total > size && (
            <div className="home-pages">
              <button
                disabled={!page}
                onClick={() => setPaging({ section: key, page: page - 1 })}
              >
                Anterior
              </button>
              {page * size + 1}–{page * size + rows.length} de {total}
              <button
                disabled={(page + 1) * size >= total}
                onClick={() => setPaging({ section: key, page: page + 1 })}
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
        {previous != null && <p>Mes anterior: {previous}</p>}
        {!total && !compact && (
          <p>
            {agenda
              ? "No tienes visitas próximas confirmadas. Puedes programar una nueva visita."
              : plans
                ? "No tienes acciones pendientes."
                : board
                  ? "Sin registros este mes."
                  : admin
                    ? "No hay errores registrados en las solicitudes."
                    : "Sin pendientes."}
          </p>
        )}
        <div className="home-entries">
          {grouped
            ? groupTasks(rows).map(({ client, overdue, tasks }, index) => (
                <div className="home-task-group" key={index}>
                  <h3>
                    {client}
                    <small>
                      {overdue && tasks[0].date && (
                        <strong className="plan-late">
                          {overdueLabel(tasks[0].date)} ·{" "}
                        </strong>
                      )}
                      {tasks[0].date
                        ? planDate.format(new Date(tasks[0].date))
                        : "Sin vencimiento"}
                    </small>
                  </h3>
                  {tasks.map((row) => (
                    <div className="home-task-line" key={row.taskId ?? row.id}>
                      {row.date && (
                        <time dateTime={row.date}>
                          {toChileFormParts(row.date).time}
                        </time>
                      )}
                      <span>{row.title}</span>
                      <button
                        onClick={() => openRow(row)}
                        aria-label={action + ": " + row.title}
                      >
                        {action}
                      </button>
                    </div>
                  ))}
                </div>
              ))
            : rows.map((row, i) => (
                <div className="home-row" key={i}>
                  <div>
                    <small>
                      {key === "tasks" && row.overdue && row.date && (
                        <strong className="plan-late">
                          {overdueLabel(row.date)} ·{" "}
                        </strong>
                      )}
                      {plans && (
                        <strong
                          className={row.overdue ? "plan-late" : undefined}
                        >
                          {row.overdue ? "Vencida · " : "Vence "}
                        </strong>
                      )}
                      {row.date && row.planName
                        ? planDate.format(new Date(row.date))
                        : row.date
                          ? stamp(row.date)
                          : "Sin vencimiento"}
                      {row.seller && role !== "Seller" && " · " + row.seller}
                    </small>
                    <strong>
                      {row.planName
                        ? [
                            row.planName,
                            row.client,
                            row.priority && "Prioridad " + row.priority,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : row.client}
                    </strong>
                    <span>{row.title}</span>
                    {plans && row.progress != null && (
                      <div className="home-progress">
                        <progress
                          aria-label={"Avance de " + row.title}
                          value={row.progress}
                          max={100}
                        />
                        <span>{row.progress}%</span>
                      </div>
                    )}
                    {key !== "reports" && row.visitStatus != null && (
                      <small>{guide(row.visitStatus).label}</small>
                    )}
                  </div>
                  <button onClick={() => openRow(row)}>
                    {row.planName ? "Ver acción" : action}
                  </button>
                </div>
              ))}
        </div>
      </section>
    );
  }

  const agenda = data?.groups.find((g) => g.key === "agenda");
  const plans = data?.groups.find((g) => g.key === "plans");
  const work = data?.groups.filter(
    (g) => g.key !== "agenda" && g.key !== "plans",
  );
  return (
    <div className="home">
      {assignment && (
        <PlanTask
          id={assignment}
          personal={role === "Seller"}
          close={(saved) => {
            select(undefined);
            if (saved) setRetry((n) => n + 1);
          }}
        />
      )}
      {(manager || admin) && (
        <div className="home-tools">
          <button className="primary" onClick={review}>
            Revisar pendientes
          </button>
          {manager && (
            <>
              <label>
                Vendedor
                <select
                  value={seller}
                  onChange={(e) => {
                    setSeller(e.target.value);
                    setPaging({ section: "", page: 0 });
                  }}
                >
                  <option value="">Todo el equipo</option>
                  {result?.data?.sellers?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fecha de visita
                <select
                  value={period}
                  onChange={(e) => {
                    setPeriod(e.target.value);
                    setPaging({ section: "", page: 0 });
                  }}
                >
                  <option value="all">Todas las fechas</option>
                  <option value="today">Hoy</option>
                  <option value="month">Este mes</option>
                </select>
              </label>
            </>
          )}
        </div>
      )}
      {failed ? (
        <div role="alert">
          No se pudo cargar el resumen.{" "}
          <button onClick={() => setRetry(retry + 1)}>Reintentar</button>
        </div>
      ) : !data ? (
        <p role="status">Cargando resumen…</p>
      ) : (
        <>
          {board && (
            <p>
              Mes en curso comparado con el mes anterior completo. Se cuentan
              las visitas cerradas o con informe pendiente según su fecha
              programada.
            </p>
          )}
          {role === "Seller" ? (
            <div className="home-day">
              {work?.map(list)}
              {agenda && list(agenda)}
              {plans && list(plans)}
            </div>
          ) : (
            <div className="home-columns">
              {board ? (
                work?.map(list)
              ) : (
                <>
                  <div>{work?.map(list)}</div>
                  {agenda && list(agenda)}
                  {admin && (
                    <section className="home-list">
                      <h2>Últimos registros</h2>
                      <dl>
                        <dt>Actualización del directorio</dt>
                        <dd>{stamp(data.directory)}</dd>
                        <dt>Recepción de estados de cotización</dt>
                        <dd>{stamp(data.quotes)}</dd>
                      </dl>
                      <p>
                        Estas fechas indican la última actividad registrada. No
                        confirman el estado actual de la conexión.
                      </p>
                    </section>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
