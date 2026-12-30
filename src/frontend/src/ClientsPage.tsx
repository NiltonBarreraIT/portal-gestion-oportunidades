import { useDialogFocus } from "./useDialogFocus";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import { visitState } from "./visitGuide";
import type { Visit } from "./api";
import { apiErrorMessage, clientApi, opportunityApi, visitApi } from "./api";
import type { Client, ClientInput, Contact, Opportunity } from "./api";
import { opportunityStageLabel, quoteLabel, quoteState, stageNumber, followUpUtc } from "./commercialFlow";

import { DateTime24 } from "./Time24";

const followUpDate = new Intl.DateTimeFormat("es-CL", {
  day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago",
});

const blank: ClientInput = {
  taxId: "",
  businessName: "",
  tradeName: "",
  industry: "",
  address: "",
};
const blankContact = { fullName: "", position: "", email: "", phone: "" };

function ClientHistory({ client, onClose, onOpen, seller }: {
  client: Client;
  onClose: () => void;
  seller: boolean;
  onOpen?: (id: number, startClosure: boolean) => void;
}) {
  const dialog = useDialogFocus();
  const [visits, setVisits] = useState<Visit[]>();
  const firstVisit = visits?.[0];
  const sharedSeller = firstVisit && visits?.every(visit => visit.sellerId === firstVisit.sellerId)
    ? visits.find(visit => visit.sellerName)?.sellerName
    : undefined;
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    visitApi.list(undefined, true, client.id)
      .then(items => {
        if (active) setVisits(items.reverse());
      })
      .catch(reason => {
        if (active) setError(apiErrorMessage(reason));
      });
    return () => { active = false; };
  }, [client.id, retry]);

  return createPortal(
    <div className="backdrop" onMouseDown={onClose}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-label="Historial de visitas"
        tabIndex={-1} className="modal client-history"
        onMouseDown={e => e.stopPropagation()}
        onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
        <div className="modal-head">
          <div>
            <p>Historial de visitas</p>
            <h2>{client.businessName}</h2>
            {sharedSeller && <small>{sharedSeller}</small>}
          </div>
          <button aria-label="Cerrar historial" onClick={onClose}>×</button>
        </div>
        {error ? (
          <div role="alert">{error} <button onClick={() => setRetry(retry + 1)}>Reintentar</button></div>
        ) : !visits ? <p role="status">Cargando visitas…</p>
          : !visits.length ? <p>Sin visitas disponibles para este cliente.</p>
          : visits.map(visit => {
            const [state, label] = visitState(visit.status);
            const pending = state === "ReportPending";
            const canComplete = pending && seller && !visit.isAttendee;
            const action = canComplete ? "Completar informe" : "Ver detalle";
            return (
              <article key={visit.id}>
                <div>
                  <small>{followUpDate.format(new Date(visit.startsAt))}
                    {!sharedSeller && visit.sellerName && " · " + visit.sellerName}
                  </small>
                  <strong>{visit.objective || "Visita #" + visit.id}</strong>
                  <span className={pending ? "pending-report" : undefined}>{label}</span>
                </div>
                {onOpen && <button className={canComplete ? "primary" : "ghost-border"}
                  onClick={() => onOpen(visit.id, canComplete)}
                  aria-label={action + " de visita #" + visit.id}>{action}</button>}
              </article>
            );
          })}
      </section>
    </div>, document.body
  );
}

