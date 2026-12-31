import {useDialogFocus} from "./useDialogFocus";
import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import "./Usability.css";
import ClientsPage from "./ClientsPage";
import CalendarPage from "./CalendarPage";
import VisitModal from "./VisitModal";
import VisitDetailModal from "./VisitDetailModal";
import ApprovalsPage from "./ApprovalsPage";
import { apiErrorMessage, visitApi } from "./api";
import type { Visit, VisitDetail } from "./api";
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

import Home from "./Home";
import TasksPage from "./TasksPage";
import ActionPlansPage from "./ActionPlansPage";

const sectionIcons: Record<AppPage, string> = {
  "Planes de acción": "M5 3H19V21H5Z M8 8H16 M8 13L11 16 16 11",
  Inicio: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  Calendario: "M3 5H21V21H3Z M7 3V7 M17 3V7 M3 10H21 M7 15H10",
  Clientes:
    "M15 21V19A6 6 0 0 0 3 19V21 M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7 M17 4Q23 7 17 10 M17 14Q21 15 21 21",
  Tareas: "M3 6L5 8 9 4 M12 6H21 M3 13L5 15 9 11 M12 13H21 M12 20H21",
  Aprobaciones: "M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M8 12L11 15 16 9",
  Oportunidades: "M3 18L10 11 14 15 21 6 M14 6H21V13",
};

const homeTitles = {
  Seller: "Tu jornada comercial",
  CommercialManager: "Gestión del equipo",
  Board: "Resumen comercial",
  Administrator: "Administración del portal",
};

type VisitEditor = {
  decisionNote?: string | null;
  initialDate?: string;
  initialTime?: string;
  initialClient?: string;
  visit?: Visit;
  readOnly?: boolean;
};
function editorFromDetail(detail: VisitDetail): VisitEditor {
  return {
    decisionNote: detail.decisionNote,
    initialClient: detail.client.tradeName || detail.client.businessName,
    visit: {
      id: detail.id,
      status: detail.status,
      clientId: detail.client.id,
      sellerId: detail.seller.id,
      contactId: detail.contact?.id,
      startsAt: detail.startsAt,
      endsAt: detail.endsAt,
      location: detail.location,
      objective: detail.objective,
      plannedActivities: detail.plannedActivities,
      planActions: detail.planActions,
      tasks: detail.tasks.filter((task) => task.origin === "Seller" || task.origin === 0),
      attendeeIds: (detail.attendees ?? []).map((attendee) => attendee.id),
    },
  };
}

type Navigation = {
  role: AppRole | null;
  active: AppPage;
  editor: VisitEditor | null;
  review?: { id: number; version: number };
  detailId?: number;
  taskId?: number;
  focusReport?: boolean;
  startClosure?:boolean;
  opportunityId?: number;
  prepareOpportunityQuote?: boolean;
};

