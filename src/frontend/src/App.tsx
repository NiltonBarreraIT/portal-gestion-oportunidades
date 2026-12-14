import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import ClientsPage from "./ClientsPage";
import CalendarPage from "./CalendarPage";
import VisitModal from "./VisitModal";
import VisitDetailModal from "./VisitDetailModal";
import ApprovalsPage from "./ApprovalsPage";
import { apiErrorMessage, visitApi } from "./api";
import type { Visit } from "./api";
import { AccountBoundary, AuthenticationGate, AuthStatus } from "./auth";
import { entraConfigured } from "./authConfig";
import NotificationsPanel from "./NotificationsPanel";
import OpportunitiesPage from "./OpportunitiesPage";
import OpportunityDetail from "./OpportunityDetail";
import {
  canAccessPage,
  canCreateVisit,
  canEditVisit,
  isAppRole,
  pagesForRole,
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

type VisitEditor = {
  initialDate?: string;
  initialClient?: string;
  visit?: Visit;
  readOnly?: boolean;
};
type Navigation = {
  role: AppRole | null;
  active: AppPage;
  editor: VisitEditor | null;
  review?: { id: number; version: number };
  detailId?: number;
  opportunityId?: number;
};

function Workspace() {
  const [
    { role, active, editor, review, detailId, opportunityId },
    setNavigation,
  ] = useState<Navigation>({
    role: entraConfigured ? null : "Seller",
    active: "Inicio",
    editor: null,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [calendarVersion, setCalendarVersion] = useState(0);
  const [opportunityVersion, setOpportunityVersion] = useState(0);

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
        detailId: undefined,
      };
    });
  }, []);

  const navigate = (page: AppPage) => {
    setMenuOpen(false);
    setNavigation((current) =>
      canAccessPage(current.role, page)
        ? { ...current, active: page, review: undefined, detailId: undefined }
        : current,
    );
  };

  const openNewVisit = (defaults: Omit<VisitEditor, "visit"> = {}) => {
    setNavigation((current) =>
      canCreateVisit(current.role)
        ? { ...current, editor: defaults, detailId: undefined }
        : current,
    );
  };

  const openVisit = async (visit: Visit) => {
    if (
      canAccessPage(role, "Aprobaciones") &&
      (visit.status === 1 || visit.status === "PendingApproval")
    ) {
      setNavigation((current) => ({
        ...current,
        active: "Aprobaciones",
        editor: null,
        detailId: undefined,
        review: { id: visit.id, version: (current.review?.version ?? 0) + 1 },
      }));
      return;
    }
    if (canCreateVisit(role) && canEditVisit(visit.status)) {
      try {
        const detail = await visitApi.getDetail(visit.id);
        setNavigation((current) =>
          detail.capabilities.canEditPlanning
            ? { ...current, editor: { visit }, detailId: undefined }
            : { ...current, editor: null, detailId: visit.id },
        );
      } catch (error) {
        setNotice(apiErrorMessage(error));
      }
      return;
    }
    setNavigation((current) => ({
      ...current,
      editor: null,
      detailId: visit.id,
    }));
  };

  const closeVisit = (closingEditor: VisitEditor) => {
    setNavigation((current) =>
      current.editor === closingEditor ? { ...current, editor: null } : current,
    );
  };

  const openNotifiedVisit = (visit: Visit) => {
    setNavigation((current) => {
      if (current.role !== role) return current;
      if (
        canAccessPage(current.role, "Aprobaciones") &&
        (visit.status === 1 || visit.status === "PendingApproval")
      ) {
        return {
          ...current,
          active: "Aprobaciones",
          editor: null,
          detailId: undefined,
          review: { id: visit.id, version: (current.review?.version ?? 0) + 1 },
        };
      }
      return {
        ...current,
        editor: null,
        detailId: visit.id,
      };
    });
  };

  const showNotice = (message: string) => {
    setNotice(`✓ ${message}`);
  };

  const canReview = canAccessPage(role, "Aprobaciones");

  return (
    <div className="app-shell">
      <aside
        className={menuOpen ? "sidebar expanded" : "sidebar"}
        onKeyDown={(event) => {
          if (menuOpen && event.key === "Escape") {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}
      >
        <div className="brand">
          <span>O</span>
          <div>
            <strong>Oportunidades</strong>
            <small>Gestión comercial</small>
          </div>
        </div>
        <button
          ref={menuButton}
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="sections"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? "Cerrar" : "Menú"}
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d={menuOpen ? "M4 4l12 12M4 16L16 4" : "M2 5h16M2 10h16M2 15h16"}
              stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
        <nav id="sections" aria-label="Secciones">
          {pagesForRole(role).map((page) => (
            <button
              key={page}
              aria-current={active === page ? "page" : undefined}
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
            {role && (
              <NotificationsPanel key={role} onOpenVisit={openNotifiedVisit} onOpenOpportunity={(id)=>setNavigation(current=>({...current,active:"Oportunidades",opportunityId:id}))} />
            )}
            {canCreateVisit(role) && (
              <button className="primary" onClick={() => openNewVisit()}>
                + Nueva visita
              </button>
            )}
          </div>
        </header>
        {!role ? (
          <p>
            Para acceder, inicia sesión con una cuenta habilitada en el portal.
          </p>
        ) : active === "Clientes" ? (
          <ClientsPage
            key={role}
            readOnly={role === "Board"}
            onProgramVisit={
              canCreateVisit(role)
                ? (client) =>
                    openNewVisit({
                      initialClient: client.tradeName || client.businessName,
                    })
                : undefined
            }
            onOpenOpportunity={(id) =>
              setNavigation((current) => ({ ...current, opportunityId: id }))
            }
          />
        ) : active === "Calendario" ? (
          <CalendarPage
            key={`${role}:${calendarVersion}`}
            onNewVisit={
              canCreateVisit(role)
                ? (date) => openNewVisit({ initialDate: date })
                : undefined
            }
            onOpenVisit={openVisit}
          />
        ) : active === "Aprobaciones" && canReview ? (
          <ApprovalsPage
            key={review?.version}
            initialVisitId={review?.id}
            onDone={showNotice}
            onApproved={(id) =>
              setNavigation((current) => ({ ...current, detailId: id }))
            }
          />
        ) : active === "Oportunidades" ? (
          <OpportunitiesPage
            key={`${role}:${opportunityVersion}`}
            onOpen={(id) =>
              setNavigation((current) => ({ ...current, opportunityId: id }))
            }
          />
        ) : (
          <div className="work-grid">
            <section className="panel agenda">
              <div className="heading">
                <div>
                  <h2>Próximas visitas</h2>
                  <p>Planifica el terreno antes de salir.</p>
                </div>
                {canAccessPage(role, "Calendario") && (
                  <button
                    className="link"
                    onClick={() => navigate("Calendario")}
                  >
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
                  El gerente puede revisar la planificación y agregar tareas
                  antes de aprobar.
                </p>
                <button
                  className="secondary"
                  onClick={() => navigate("Aprobaciones")}
                >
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
      {editor && (
        <VisitModal
          key={editor.visit?.id ?? "new"}
          {...editor}
          role={role}
          onClose={() => closeVisit(editor)}
          onSaved={(message) => {
            closeVisit(editor);
            setCalendarVersion((version) => version + 1);
            showNotice(message);
          }}
        />
      )}
      {detailId !== undefined && (
        <VisitDetailModal
          visitId={detailId}
          onClose={() =>
            setNavigation((current) => ({ ...current, detailId: undefined }))
          }
        />
      )}
      {opportunityId !== undefined && (
        <div
          className="backdrop opportunity-detail-backdrop"
          onMouseDown={() =>
            setNavigation((current) => ({
              ...current,
              opportunityId: undefined,
            }))
          }
        >
          <section
            className="modal opportunity-detail-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <OpportunityDetail
              opportunityId={opportunityId}
              onUpdated={() => setOpportunityVersion((version) => version + 1)}
              onBack={() =>
                setNavigation((current) => ({
                  ...current,
                  opportunityId: undefined,
                }))
              }
            />
          </section>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
export default function App() {
  return (
    <AuthenticationGate>
      <AccountBoundary>
        <Workspace />
      </AccountBoundary>
    </AuthenticationGate>
  );
}