function ClientFollowUpForm({ item, onSaved, onCancel }: {
  item: Opportunity;
  onSaved: (item: Opportunity) => void;
  onCancel: () => void;
}) {
  const dialog = useDialogFocus();
  const [action, setAction] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const followUpAt = followUpUtc(date);
    const nextAction = action.trim();
    if (!nextAction || /^preparar (?:la )?solicitud\b/i.test(nextAction)) {
      setError("Describe el próximo paso tras la emisión de la cotización.");
      return;
    }
    if (!followUpAt || Date.parse(followUpAt) <= Date.now()) {
      setError("Elige una fecha y hora futuras para el seguimiento.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      onSaved(await opportunityApi.updateTracking(item.id, {
        stage: stageNumber(item.stage), nextAction, followUpAt, version: item.version,
      }));
    } catch (failure) {
      setError(apiErrorMessage(failure));
      setBusy(false);
    }
  }

  return createPortal(
    <div className="backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget && !busy) onCancel();
    }}>
      <section className="modal client-follow-up-modal" role="dialog" aria-modal="true"
        aria-labelledby="client-follow-up-title" ref={dialog} tabIndex={-1}
        onKeyDown={event => {
          if (event.key === "Escape" && !busy) {
            event.stopPropagation();
            onCancel();
          }
        }}>
        <header>
          <h2 id="client-follow-up-title">Actualizar seguimiento</h2>
          <p>{item.title}</p>
        </header>
        <form className="client-follow-up-form" onSubmit={save}>
          <fieldset disabled={busy}>
            <label>Próxima acción
              <input required maxLength={500} value={action} onChange={event => setAction(event.target.value)}
                placeholder="Ej. Confirmar recepción de la cotización"/>
            </label>
            <DateTime24 label="Fecha de seguimiento" value={date} onValue={setDate}/>
            {error && <p role="alert">{error}</p>}
            <div className="client-follow-up-actions">
              <button className="secondary" type="button" onClick={onCancel}>Cancelar</button>
              <button className="primary" type="submit">{busy ? "Guardando…" : "Guardar seguimiento"}</button>
            </div>
          </fieldset>
        </form>
      </section>
    </div>,
    document.body,
  );
}