function Workspace() {
  const [
    { role, active, editor, review, detailId, opportunityId, taskId, startClosure, focusReport, prepareOpportunityQuote },
    setNavigation,
  ] = useState<Navigation>({
    role: entraConfigured ? null : "Seller",
    active: "Inicio",
    editor: null,
  });
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 300000);
    return () => window.clearInterval(timer);
  }, []);
  const opportunityDialog=useDialogFocus(opportunityId!==undefined);
  const [offline,setOffline]=useState(()=>!navigator.onLine);
  useEffect(()=>{
    const update=()=>setOffline(!navigator.onLine);
    window.addEventListener("online",update);
    window.addEventListener("offline",update);
    return ()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update)};
  },[]);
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
    if (menuOpen) menuButton.current?.focus();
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
          current.role !== role || current.active !== active
            ? current
            : detail.capabilities.canEditPlanning
              ? { ...current, editor: editorFromDetail(detail), detailId: undefined }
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
      startClosure: role === "Seller" && !visit.isAttendee &&
        (visit.status === "ReportPending" || visit.status === 6),
    }));
  };

  const closeVisit = (closingEditor: VisitEditor) => {
    setNavigation((current) =>
      current.editor === closingEditor ? { ...current, editor: null } : current,
    );
  };

  const openNotifiedVisit = (visit: Visit) => {
    if (canEditVisit(visit.status)) {void openVisit(visit);return;}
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
          <img src="/its-solutions-logo.png" alt="IT Solutions" />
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
            <path
              d={menuOpen ? "M4 4l12 12M4 16L16 4" : "M2 5h16M2 10h16M2 15h16"}
              stroke="currentColor"
              strokeWidth="1.8"
            />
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
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={sectionIcons[page]} />
              </svg>
              {page}
            </button>
          ))}
        </nav>
        <AuthStatus role={role ?? ""} onRole={changeRole} />
      </aside>
      <main>
        {offline && <p className="connection-note" role="status">Sin conexión. Mantén esta pestaña abierta y reintenta cuando tengas internet.</p>}
        <header>
          <div>
            <p>
              {clock.toLocaleDateString("es-CL", {
                timeZone: "America/Santiago",
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
            <h1>{active === "Inicio" && role ? homeTitles[role] : active}</h1>
          </div>
          <div className="header-actions">
            {role && (
              <NotificationsPanel
                key={role}
                onOpenVisit={openNotifiedVisit}
                onOpenOpportunity={(id) =>
                  setNavigation((current) => ({
                    ...current,
                    opportunityId: id,
                  }))
                }
              />
            )}
            {active !== "Clientes" && canCreateVisit(role) && (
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
            seller={role === "Seller"}
            onOpenVisit={(detailId, startClosure) =>
              setNavigation((current) => ({ ...current, detailId, startClosure }))
            }
            onOpenOpportunity={(id) =>
              setNavigation((current) => ({ ...current, opportunityId: id }))
            }
          />
        ) : active === "Planes de acción" ? (
          <ActionPlansPage key={role} personal={role === "Seller"} opportunityVersion={opportunityVersion}
            openVisit={id=>setNavigation(current=>({...current,detailId:id}))}
            openOpportunity={id=>setNavigation(current=>({...current,opportunityId:id}))}/>
        ) : active === "Tareas" ? (
          <TasksPage
            onOpenQuote={(opportunityId) => setNavigation(current => ({...current, opportunityId}))}
            key={role}
            personal={role === "Seller"}
            refresh={calendarVersion}
            onOpen={(detailId, taskId) =>
              setNavigation((current) => ({ ...current, detailId, taskId }))
            }
          />
        ) : active === "Calendario" ? (
          <CalendarPage
            teamView={role !== "Seller"}
            key={role}
            refresh={calendarVersion}
            onNewVisit={
              canCreateVisit(role)
                ? (date, time) => openNewVisit({ initialDate: date, initialTime: time })
                : undefined
            }
            onOpenVisit={openVisit}
          />
        ) : active === "Aprobaciones" && canReview ? (
          <ApprovalsPage
            key={`${role}:${review?.version}`}
            initialVisitId={review?.id}
            onDone={showNotice}
            onApproved={(id) =>
              setNavigation((current) => ({ ...current, detailId: id }))
            }
          />
        ) : active === "Oportunidades" ? (
          <OpportunitiesPage
            readOnly={role === "Board"}
            key={`${role}:${opportunityVersion}`}
            onReport={detailId => setNavigation(current => ({
              ...current, detailId, focusReport: true, startClosure: false, taskId: undefined,
            }))}
            onOpen={(id, prepareOpportunityQuote) =>
              setNavigation((current) => ({ ...current, opportunityId: id, prepareOpportunityQuote }))
            }
          />
        ) : (
          <Home
            key={role}
            role={role}
            refresh={`${clock.getTime()}:${calendarVersion}:${opportunityVersion}`}
            review={() => navigate("Aprobaciones")}
            openPlans={() => navigate("Planes de acción")}
            open={async (key, id, taskId) => {
              if (key === "correct") {
                try {
                  const detail = await visitApi.getDetail(id);
                  setNavigation((current) => {
                    if (
                      current.role !== role ||
                      current.active !== active ||
                      current.editor ||
                      current.detailId ||
                      current.opportunityId
                    )
                      return current;
                    return detail.capabilities.canEditPlanning
                      ? {
                          ...current,
                          editor: editorFromDetail(detail),
                        }
                      : { ...current, detailId: id };
                  });
                } catch (error) {
                  setNotice(apiErrorMessage(error));
                }
              } else if (key === "review") {
                setNavigation((current) => ({
                  ...current,
                  active: "Aprobaciones",
                  review: { id, version: 1 },
                }));
              } else if (key === "created" || key === "errors") {
                setNavigation((current) => ({ ...current, opportunityId: id }));
              } else {
                setNavigation((current) => ({
                  ...current,
                  detailId: id,
                  startClosure:key==="reports" && role==="Seller",
                  taskId,
                }));
              }
            }}
          />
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
          readOnlyCommercial={role === "Board"}
          onCommercialChange={() => setOpportunityVersion(version=>version+1)}
          visitId={detailId}
          focusReport={focusReport}
          startClosure={startClosure}
          taskId={taskId}
          onEditPlanning={(detail) =>
            setNavigation((current) =>
              current.detailId === detail.id && detail.capabilities.canEditPlanning
                ? {
                    ...current,
                    editor: editorFromDetail(detail),
                    detailId: undefined,
                    taskId: undefined,
                    startClosure: undefined,
                  }
                : current,
            )
          }
          onClose={() => {
            setNavigation((current) => ({
              ...current,
              detailId: undefined,
              focusReport: undefined,
              taskId: undefined,
              startClosure:undefined,
            }));
            setCalendarVersion((version) => version + 1);
          }}
        />
      )}
      {opportunityId !== undefined && (
        <div
          className="backdrop opportunity-detail-backdrop"
          onMouseDown={() =>
            setNavigation((current) => ({
              ...current,
              opportunityId: undefined,
              prepareOpportunityQuote: undefined,
            }))
          }
        >
          <section
            ref={opportunityDialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Oportunidad"
            onKeyDown={event=>{if(event.key==="Escape"&&!event.defaultPrevented)setNavigation(current=>({...current,opportunityId:undefined,prepareOpportunityQuote:undefined}))}}
            className="modal opportunity-detail-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <OpportunityDetail
              readOnly={role === "Board"}
              opportunityId={opportunityId}
              prepareQuoteOnOpen={prepareOpportunityQuote}
              onUpdated={() => setOpportunityVersion((version) => version + 1)}
              onBack={() =>
                setNavigation((current) => ({
                  ...current,
                  opportunityId: undefined,
              prepareOpportunityQuote: undefined,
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
