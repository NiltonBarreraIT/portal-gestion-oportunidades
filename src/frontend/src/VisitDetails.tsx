import type { Visit } from "./api";

const dateTime = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  hourCycle: "h23",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export default function VisitDetails({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  return (
    <div className="backdrop" onMouseDown={onClose}>
      <section
        className="modal visit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-details-title"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className="modal-head">
          <div>
            <p>Visita #{visit.id}</p>
            <h2 id="visit-details-title">{visit.client?.tradeName || visit.client?.businessName || "Detalle de visita"}</h2>
          </div>
          <button type="button" autoFocus aria-label="Cerrar detalle de visita" onClick={onClose}>×</button>
        </div>
        <div className="review-block">
          <h3>Horario y lugar</h3>
          <p><strong>Horario:</strong> {dateTime.formatRange(new Date(visit.startsAt), new Date(visit.endsAt))}</p>
          <p><strong>Lugar:</strong> {visit.location}</p>
        </div>
        <div className="review-block">
          <h3>Objetivo</h3>
          <p>{visit.objective}</p>
          <h3>Actividades planificadas</h3>
          <p>{visit.plannedActivities}</p>
        </div>
        {!!visit.tasks?.length && (
          <div className="review-block">
            <h3>Tareas</h3>
            <ul>{visit.tasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>
          </div>
        )}
      </section>
    </div>
  );
}
