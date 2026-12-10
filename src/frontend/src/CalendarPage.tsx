import { useEffect, useMemo, useState } from "react";
import { visitApi } from "./api";
import type { Visit } from "./api";

const sample = [
  {
    id: 1,
    startsAt: "2026-12-09T09:30:00-03:00",
    endsAt: "2026-12-09T10:30:00-03:00",
    location: "Quilicura",
    objective: "Levantamiento nueva línea",
    status: "Aprobada",
    client: {
      id: 1,
      taxId: "",
      businessName: "Andes Industrial",
      isActive: true,
      contacts: [],
    },
  },
  {
    id: 2,
    startsAt: "2026-12-10T11:00:00-03:00",
    endsAt: "2026-12-10T12:00:00-03:00",
    location: "San Antonio",
    objective: "Revisión técnica",
    status: "Pendiente",
    client: {
      id: 2,
      taxId: "",
      businessName: "Puerto Norte",
      isActive: true,
      contacts: [],
    },
  },
  {
    id: 3,
    startsAt: "2026-12-11T15:30:00-03:00",
    endsAt: "2026-12-11T16:30:00-03:00",
    location: "Rancagua",
    objective: "Presentación de propuesta",
    status: "Borrador",
    client: {
      id: 3,
      taxId: "",
      businessName: "Los Robles",
      isActive: true,
      contacts: [],
    },
  },
  {
    id: 4,
    startsAt: "2026-12-17T10:00:00-03:00",
    endsAt: "2026-12-17T11:30:00-03:00",
    location: "Santiago",
    objective: "Seguimiento comercial",
    status: "Aprobada",
    client: {
      id: 4,
      taxId: "",
      businessName: "TecnoSur",
      isActive: true,
      contacts: [],
    },
  },
] as unknown as Visit[];
const names = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const statusName = (status: number | string) =>
  typeof status === "string"
    ? status
    : ["Borrador", "Pendiente", "Corrección", "Rechazada", "Aprobada"][
        status
      ] || "Programada";
const tone = (s: number | string) => {
  const n = statusName(s);
  return n === "Aprobada"
    ? "approved"
    : n === "Pendiente"
      ? "pending"
      : "draft";
};
const dateKey = (value: string) => value.slice(0, 10);

export default function CalendarPage({
  onNewVisit,
  onOpenVisit,
}: {
  onNewVisit: (date: string) => void;
  onOpenVisit: (visit: Visit) => void;
}) {
  const [mode, setMode] = useState<"month" | "week">("month"),
    [items, setItems] = useState(sample),
    [offline, setOffline] = useState(false),
    [filter, setFilter] = useState("Todas");
  useEffect(() => {
    visitApi
      .list()
      .then(setItems)
      .catch(() => setOffline(true));
  }, []);
  const visible = useMemo(
    () =>
      filter === "Todas"
        ? items
        : items.filter((v) => statusName(v.status) === filter),
    [items, filter],
  );
  const days = Array.from({ length: 35 }, (_, i) => {
    const day = i;
    return day >= 1 && day <= 31 ? day : null;
  });
  const weekDays = [7, 8, 9, 10, 11, 12, 13];
  return (
    <div className="calendar-page">
      {offline && (
        <div className="offline-note">
          Calendario demostrativo: la API no está disponible.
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
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>Todas</option>
            <option>Aprobada</option>
            <option>Pendiente</option>
            <option>Borrador</option>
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
              <button
                className={`day-cell ${day === 8 ? "today-cell" : ""}`}
                key={i}
                disabled={!day}
                onDoubleClick={() =>
                  day && onNewVisit(`2026-12-${String(day).padStart(2, "0")}`)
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
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenVisit(v);
                            }}
                            onDoubleClick={(event) => event.stopPropagation()}
                          >
                            <time>
                              {new Date(v.startsAt).toLocaleTimeString(
                                "es-CL",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </time>
                            <b>
                              {v.client?.tradeName ||
                                v.client?.businessName ||
                                "Cliente"}
                            </b>
                          </button>
                        ))}
                    </div>
                    <span
                      className="add-day"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNewVisit(`2026-12-${String(day).padStart(2, "0")}`);
                      }}
                    >
                      +
                    </span>
                  </>
                )}
              </button>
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
                className={d === 8 ? "current" : ""}
                onClick={() =>
                  onNewVisit(`2026-12-${String(d).padStart(2, "0")}`)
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
                          new Date(v.startsAt).getDate() === d &&
                          new Date(v.startsAt).getHours() === hour,
                      )
                      .map((v) => (
                        <button
                          className={`week-event ${tone(v.status)}`}
                          key={v.id}
                          onClick={() => onOpenVisit(v)}
                        >
                          <b>{v.client?.tradeName || v.client?.businessName}</b>
                          <small>
                            {new Date(v.startsAt).toLocaleTimeString("es-CL", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </small>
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
        <small>Doble clic en un día para planificar una visita.</small>
      </div>
    </div>
  );
}
