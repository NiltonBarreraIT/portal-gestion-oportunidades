import { useState } from "react";
import "./App.css";
import ClientsPage from "./ClientsPage";
import CalendarPage from "./CalendarPage";
import VisitModal from "./VisitModal";
import ApprovalsPage from "./ApprovalsPage";
import type { Visit } from "./api";
import { AuthStatus } from "./auth";
import NotificationsPanel from "./NotificationsPanel";

const visits = [
  [
    "09",
    "09:30",
    "Andes Industrial",
    "Levantamiento nueva línea",
    "Aprobada",
    "approved",
  ],
  [
    "10",
    "11:00",
    "Puerto Norte",
    "Revisión técnica en terreno",
    "Pendiente",
    "pending",
  ],
  [
    "11",
    "15:30",
    "Agrícola Los Robles",
    "Presentación de propuesta",
    "Borrador",
    "draft",
  ],
];

function App() {
  const [active, setActive] = useState("Inicio");
  const [showVisit, setShowVisit] = useState(false);
  const [notice, setNotice] = useState("");
  const [selectedClient, setSelectedClient] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [role, setRole] = useState("Seller");
  const showNotice = (message: string) => {
    setShowVisit(false);
    setSelectedVisit(null);
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3500);
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span>O</span>
          <div>
            <strong>Oportunidades</strong>
            <small>Gestión comercial</small>
          </div>
        </div>
        <nav>
          {["Inicio", "Calendario", "Clientes", ...(["CommercialManager", "Administrator"].includes(role) ? ["Aprobaciones"] : []), "Tareas", "Oportunidades"].map(
            (x) => (
              <button
                key={x}
                className={active === x ? "active" : ""}
                onClick={() => setActive(x)}
              >
                {x}
              </button>
            ),
          )}
        </nav>
        <AuthStatus role={role} onRole={setRole} />
      </aside>
      <main>
        <header>
          <div>
            <p>Martes, 8 de diciembre</p>
            <h1>{active === "Inicio" ? "Tu jornada comercial" : active}</h1>
          </div>
          <div className="header-actions"><NotificationsPanel/><button className="primary" onClick={() => { setSelectedVisit(null); setSelectedClient(""); setSelectedDate(""); setShowVisit(true); }}>+ Nueva visita</button></div>
        </header>
        {active === "Clientes" ? (
          <ClientsPage
            onProgramVisit={(client) => {
              setSelectedVisit(null);
              setSelectedClient(client.tradeName || client.businessName);
              setSelectedDate("");
              setShowVisit(true);
            }}
          />
        ) : active === "Calendario" ? (
          <CalendarPage
            onNewVisit={(date) => {
              setSelectedVisit(null);
              setSelectedDate(date);
              setShowVisit(true);
            }}
            onEditVisit={(visit) => { setSelectedVisit(visit); setShowVisit(true); }}
          />
        ) : active === "Aprobaciones" ? (
          <ApprovalsPage onDone={showNotice} />
        ) : (
          <div className="work-grid">
            <section className="panel agenda">
              <div className="heading">
                <div>
                  <h2>Próximas visitas</h2>
                  <p>Planifica el terreno antes de salir.</p>
                </div>
                <button
                  className="link"
                  onClick={() => setActive("Calendario")}
                >
                  Ver calendario
                </button>
              </div>
              {visits.map((v) => (
                <article className="visit" key={v[2]}>
                  <div className="date">
                    <strong>{v[0]}</strong>
                    <small>DIC</small>
                  </div>
                  <time>{v[1]}</time>
                  <div>
                    <h3>{v[2]}</h3>
                    <p>{v[3]}</p>
                  </div>
                  <span className={`status ${v[5]}`}>{v[4]}</span>
                  <button className="dots">•••</button>
                </article>
              ))}
            </section>
            <aside className="approval">
              <div>
                <strong>2</strong>
                <span>visitas esperan aprobación</span>
              </div>
              <p>
                El gerente puede revisar la planificación y agregar tareas antes
                de aprobar.
              </p>
              <button className="secondary" onClick={() => setActive("Aprobaciones")}>Revisar pendientes</button>
            </aside>
            <section className="panel tasks">
              <div className="heading">
                <div>
                  <h2>Preparación pendiente</h2>
                  <p>Tareas necesarias para tus próximas visitas.</p>
                </div>
                <small>Esta semana</small>
              </div>
              {[
                ["Preparar muestras de producto", "Andes Industrial", "Hoy"],
                ["Revisar contrato vigente", "Puerto Norte", "Mañana"],
                ["Coordinar apoyo técnico", "Agrícola Los Robles", "11 dic."],
              ].map((t) => (
                <label className="task" key={t[0]}>
                  <input type="checkbox" />
                  <span>
                    <strong>{t[0]}</strong>
                    <small>{t[1]}</small>
                  </span>
                  <time>{t[2]}</time>
                </label>
              ))}
            </section>
            <section className="panel pulse">
              <h2>Pulso de diciembre</h2>
              <div className="metric">
                <span>Visitas realizadas</span>
                <strong>8</strong>
              </div>
              <div className="meter">
                <i style={{ width: "67%" }} />
              </div>
              <div className="metric">
                <span>Informes al día</span>
                <strong>6 de 8</strong>
              </div>
              <div className="meter">
                <i style={{ width: "75%" }} />
              </div>
            </section>
          </div>
        )}
      </main>
      {showVisit && <VisitModal initialDate={selectedDate} initialClient={selectedClient} visit={selectedVisit} onClose={() => { setShowVisit(false); setSelectedVisit(null); }} onSaved={showNotice} />}
      {notice && <div className="toast">✓ {notice}</div>}
    </div>
  );
}
export default App;
