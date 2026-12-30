import { useEffect, useState } from "react";
import { visitState, visitStates } from "./visitGuide";
import { apiErrorMessage, visitApi, type Visit } from "./api";
import { toChileFormParts } from "./visitDateTime";
import "./CalendarPage.css";

const names = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
// Use UTC arithmetic on civil dates so moving one day never crosses a DST gap.
const keyOf = (date: Date) => date.toISOString().slice(0, 10);
const todayInChile = () => toChileFormParts(new Date().toISOString()).date;
const dayOf = (key: string) => new Date(key + "T00:00:00Z");
function shift(day: Date, delta: number) {
  const next = new Date(day);
  next.setUTCDate(day.getUTCDate() + delta);
  return next;
}
const monthName = new Intl.DateTimeFormat("es-CL", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const longDate = new Intl.DateTimeFormat("es-CL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default function CalendarPage({
  refresh = 0,
  teamView = false,
  onNewVisit,
  onOpenVisit,
}: {
  refresh?: number;
  teamView?: boolean;
  onNewVisit?: (date: string) => void;
  onOpenVisit: (visit: Visit) => void;
}) {
  const [openDay, setOpenDay] = useState<string>();
  const [mode, setMode] = useState<"month" | "week">("month");
  const [today, setToday] = useState(todayInChile);
  const [cursor, setCursor] = useState<string>();
  const [allDays, setAllDays] = useState(false);
  const [seller, setSeller] = useState("");
  const [filter, setFilter] = useState("Todas");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    items: Visit[];
    error?: string;
  }>();
  const requestKey = refresh + ":" + retry;
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayInChile()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let current = true;
    visitApi
      .list(undefined, true)
      .then((items) => {
        if (current) setResult({ key: requestKey, items });
      })
      .catch((error) => {
        if (current)
          setResult({
            key: requestKey,
            items: [],
            error: apiErrorMessage(error),
          });
      });
    return () => {
      current = false;
    };
  }, [requestKey]);
  const focus = dayOf(cursor ?? today);
  const month = mode === "month";
  const offset = (focus.getUTCDay() + 6) % 7;
  const first = shift(focus, month ? 1 - focus.getUTCDate() : -offset);
  const start = keyOf(first);
  const monthStart = (delta: number) =>
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + delta, 1));
  const end = keyOf(month ? monthStart(1) : shift(first, 7));
  const count = month ? shift(monthStart(1), -1).getUTCDate() : 7;
  const leading = month ? (first.getUTCDay() + 6) % 7 : 0;
  const title = month
    ? monthName.format(first)
    : shortDate.formatRange(first, shift(first, 6));
  const move = (direction: number) =>
    setCursor(
      keyOf(month ? monthStart(direction) : shift(focus, direction * 7)),
    );
  const loaded = result?.key === requestKey;
  const sellers = new Map<number, string>();
  const grouped = new Map<string, Visit[]>();
  if (loaded)
    for (const v of result.items) {
      if (teamView) {
        sellers.set(v.sellerId, v.sellerName || "Vendedor " + v.sellerId);
        if (seller && seller !== String(v.sellerId)) continue;
      }
      const key = toChileFormParts(v.startsAt).date;
      if (
        key < start ||
        key >= end ||
        (filter !== "Todas" && visitState(v.status)[1] !== filter)
      )
        continue;
      const entries = grouped.get(key) ?? [];
      entries.push(v);
      grouped.set(key, entries);
    }
  return (
    <div className="calendar-page">
      <div className="calendar-toolbar">
        <div className="period-nav">
          <button
            aria-label={month ? "Mes anterior" : "Semana anterior"}
            onClick={() => move(-1)}
          >
            ‹
          </button>
          <h2 aria-live="polite">{title}</h2>
          <button
            aria-label={month ? "Mes siguiente" : "Semana siguiente"}
            onClick={() => move(1)}
          >
            ›
          </button>
          <button
            className="today"
            onClick={() => {
              setToday(todayInChile());
              setCursor(undefined);
            }}
          >
            Hoy
          </button>
        </div>
        <div className="calendar-controls">
          {teamView && (
            <select
              aria-label="Vendedor"
              value={seller}
              onChange={(e) => setSeller(e.target.value)}
            >
              <option value="">Todos los vendedores</option>
              {Array.from(sellers)
                .sort((a, b) => a[1].localeCompare(b[1], "es"))
                .map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
            </select>
          )}
          <select
            aria-label="Estado de la visita"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option>Todas</option>
            {visitStates.map(([key, label]) => (
              <option key={key}>{label}</option>
            ))}
          </select>
          <div className="view-switch">
            <button
              className={month ? "on" : ""}
              aria-pressed={month}
              onClick={() => setMode("month")}
            >
              Mes
            </button>
            <button
              className={!month ? "on" : ""}
              aria-pressed={!month}
              onClick={() => setMode("week")}
            >
              Semana
            </button>
          </div>
        </div>
      </div>
      {!loaded ? (
        <p role="status">Cargando visitas…</p>
      ) : result.error ? (
        <div role="alert" className="form-error">
          {result.error}{" "}
          <button className="secondary" onClick={() => setRetry((x) => x + 1)}>
            Reintentar
          </button>
        </div>
      ) : (
        <p className="period-hint">
          {teamView ? "Calendario del equipo. " : "Mis visitas. "}
          {grouped.size === 0
            ? filter === "Todas" && !seller
              ? "No hay visitas en este periodo. "
              : "No hay visitas con estos filtros en el periodo. "
            : "Horarios de Santiago. "}
          {onNewVisit && "Usa + para programar una visita en la fecha elegida."}
        </p>
      )}
      {month && grouped.size > 0 && onNewVisit && (
        <button
          className="show-days secondary"
          aria-pressed={allDays}
          onClick={() => setAllDays(!allDays)}
        >
          {allDays ? "Volver a la agenda" : "Mostrar todas las fechas"}
        </button>
      )}
      <section
        className={
          "period-calendar panel " +
          (month ? "period-month" : "period-week") +
          (allDays || grouped.size === 0 ? " all-days" : "")
        }
        aria-label={title}
      >
        <div className="weekday-row" aria-hidden="true">
          {names.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="month-grid">
          {Array.from({ length: leading }, (_, i) => (
            <div className="date-spacer" aria-hidden="true" key={i} />
          ))}
          {Array.from({ length: count }, (_, i) => {
            const day = shift(first, i),
              key = keyOf(day),
              name = longDate.format(day);
            const entries = grouped.get(key) ?? [];
            const renderVisits = () =>
              entries
                .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
                .map((v) => {
                  const [state, label, hint] = visitState(v.status);
                  const client =
                    v.client?.tradeName || v.client?.businessName || "Cliente";
                  const hour = toChileFormParts(v.startsAt).time;
                  const owner = teamView
                    ? sellers.get(v.sellerId)
                    : v.isAttendee
                      ? v.sellerName
                      : undefined;
                  const description = [
                    client,
                    v.isAttendee && "Asistente",
                    owner,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <button
                      key={v.id}
                      className="period-event"
                      data-state={state}
                      title={
                        hour +
                        " · " +
                        description +
                        " · " +
                        label +
                        " — " +
                        hint
                      }
                      aria-label={
                        "Abrir visita de " +
                        description +
                        ", " +
                        name +
                        " a las " +
                        hour +
                        ", " +
                        label
                      }
                      onClick={(event) => {
                        event.currentTarget.closest("dialog")?.close();
                        onOpenVisit(v);
                      }}
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <time>{hour}</time>
                      <b>
                        {v.isAttendee && <small>Asistente · </small>}
                        <span className="visit-client">{client}</span>
                        {owner && <small> · {owner}</small>}
                      </b>
                      <span>{label}</span>
                    </button>
                  );
                });

            return (
              <div
                className={"period-day" + (today === key ? " current-day" : "")}
                data-count={Math.min(entries.length, 3)}
                key={key}
                onDoubleClick={() => onNewVisit?.(key)}
              >
                <div className="period-day-head">
                  <time
                    dateTime={key}
                    aria-current={today === key ? "date" : undefined}
                    aria-label={name}
                  >
                    <span>{day.getUTCDate()}</span>
                    <b>{name}</b>
                  </time>
                  {onNewVisit && (
                    <button
                      type="button"
                      aria-label={"Planificar el " + name}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onClick={() => onNewVisit(key)}
                    >
                      +
                    </button>
                  )}
                </div>
                <div className="day-visits">{renderVisits()}</div>
                {entries.length > 0 && (
                  <>
                    <button
                      className="day-summary"
                      onClick={(event) => {
                        event.currentTarget.parentElement
                          ?.querySelector("dialog")
                          ?.showModal();
                        setOpenDay(key);
                      }}
                      onDoubleClick={(event) => event.stopPropagation()}
                      aria-label={`Ver ${entries.length} visitas del ${name}`}
                    >
                      {entries.length}{" "}
                      {entries.length === 1 ? "visita" : "visitas"}
                    </button>
                    <dialog
                      className="day-dialog"
                      aria-label={name}
                      onClose={() => setOpenDay(undefined)}
                      onDoubleClick={(event) => event.stopPropagation()}
                    >
                      <form method="dialog">
                        <strong>{name}</strong>
                        <button className="secondary">Cerrar</button>
                      </form>
                      {openDay === key && renderVisits()}
                    </dialog>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