export default function ClientsPage({
  onProgramVisit,
  onOpenVisit,
  seller = false,
  onOpenOpportunity,
  readOnly = false,
}: {
  seller?: boolean;
  onOpenVisit?: (id: number, startClosure: boolean) => void;
  onProgramVisit?: (client: Client) => void;
  onOpenOpportunity?: (id: number) => void;
  readOnly?: boolean;
}) {
  const [clients, setClients] = useState<Client[]>([]),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<Client | null>(null),
    [historyOpen, setHistoryOpen] = useState(false),
    [clientModal, setClientModal] = useState(false),
    [contactModal, setContactModal] = useState(false),
    [form, setForm] = useState<ClientInput>(blank),
    [contactForm, setContactForm] = useState(blankContact),
    [editId, setEditId] = useState<number | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [links, setLinks] = useState<{
      id: number;
      items: Awaited<ReturnType<typeof opportunityApi.list>>;
      failed?: boolean;
    }>(),
    [retry, setRetry] = useState(0),
    [linkRetry, setLinkRetry] = useState(0),
    [loadFailed, setLoadFailed] = useState(false);
  const [editingFollowUp, setEditingFollowUp] = useState<number>();
  const [savedFollowUp, setSavedFollowUp] = useState<number>();
  const linked = links && links.id === selected?.id ? links : undefined;
  const opportunities = linked?.items ?? [];
  const clientDialog = useDialogFocus(clientModal);
  const contactDialog = useDialogFocus(contactModal);
  useEffect(() => {
    let active = true;
    clientApi
      .list()
      .then((data) => {
        if (!active) return;
        setClients(data);
        setSelected(data[0] ?? null);
      })
      .catch((e) => {
        if (active) {
          setLoadFailed(true);
          setError(apiErrorMessage(e));
        }
      });
    return () => {
      active = false;
    };
  }, [retry]);
  useEffect(() => {
    let active = true;
    const selectedId = selected?.id;
    if (!selectedId) return;
    opportunityApi
      .list({ clientId: selectedId })
      .then((data) => {
        if (active) setLinks({ id: selectedId, items: data });
      })
      .catch(() => {
        if (active) setLinks({ id: selectedId, items: [], failed: true });
      });
    return () => {
      active = false;
    };
  }, [selected, linkRetry]);
  const filtered = useMemo(
    () =>
      clients.filter(
        (c) =>
          c.isActive &&
          `${c.businessName} ${c.tradeName} ${c.taxId}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [clients, search],
  );
  const notify = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(""), 3000);
  };
  const openNew = () => {
    setError("");
    setEditId(null);
    setForm(blank);
    setClientModal(true);
  };
  const openEdit = () => {
    setError("");
    if (!selected) return;
    setEditId(selected.id);
    setForm({
      taxId: selected.taxId,
      businessName: selected.businessName,
      tradeName: selected.tradeName || "",
      industry: selected.industry || "",
      address: selected.address || "",
    });
    setClientModal(true);
  };
  const saveClient = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const saved = editId
        ? await clientApi.update(editId, form)
        : await clientApi.create(form);
      setClients((x) =>
        editId
          ? x.map((c) =>
              c.id === editId ? { ...c, ...saved, contacts: c.contacts } : c,
            )
          : [saved, ...x],
      );
      setSelected(
        editId
          ? { ...selected!, ...saved, contacts: selected!.contacts }
          : saved,
      );
      notify(editId ? "Cliente actualizado" : "Cliente creado");
    } catch (e) {
      setError(apiErrorMessage(e));
      return;
    }
    setClientModal(false);
  };
  const saveContact = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!selected) return;
    let saved: Contact;
    try {
      saved = await clientApi.addContact(selected.id, contactForm);
    } catch (e) {
      setError(apiErrorMessage(e));
      return;
    }
    const updated = { ...selected, contacts: [...selected.contacts, saved] };
    setClients((x) => x.map((c) => (c.id === selected.id ? updated : c)));
    setSelected(updated);
    setContactModal(false);
    setContactForm(blankContact);
    notify("Contacto agregado");
  };
  const deactivate = async () => {
    if (!selected || !confirm(`¿Desactivar a ${selected.businessName}?`))
      return;
    setError("");
    try {
      await clientApi.deactivate(selected.id);
    } catch (e) {
      setError(apiErrorMessage(e));
      return;
    }
    setClients((x) =>
      x.map((c) => (c.id === selected.id ? { ...c, isActive: false } : c)),
    );
    setLinks(undefined);
    setSelected(null);
    notify("Cliente desactivado");
  };
  return (
    <div className="clients-page">
      {!clientModal && !contactModal && error && (
        <div className="form-error" role="alert">
          {error}
          {loadFailed && (
            <button
              className="secondary"
              onClick={() => {
                setError("");
                setLoadFailed(false);
                setRetry((x) => x + 1);
              }}
            >
              Reintentar
            </button>
          )}
        </div>
      )}
      <div className="client-toolbar">
        <div className="search">
          <span>⌕</span>
          <input
            aria-label="Buscar cliente por nombre o RUT"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o RUT"
          />
        </div>
        {!readOnly && (
          <button className="primary" onClick={openNew}>
            + Nuevo cliente
          </button>
        )}
      </div>
      <div className="client-layout">
        <section className="client-list panel">
          <div className="list-head">
            <span>
              {loadFailed
                ? "Clientes sin cargar"
                : `${filtered.length} clientes activos`}
            </span>
            <span>Orden alfabético</span>
          </div>
          {filtered.map((c) => (
            <button
              key={c.id}
              className={`client-row ${selected?.id === c.id ? "selected" : ""}`}
              onClick={() => setSelected(c)}
            >
              <span className="client-avatar">
                {(c.tradeName || c.businessName).slice(0, 2).toUpperCase()}
              </span>
              <span>
                <strong>{c.tradeName || c.businessName}</strong>
                <small>Razón social: {c.businessName}</small>
                <small>
                  Industria: {c.industry || "Sin registrar"} ·{" "}
                  {c.contacts.filter((x) => x.isActive).length} contacto
                  {c.contacts.filter((x) => x.isActive).length === 1 ? "" : "s"}
                </small>
              </span>
              <i>›</i>
            </button>
          ))}
        </section>
        <section className="client-detail panel">
          {selected ? (
            <>
              <div className="client-title">
                <div>
                  <small>RUT: {selected.taxId || "Sin registrar"}</small>
                  <h2>{selected.businessName}</h2>
                  <p>
                    Industria: {selected.industry || "Sin registrar"} ·
                    Dirección: {selected.address || "Sin registrar"}
                  </p>
                </div>
                {!readOnly && (
                  <div className="client-title-actions">
                    <button className="secondary" onClick={openEdit}>
                      Editar
                    </button>
                    <button className="danger-link" onClick={deactivate}>
                      Desactivar
                    </button>
                  </div>
                )}
              </div>
              <div className="detail-actions">
                {onProgramVisit && (
                  <button
                    className="primary"
                    onClick={() => onProgramVisit(selected)}
                  >
                    Programar visita
                  </button>
                )}
                <button className="ghost-border" onClick={() => setHistoryOpen(true)}>Ver historial</button>
              </div>
              <hr />
              <div className="contacts-head">
                <div>
                  <h3>Contactos</h3>
                  <p>Personas asociadas a este cliente.</p>
                </div>
                {!readOnly && (
                  <button
                    className="link"
                    onClick={() => {
                      setError("");
                      setContactModal(true);
                    }}
                  >
                    + Agregar contacto
                  </button>
                )}
              </div>
              {selected.contacts.filter((c) => c.isActive).length ? (
                selected.contacts
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <article className="contact" key={c.id}>
                      <span>
                        {c.fullName
                          .split(" ")
                          .map((x) => x[0])
                          .slice(0, 2)
                          .join("")}
                      </span>
                      <div>
                        <strong>{c.fullName}</strong>
                        <small>{c.position}</small>
                      </div>
                      <div>
                        <a href={`mailto:${c.email}`}>{c.email}</a>
                        <small>{c.phone}</small>
                      </div>
                      <button className="dots">•••</button>
                    </article>
                  ))
              ) : (
                <div className="empty">
                  Este cliente todavía no tiene contactos. Agrega uno para
                  planificar una visita.
                </div>
              )}
              <div className="client-opportunities">
                <div>
                  <h3>Oportunidades</h3>
                  {linked && !linked.failed && (
                    <span>
                      {opportunities.length} vinculada
                      {opportunities.length === 1 ? "" : "s"} a este cliente
                    </span>
                  )}
                </div>
                {!linked ? (
                  <p role="status">Consultando oportunidades…</p>
                ) : linked.failed ? (
                  <p role="status">
                    No se pudieron consultar las oportunidades.{" "}
                    <button
                      className="secondary"
                      onClick={() => {
                        setLinks(undefined);
                        setLinkRetry((x) => x + 1);
                      }}
                    >
                      Reintentar
                    </button>
                  </p>
                ) : opportunities.length ? (
                  <ul>
                    {opportunities.map((item) => {
                      const quote = quoteState(item);
                      const issued = quote === "issued";
                      const nextAction = item.nextAction?.trim();
                      const stale = issued && /^preparar (?:la )?solicitud\b/i.test(nextAction ?? "");
                      const followUp = Date.parse(item.followUpAt);
                      const hasDate = Number.isFinite(followUp);
                      const overdue = hasDate && followUp < Date.now() && Boolean(nextAction) &&
                        !stale && stageNumber(item.stage) !== 6 && (!quote || issued);
                      const stage = opportunityStageLabel(item.stage);
                      const editable = stale && !readOnly && stageNumber(item.stage) !== 6;
                      const editing = editingFollowUp === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => onOpenOpportunity?.(item.id)}
                          >
                            <strong>{item.title}</strong>
                            {item.description && <span>{item.description}</span>}
                          </button>
                          <dl className="client-opportunity-facts">
                            <div>
                              <dt>{issued ? "Estado comercial" : "Etapa"}</dt>
                              <dd>{issued ? <strong className="client-quote-issued">Cotización emitida</strong> : stage}
                                {issued ? <small>Etapa: {stage}</small> :
                                  quote && <small>Cotización {quoteLabel(item).toLocaleLowerCase("es-CL")}</small>}
                              </dd>
                            </div>
                            <div>
                              <dt>Próxima acción</dt>
                              <dd>{stale ? (editable
                                ? <button type="button" className="client-follow-up-stale client-follow-up-trigger"
                                    aria-haspopup="dialog" onClick={() => setEditingFollowUp(item.id)}>
                                    Seguimiento por actualizar
                                  </button>
                                : <strong className="client-follow-up-stale">Seguimiento por actualizar</strong>) :
                                nextAction || "Por definir"}</dd>
                            </div>
                            <div>
                              <dt>{stale ? "Última fecha programada" : "Seguimiento"}</dt>
                              <dd>{hasDate
                                ? <time className={overdue ? "client-follow-up-overdue" : undefined} dateTime={item.followUpAt}>
                                    {overdue && "Vencido · "}{followUpDate.format(followUp)}
                                  </time>
                                : "Sin fecha programada"}</dd>
                            </div>
                          </dl>
                          {editable && editing && <ClientFollowUpForm item={item}
                            onCancel={() => setEditingFollowUp(undefined)}
                            onSaved={updated => {
                              setLinks(current => current?.id === item.clientId ? {
                                ...current,
                                items: current.items.map(row => row.id === updated.id ? updated : row),
                              } : current);
                              setEditingFollowUp(undefined);
                              setSavedFollowUp(updated.id);
                            }}/>}
                          {savedFollowUp === item.id && <p role="status">Seguimiento guardado.</p>}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="empty-copy">
                    Este cliente aún no tiene oportunidades detectadas.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="empty">
              Selecciona un cliente para ver su ficha.
            </div>
          )}
        </section>
      </div>
      {historyOpen && selected && (
        <ClientHistory seller={seller} client={selected} onClose={() => setHistoryOpen(false)}
          onOpen={onOpenVisit && ((id, startClosure) => {
            setHistoryOpen(false);
            onOpenVisit(id, startClosure);
          })} />
      )}
      {clientModal && (
        <div className="backdrop" onMouseDown={() => setClientModal(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={editId ? "Editar cliente" : "Nuevo cliente"}
            ref={clientDialog}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape") setClientModal(false);
            }}
            className="modal client-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <p>Base comercial</p>
                <h2>{editId ? "Editar cliente" : "Nuevo cliente"}</h2>
              </div>
              <button
                aria-label="Cerrar ficha de cliente"
                onClick={() => setClientModal(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={saveClient}>
              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              <div className="form-grid">
                <label>
                  RUT
                  <input
                    required
                    value={form.taxId}
                    onChange={(e) =>
                      setForm({ ...form, taxId: e.target.value })
                    }
                    placeholder="76.123.456-7"
                  />
                </label>
                <label>
                  Razón social
                  <input
                    required
                    value={form.businessName}
                    onChange={(e) =>
                      setForm({ ...form, businessName: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="form-grid">
                <label>
                  Nombre de fantasía
                  <input
                    value={form.tradeName}
                    onChange={(e) =>
                      setForm({ ...form, tradeName: e.target.value })
                    }
                  />
                </label>
                <label>
                  Industria
                  <input
                    value={form.industry}
                    onChange={(e) =>
                      setForm({ ...form, industry: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                Dirección
                <input
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                />
              </label>
              <div className="actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setClientModal(false)}
                >
                  Cancelar
                </button>
                <button className="primary">
                  {editId ? "Guardar cambios" : "Guardar cliente"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {contactModal && (
        <div className="backdrop" onMouseDown={() => setContactModal(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Agregar contacto"
            ref={contactDialog}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape") setContactModal(false);
            }}
            className="modal contact-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <p>{selected?.tradeName || selected?.businessName}</p>
                <h2>Agregar contacto</h2>
              </div>
              <button
                aria-label="Cerrar ficha de contacto"
                onClick={() => setContactModal(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={saveContact}>
              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              <label>
                Nombre completo
                <input
                  required
                  value={contactForm.fullName}
                  onChange={(e) =>
                    setContactForm({ ...contactForm, fullName: e.target.value })
                  }
                />
              </label>
              <label>
                Cargo
                <input
                  value={contactForm.position}
                  onChange={(e) =>
                    setContactForm({ ...contactForm, position: e.target.value })
                  }
                />
              </label>
              <div className="form-grid">
                <label>
                  Correo
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, email: e.target.value })
                    }
                  />
                </label>
                <label>
                  Teléfono
                  <input
                    value={contactForm.phone}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, phone: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setContactModal(false)}
                >
                  Cancelar
                </button>
                <button className="primary">Agregar contacto</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          ✓ {message}
        </div>
      )}
    </div>
  );
}
