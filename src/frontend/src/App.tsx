import { useCallback, useEffect, useState } from "react";
import "./App.css";
import ClientsPage from "./ClientsPage";
import CalendarPage from "./CalendarPage";
import VisitModal from "./VisitModal";
import VisitDetails from "./VisitDetails";
import ApprovalsPage from "./ApprovalsPage";
import type { Visit } from "./api";
import { AccountBoundary, AuthStatus } from "./auth";
import { entraConfigured } from "./authConfig";
import NotificationsPanel from "./NotificationsPanel";
import {
  canAccessPage,
  canCreateVisit,
  canEditVisit,
  isAppRole,
  pagesForRole,
  visitNotEditableMessage,
} from "./access";
import type { AppPage, AppRole } from "./access";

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

type VisitEditor = { initialDate?: string; initialClient?: string; visit?: Visit; readOnly?: boolean };
type Navigation = {
  role: AppRole | null;
  active: AppPage;
  editor: VisitEditor | null;
  review?: { id: number; version: number };
};

function Workspace() {
  const [{ role, active, editor, review }, setNavigation] = useState<Navigation>({
    role: entraConfigured ? null : "Seller",
    active: "Inicio",
    editor: null,
  });
  const [notice, setNotice] = useState("");
  const [calendarVersion, setCalendarVersion] = useState(0);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const changeRole = useCallback((value: string) => {
    const role = isAppRole(value) ? value : null;
    setNavigation((current) => {
      if (current.role === role) return current;
      return {
        role,
        active: canAccessPage(role, current.active) ? current.active : "Inicio",
        editor: null,
      };
    });
  }, []);

  const navigate = (page: AppPage) => {
    setNavigation((current) =>
      canAccessPage(current.role, page) ? { ...current, active: page, review: undefined } : current,
    );
  };

  const openNewVisit = (defaults: Omit<VisitEditor, "visit"> = {}) => {
    setNavigation((current) =>
      canCreateVisit(current.role) ? { ...current, editor: defaults } : current,
    );
  };

  const openVisit = (visit: Visit) => {
    if (!canCreateVisit(role) || !canEditVisit(visit.status)) {
      setNotice(visitNotEditableMessage);
      return;
    }
    setNavigation((current) =>
      canCreateVisit(current.role) ? { ...current, editor: { visit } } : current,
    );
  };

  const closeVisit = (closingEditor: VisitEditor) => {
    setNavigation((current) =>
      current.editor === closingEditor ? { ...current, editor: null } : current,
    );
  };

  const openNotifiedVisit = (visit: Visit) => {
    setNavigation((current) => {
      if (current.role !== role) return current;
      if (canAccessPage(current.role, "Aprobaciones") &&
          (visit.status === 1 || visit.status === "PendingApproval")) {
        return {
          ...current,
          active: "Aprobaciones",
          editor: null,
          review: { id: visit.id, version: (current.review?.version ?? 0) + 1 },
        };
      }
      return {
        ...current,
        editor: { visit, readOnly: !canCreateVisit(current.role) || !canEditVisit(visit.status) },
      };
    });
  };

  const showNotice = (message: string) => {
    setNotice(`✓ ${message}`);
  };

  const canReview = canAccessPage(role, "Aprobaciones");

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
          {pagesForRole(role).map((page) => (
            <button
              key={page}
              className={active === page ? "active" : ""}
              onClick={() => navigate(page)}
            >
              {page}
            </button>
          ))}
        </nav>
        <AuthStatus role={role ?? ""} onRole={changeRole} />
      </aside>
      <main>
        <header>
          <div>
            <p>Martes, 8 de diciembre</p>
            <h1>{active === "Inicio" ? "Tu jornada comercial" : active}</h1>
          </div>
          <div className="header-actions">
            {role && <NotificationsPanel key={role} onOpenVisit={role === "Board" ? undefined : openNotifiedVisit} />}
            {canCreateVisit(role) && (
              <button className="primary" onClick={() => openNewVisit()}>
                + Nueva visita
              </button>
            )}
          </div>
        </header>
        {!role ? (
          <p>Para acceder, inicia sesión con una cuenta habilitada en el portal.</p>
        ) : role === "Board" ? (
          <p>Consulta las visitas aprobadas en tus notificaciones.</p>
        ) : active === "Clientes" ? (
          <ClientsPage
            key={role}
            onProgramVisit={canCreateVisit(role) ? (client) =>
              openNewVisit({ initialClient: client.tradeName || client.businessName })
            : undefined}
          />
        ) : active === "Calendario" ? (
          <CalendarPage
            key={`${role}:${calendarVersion}`}
            onNewVisit={canCreateVisit(role) ? (date) => openNewVisit({ initialDate: date }) : undefined}
            onOpenVisit={openVisit}
          />
        ) : active === "Aprobaciones" && canReview ? (
          <ApprovalsPage key={review?.version} initialVisitId={review?.id} onDone={showNotice} />
        ) : (
          <div className="work-grid">
            <section className="panel agenda">
              <div className="heading">
                <div>
                  <h2>Próximas visitas</h2>
                  <p>Planifica el terreno antes de salir.</p>
                </div>
                {canAccessPage(role, "Calendario") && (
                  <button className="link" onClick={() => navigate("Calendario")}>
                    Ver calendario
                  </button>
                )}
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
            {canReview && (
              <aside className="approval">
                <div>
                  <strong>2</strong>
                  <span>visitas esperan aprobación</span>
                </div>
                <p>
                  El gerente puede revisar la planificación y agregar tareas antes
                  de aprobar.
                </p>
                <button className="secondary" onClick={() => navigate("Aprobaciones")}>
                  Revisar pendientes
                </button>
              </aside>
            )}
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
      {editor?.readOnly && editor.visit ? (
        <VisitDetails visit={editor.visit} onClose={() => closeVisit(editor)} />
      ) : editor && (
        <VisitModal
          key={editor.visit?.id ?? "new"}
          {...editor}
          onClose={() => closeVisit(editor)}
          onSaved={(message) => {
            closeVisit(editor);
            setCalendarVersion((version) => version + 1);
            showNotice(message);
          }}
        />
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  );
}
export default function App() {
  return <AccountBoundary><Workspace /></AccountBoundary>;
}
