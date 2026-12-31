import { quoteState, quoteLabel, stageNumber } from "./commercialFlow";
import { useEffect, useState } from "react";
import { apiErrorMessage, opportunityApi, type Opportunity } from "./api";

const columns = [
  { id: 0, name: "Detectadas", hint: "Necesidad identificada" },
  { id: 1, name: "Levantamiento", hint: "Comprendiendo alcance" },
  { id: 2, name: "Esperando información", hint: "Pendiente del cliente" },
  { id: 3, name: "Evaluación", hint: "Validando solución" },
  { id: 4, name: "Lista para cotizar", hint: "Preparada para cotización" },
];
const priority: Record<string, string> = {
  0: "Baja",
  1: "Normal",
  2: "Alta",
  Low: "Baja",
  Normal: "Normal",
  High: "Alta",
};
const when = (value: string) =>
  new Date(value).toLocaleString("es-CL", {
    timeZone:"America/Santiago",
    day: "2-digit",
    month: "short",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });

function followUpTime(item: Opportunity) {
  const time = Date.parse(item.followUpAt);
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

function Card({
  item,
  onOpen,
  onReport,
  now,
  compact = false,
}: {
  compact?: boolean;
  item: Opportunity;
  onReport?: (visitId: number) => void;
  onOpen?: (id: number) => void;
  now: number;
}) {
  const deadline = followUpTime(item);
  const overdue = stageNumber(item.stage) !== 6 && deadline < now;
  const origin = (
    <>
          <div className="pipeline-visit">
            <p>Visita #{item.visitId}{item.visitStartsAt && " · " + new Date(item.visitStartsAt).toLocaleDateString("es-CL", {
              timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric",
            })}</p>
            {onReport && <button className="pipeline-report" type="button" onClick={event => {
              event.stopPropagation();
              onReport(item.visitId);
            }}>Ver informe</button>}
          </div>
          <h4>Necesidad</h4>
          <p className="pipeline-need">{item.needs?.trim() || item.description?.trim() || "Necesidad sin registrar"}</p>
    </>
  );
  const followUp = (
    <>
      <strong>
        {item.nextAction || "Definir próximo paso comercial"}
      </strong>
      {stageNumber(item.stage) < 5 && !Number.isFinite(deadline) && <span>Sin fecha de seguimiento</span>}
      {Number.isFinite(deadline) && (
        <time
          className={overdue ? "is-overdue" : ""}
          dateTime={item.followUpAt}
        >
          {overdue ? "Vencida · " : "Seguimiento · "}
          {when(item.followUpAt)}
        </time>
      )}
    </>
  );
  if (compact) {
    return (
      <details className="pipeline-card compact-card">
        <summary>
          <span>{item.clientName}</span>
          <b>{item.title}</b>
          {followUp}
        </summary>
        <div className="compact-details">
          {origin}
          <button type="button" onClick={() => onOpen?.(item.id)}>Ver oportunidad</button>
        </div>
      </details>
    );
  }
  return (
    <article className="pipeline-card" onClick={() => onOpen?.(item.id)}>
      <div>
        <span>
          Prioridad {priority[String(item.priority)] || item.priority}
        </span>
        <small>{item.sellerName}</small>
      </div>
      <h3>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpen?.(item.id);
          }}
        >
          {item.title}
        </button>
      </h3>
      <p>{item.clientName}</p>
      <p>Contacto cliente: {item.contactName || "Sin contacto específico"}</p>
      {stageNumber(item.stage) < 5 && (
        <>
          {origin}
          <h4>Próxima acción</h4>
        </>
      )}
      {followUp}
    </article>
  );
}

export default function OpportunitiesPage({
  onOpen,
  onReport,
}: {
  onReport?: (visitId: number) => void;
  onOpen?: (id: number) => void;
}) {
  const [items, setItems] = useState<Opportunity[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [retry,setRetry]=useState(0);
  const [compact, setCompact] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active=true;
    opportunityApi
      .list()
      .then(data=>{if(active)setItems(data)})
      .catch((e) => {if(active)setError(apiErrorMessage(e))})
      .finally(() => {if(active)setLoading(false)});
    return ()=>{active=false};
  }, [retry]);
  useEffect(() => {
    const updateClock = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    const timer = window.setInterval(updateClock, 30_000);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, []);
  const transferred = items.filter((x) => Boolean(quoteState(x))),
    active = items.filter((x) => !quoteState(x) && stageNumber(x.stage) < 5),
    paused = items.filter((x) => !quoteState(x) && stageNumber(x.stage) === 5),
    lost = items.filter((x) => !quoteState(x) && stageNumber(x.stage) === 6),
    overdue = active.filter(
      (x) => followUpTime(x) < now,
    ).length;
  return (
    <section className="opportunities-page">
      <div className="pipeline-heading">
        <div>
          <p>Gestión comercial</p>
          <h2>Embudo de oportunidades</h2>
          <span>La próxima acción mantiene cada negocio en movimiento.</span>
        </div>
        <div className="pipeline-view" role="group" aria-label="Vista del embudo">
          <button type="button" aria-pressed={!compact} onClick={() => setCompact(false)}>Tarjetas</button>
          <button type="button" aria-pressed={compact} onClick={() => setCompact(true)}>Vista compacta</button>
        </div>
        <div>
          <strong>{active.length}</strong>
          <span>abiertas</span>
        </div>
        <div className={overdue ? "has-overdue" : ""}>
          <strong>{overdue}</strong>
          <span>vencidas</span>
        </div>
      </div>
      {loading && <p role="status">Cargando oportunidades…</p>}
      {error && (
        <div className="form-error" role="alert">
          {error} <button className="secondary" onClick={()=>{setError("");setLoading(true);setRetry(x=>x+1)}}>Reintentar</button>
        </div>
      )}
      {!loading && !error && !items.length && (
        <div className="opportunities-empty">
          <h3>Aún no hay oportunidades</h3>
          <p>Crea una desde una visita cerrada para comenzar el seguimiento.</p>
        </div>
      )}
      {!!active.length && (
        <div className="pipeline-board">
          {columns.map((column) => {
            const cards = active
              .filter(item => stageNumber(item.stage) === column.id)
              .sort((a, b) => followUpTime(a) - followUpTime(b) || a.id - b.id);
            return (
              <section key={column.id} className="pipeline-column">
                <header>
                  <div>
                    <h3>{column.name}</h3>
                    <small>{column.hint}</small>
                  </div>
                  <span>{cards.length}</span>
                </header>
                <div>
                  {cards.map((item) => (
                    <Card key={item.id} item={item} onOpen={onOpen} onReport={onReport} now={now} compact={compact} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {!!transferred.length && (
        <section className="pipeline-closed pipeline-transferred">
          <h3>Solicitudes de cotización</h3>
          <div className="quote-rows">
            {transferred.map(item => (
              <button key={item.id} type="button" className="quote-row"
                aria-label={[item.clientName, item.title, item.quoteNumber || "Número pendiente", quoteLabel(item)].join(" ")}
                onClick={() => onOpen?.(item.id)}>
                <span>{item.clientName}</span>
                <strong>{item.title}</strong>
                <span>{item.quoteNumber || "Número pendiente"}</span>
                <span>{quoteLabel(item)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {(paused.length > 0 || lost.length > 0) && (
        <section className="pipeline-closed">
          <h3>Fuera del embudo activo</h3>
          <div>
            {paused.map((item) => (
              <Card key={item.id} item={item} onOpen={onOpen} now={now} />
            ))}
            {lost.map((item) => (
              <Card key={item.id} item={item} onOpen={onOpen} now={now} />
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
