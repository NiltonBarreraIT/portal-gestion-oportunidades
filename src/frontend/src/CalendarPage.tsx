import { visitState, visitStates } from "./visitGuide";
import { useEffect, useMemo, useState } from "react";
import { apiErrorMessage, visitApi } from "./api";
import type { Visit } from "./api";

const names = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const statusName = (status:number|string) => visitState(status)[1];
const tone = (s: number | string) => {
  const n = statusName(s);
  return n === "Aprobada"
    ? "approved"
    : n === "Pendiente de aprobación"
      ? "pending"
      : "draft";
};
const dateKey = (value: string) => new Date(value).toLocaleDateString('en-CA',{timeZone:'America/Santiago'});
const chileHour = (value:string) => Number(new Intl.DateTimeFormat('en-US',{hour:'2-digit',hourCycle:'h23',timeZone:'America/Santiago'}).format(new Date(value)));

export default function CalendarPage({
  refresh = 0,
  onNewVisit,
  onOpenVisit,
}: {
  onNewVisit?: (date: string) => void;
  refresh?: number;
  onOpenVisit: (visit: Visit) => void;
}) {
  const [mode, setMode] = useState<"month" | "week">("month"),
    [result, setResult] = useState<{refresh:number; items:Visit[]; error?:string}>(),
    [filter, setFilter] = useState("Todas");
  const loadError = result?.refresh === refresh ? result.error : undefined;
  useEffect(() => {
    let current = true;
    visitApi
      .list()
      .then(items => {
        if (!current) return;
        setResult({refresh, items});
      })
      .catch((error) => {
        if (!current) return;
        setResult({refresh, items:[], error:apiErrorMessage(error)});
      });
    return () => { current = false; };
  }, [refresh]);
  const visible = useMemo(
    () => {
      if (result?.refresh !== refresh) return [];
      return filter === "Todas"
        ? result.items
        : result.items.filter((v) => statusName(v.status) === filter);
    },
    [result, refresh, filter],
  );
  const days = Array.from({ length: 35 }, (_, i) => {
    const day = i;
    return day >= 1 && day <= 31 ? day : null;
  });
  const weekDays = [7, 8, 9, 10, 11, 12, 13];
  return (
    <div className="calendar-page">
      {loadError && (
        <div className="form-error" role="alert">
          {loadError}
        </div>
      )}
      <div className="calendar-toolbar">
        <div className="period-nav">
          <button aria-label="Mes anterior">‹</button>
          <h2>Diciembre 2026</h2>
          <button aria-label="Mes siguiente">›</button>
          <button className="today">Hoy</button>
        </div>
        <div className="calendar-controls">
          <select aria-label="Estado de la visita" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>Todas</option>
            {visitStates.map(([key,label]) => <option key={key}>{label}</option>)}
          </select>
          <div className="view-switch">
            <button
              className={mode === "month" ? "on" : ""}
              onClick={() => setMode("month")}
            >
              Mes
            </button>
            <button
              className={mode === "week" ? "on" : ""}
              onClick={() => setMode("week")}
            >
              Semana
            </button>
          </div>
        </div>
      </div>
      {mode === "month" ? (
        <section className="month-calendar panel">
          <div className="weekday-row">
            {names.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          <div className="month-grid">
            {days.map((day, i) => (
              <div
                className={`day-cell ${day === 8 ? "today-cell" : ""}`}
                key={i}
                aria-disabled={!day}
                onDoubleClick={() =>
                  day && onNewVisit?.(`2026-12-${String(day).padStart(2, "0")}`)
                }
              >
                {day && (
                  <>
                    <span className="day-number">{day}</span>
                    <div className="day-visits">
                      {visible
                        .filter(
                          (v) =>
                            dateKey(v.startsAt) ===
                            `2026-12-${String(day).padStart(2, "0")}`,
                        )
                        .map((v) => (
                          <button
                            className={`calendar-event ${tone(v.status)}`}
                            key={v.id}
                            title={visitState(v.status)[2]} aria-description={statusName(v.status)} aria-label={`Abrir visita de ${v.client?.tradeName || v.client?.businessName || "cliente sin nombre"}, a las ${new Date(v.startsAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenVisit(v);
                            }}
                            onDoubleClick={(event) => event.stopPropagation()}
                          >
                            <time>
                              {new Date(v.startsAt).toLocaleTimeString(
                                "es-CL",
                                { hour: "2-digit", minute: "2-digit", timeZone:"America/Santiago" },
                              )}
                            </time>
                            <b>
                              {v.client?.tradeName ||
                                v.client?.businessName ||
                                "Cliente"}
                            </b>
                            <small className="calendar-state">{statusName(v.status)}</small>
                          </button>
                        ))}
                    </div>
                    {onNewVisit && <button
                      type="button"
                      aria-label={`Planificar el ${day} de diciembre`}
                      className="add-day"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNewVisit?.(`2026-12-${String(day).padStart(2, "0")}`);
                      }}
                    >
                      +
                    </button>}
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="week-calendar panel">
          <div className="week-head">
            <span>Hora</span>
            {weekDays.map((d) => (
              <button
                key={d}
                disabled={!onNewVisit}
                className={d === 8 ? "current" : ""}
                onClick={() =>
                  onNewVisit?.(`2026-12-${String(d).padStart(2, "0")}`)
                }
              >
                <small>{names[(d - 7) % 7]}</small>
                <strong>{d}</strong>
              </button>
            ))}
          </div>
          <div className="week-body">
            {[8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((hour) => (
              <div className="time-row" key={hour}>
                <time>{String(hour).padStart(2, "0")}:00</time>
                {weekDays.map((d) => (
                  <div className="time-slot" key={d}>
                    {visible
                      .filter(
                        (v) =>
                          Number(dateKey(v.startsAt).slice(-2)) === d &&
                          chileHour(v.startsAt) === hour,
                      )
                      .map((v) => (
                        <button
                          className={`week-event ${tone(v.status)}`}
                          key={v.id}
                          title={visitState(v.status)[2]} aria-description={statusName(v.status)} aria-label={`Abrir visita de ${v.client?.tradeName || v.client?.businessName || "cliente sin nombre"}, a las ${new Date(v.startsAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}`}
                          onClick={() => onOpenVisit(v)}
                        >
                          <b>{v.client?.tradeName || v.client?.businessName}</b>
                          <small>
                            {new Date(v.startsAt).toLocaleTimeString("es-CL", {
                              hour: "2-digit",
                              minute: "2-digit",
                              timeZone:"America/Santiago",
                            })}
                          </small>
                          <small className="calendar-state">{statusName(v.status)}</small>
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="calendar-legend">
        <span>
          <i className="approved" />
          Aprobada
        </span>
        <span>
          <i className="pending" />
          Pendiente de aprobación
        </span>
        <span>
          <i className="draft" />
          Borrador
        </span>
        {onNewVisit && <small>Doble clic en un día para planificar una visita.</small>}
      </div>
    </div>
  );
}
