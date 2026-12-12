import { useEffect, useMemo, useRef, useState } from "react";
import {
  actorApi,
  apiErrorMessage,
  clientApi,
  directoryApi,
  visitApi,
} from "./api";
import type {
  Client,
  DirectoryUser,
  EligibleSeller,
  Visit,
  VisitInput,
  VisitTaskInput,
} from "./api";
import { canEditVisit, visitNotEditableMessage } from "./access";
import type { AppRole } from "./access";
import { fromChileFormParts, toChileFormParts } from "./visitDateTime";

type Props = {
  initialDate?: string;
  initialClient?: string;
  visit?: Visit | null;
  role?: AppRole | null;
  onClose: () => void;
  onSaved: (message: string) => void;
};
const searchable = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export default function VisitModal({
  initialDate = "",
  initialClient = "",
  visit,
  role = "Seller",
  onClose,
  onSaved,
}: Props) {
  const savedId = useRef<number | undefined>(visit?.id);
  const saving = useRef(false);
  const visitStart = visit ? toChileFormParts(visit.startsAt) : null,
    visitEnd = visit ? toChileFormParts(visit.endsAt) : null;
  const delegated = role !== null && role !== "Seller";
  const [clients, setClients] = useState<Client[]>([]),
    [clientQuery, setClientQuery] = useState(
      initialClient ||
        visit?.client?.tradeName ||
        visit?.client?.businessName ||
        "",
    ),
    [clientListOpen, setClientListOpen] = useState(false),
    [sellers, setSellers] = useState<EligibleSeller[]>([]),
    [sellerId, setSellerId] = useState(visit?.sellerId || 0),
    [clientId, setClientId] = useState(
      visit?.clientId || visit?.client?.id || 0,
    ),
    [contactId, setContactId] = useState(visit?.contactId || 0),
    [date, setDate] = useState(initialDate || visitStart?.date || ""),
    [start, setStart] = useState(visitStart?.time || ""),
    [end, setEnd] = useState(visitEnd?.time || ""),
    [location, setLocation] = useState(visit?.location || ""),
    [objective, setObjective] = useState(visit?.objective || ""),
    [activities, setActivities] = useState(visit?.plannedActivities || ""),
    [tasks, setTasks] = useState<VisitTaskInput[]>(
      visit?.tasks?.map((x) => ({ title: x.title, dueAt: x.dueAt })) || [],
    ),
    [taskText, setTaskText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [showContactForm, setShowContactForm] = useState(false),
    [contactBusy, setContactBusy] = useState(false),
    [contactDraft, setContactDraft] = useState({
      fullName: "",
      position: "",
      email: "",
      phone: "",
    });
  const [directory, setDirectory] = useState<DirectoryUser[]>([]),
    [attendeeIds, setAttendeeIds] = useState<number[]>(
      visit?.attendees?.map((x) => x.directoryUserId) ||
        visit?.attendeeIds ||
        [],
    ),
    [attendeeChoice, setAttendeeChoice] = useState(0);
  useEffect(() => {
    let active = true;
    clientApi
      .list("", delegated && sellerId ? sellerId : undefined)
      .then((data) => {
        if (!active) return;
        setClients(data);
        if (clientId && !data.some((client) => client.id === clientId)) {
          setClientId(0);
          setClientQuery("");
          setContactId(0);
        }
        if (!clientId && initialClient) {
          const found = data.find(
            (c) => (c.tradeName || c.businessName) === initialClient,
          );
          if (found) {
            setClientId(found.id);
            setClientQuery(found.tradeName || found.businessName);
          }
        }
      })
      .catch((error) => {
        if (active) {
          setClients([]);
          setError(apiErrorMessage(error));
        }
      });
    return () => {
      active = false;
    };
  }, [clientId, delegated, initialClient, sellerId]);
  useEffect(() => {
    if (!delegated) return;
    let active = true;
    actorApi
      .eligibleSellers()
      .then((data) => {
        if (active) {
          setSellers(data);
          if (!sellerId && data.length === 1) setSellerId(data[0].id);
        }
      })
      .catch((e) => {
        if (active) {
          setSellers([]);
          setError(apiErrorMessage(e));
        }
      });
    return () => {
      active = false;
    };
  }, [delegated, sellerId]);
  useEffect(() => {
    let active = true;
    directoryApi
      .list()
      .then((data) => {
        if (active) setDirectory(data);
      })
      .catch(() => {
        if (active) setDirectory([]);
      });
    return () => {
      active = false;
    };
  }, []);
  const selected = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId],
  );
  const clientMatches = useMemo(() => {
    const query = searchable(clientQuery.trim());
    return clients
      .filter(
        (c) =>
          c.isActive &&
          (!query ||
            searchable(
              `${c.tradeName || ""} ${c.businessName} ${c.taxId}`,
            ).includes(query)),
      )
      .slice(0, 20);
  }, [clients, clientQuery]);
  const chooseClient = (client: Client) => {
    setClientId(client.id);
    setClientQuery(client.tradeName || client.businessName);
    setContactId(0);
    setShowContactForm(false);
    setContactDraft({ fullName: "", position: "", email: "", phone: "" });
    setClientListOpen(false);
  };
  const createContact = async () => {
    if (!selected || !contactDraft.fullName.trim() || contactBusy) return;
    setContactBusy(true);
    setError("");
    try {
      const saved = await clientApi.addContact(selected.id, {
        fullName: contactDraft.fullName.trim(),
        position: contactDraft.position.trim(),
        email: contactDraft.email.trim(),
        phone: contactDraft.phone.trim(),
      });
      setClients((current) =>
        current.map((client) =>
          client.id === selected.id
            ? { ...client, contacts: [...client.contacts, saved] }
            : client,
        ),
      );
      setContactId(saved.id);
      setContactDraft({ fullName: "", position: "", email: "", phone: "" });
      setShowContactForm(false);
    } catch (e) {
      setError(`No se pudo crear el contacto. ${apiErrorMessage(e)}`);
    } finally {
      setContactBusy(false);
    }
  };
  const addTask = () => {
    if (!taskText.trim()) return;
    setTasks((x) => [
      ...x,
      { title: taskText.trim(), dueAt: date ? `${date}T18:00:00-03:00` : null },
    ]);
    setTaskText("");
  };
  const payload = (): VisitInput => ({
    ...(delegated ? { sellerId } : {}),
    clientId,
    contactId: contactId || null,
    startsAt: fromChileFormParts(date, start),
    endsAt: fromChileFormParts(date, end),
    location,
    objective,
    plannedActivities: activities,
    tasks,
    attendeeIds,
  });
  const persist = async (send: boolean) => {
    if (visit && !canEditVisit(visit.status)) {
      setError(visitNotEditableMessage);
      return;
    }
    setError("");
    if (
      (delegated && !sellerId) ||
      !clientId ||
      !date ||
      !start ||
      !end ||
      !location.trim() ||
      !objective.trim()
    ) {
      setError(
        delegated && !sellerId
          ? "Selecciona el vendedor asignado."
          : "Completa cliente, fecha, horario, lugar y objetivo.",
      );
      return;
    }
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const saved =
        savedId.current !== undefined
          ? await visitApi.update(savedId.current, payload())
          : await visitApi.create(payload());
      savedId.current = saved.id;
      if (send) await visitApi.send(saved.id);
      localStorage.removeItem("visit-recovery");
      onSaved(send ? "Visita enviada para aprobación" : "Borrador guardado");
    } catch (e) {
      localStorage.setItem("visit-recovery", JSON.stringify(payload()));
      setError(
        `No se pudo guardar. Tus datos quedaron protegidos en este navegador. ${apiErrorMessage(e)}`,
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="backdrop" onMouseDown={onClose}>
      <section
        className="modal visit-modal"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <p>{visit ? "Editar planificación" : "Nueva planificación"}</p>
            <h2>Solicitar visita</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persist(false);
          }}
        >
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {delegated && (
            <label>
              Responsable asignado
              <select
                required
                value={sellerId}
                onChange={(e) => setSellerId(Number(e.target.value))}
              >
                <option value={0} disabled>
                  Selecciona un usuario
                </option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="form-grid">
            <label>
              Cliente
              <div
                className="client-picker"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget))
                    setClientListOpen(false);
                }}
              >
                <input
                  role="combobox"
                  aria-expanded={clientListOpen}
                  aria-controls="client-results"
                  aria-autocomplete="list"
                  value={clientQuery}
                  onFocus={() => setClientListOpen(true)}
                  onChange={(e) => {
                    setClientQuery(e.target.value);
                    setClientId(0);
                    setContactId(0);
                    setShowContactForm(false);
                    setClientListOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setClientListOpen(false);
                    if (
                      e.key === "Enter" &&
                      clientListOpen &&
                      clientMatches.length
                    ) {
                      e.preventDefault();
                      chooseClient(clientMatches[0]);
                    }
                  }}
                  placeholder="Buscar cliente por nombre o RUT"
                  autoComplete="off"
                />
                {clientListOpen && (
                  <div
                    id="client-results"
                    className="client-picker-results"
                    role="listbox"
                  >
                    {clientMatches.length ? (
                      clientMatches.map((c) => (
                        <button
                          type="button"
                          role="option"
                          aria-selected={c.id === clientId}
                          key={c.id}
                          onClick={() => chooseClient(c)}
                        >
                          <span>{c.tradeName || c.businessName}</span>
                          <small>
                            {c.contacts.filter((x) => x.isActive).length}{" "}
                            contacto
                            {c.contacts.filter((x) => x.isActive).length === 1
                              ? ""
                              : "s"}
                          </small>
                        </button>
                      ))
                    ) : (
                      <p>No encontramos clientes con ese nombre o RUT.</p>
                    )}
                  </div>
                )}
              </div>
            </label>
            <div className="contact-field">
            <label>
              Contacto cliente
                <select
                  value={contactId}
                  onChange={(e) => setContactId(Number(e.target.value))}
                  disabled={!selected}
                >
                  <option value={0}>Sin contacto cliente específico</option>
                  {selected?.contacts
                    .filter((c) => c.isActive)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} — {c.position}
                      </option>
                    ))}
                </select>
              </label>
              {selected && (
                <button
                  type="button"
                  className="contact-add-trigger"
                  onClick={() => setShowContactForm((value) => !value)}
                >
                  {showContactForm ? "Cancelar" : "+ Crear contacto"}
                </button>
              )}
            </div>
          </div>
          {selected &&
            selected.contacts.filter((c) => c.isActive).length === 0 &&
            !showContactForm && (
              <div className="contact-empty">
                <span>Este cliente aún no tiene contactos.</span>
                <button type="button" onClick={() => setShowContactForm(true)}>
                  Crear el primero
                </button>
              </div>
            )}
          {selected && showContactForm && (
            <section className="quick-contact" aria-label="Nuevo contacto">
              <div>
                <strong>
                  Nuevo contacto para{" "}
                  {selected.tradeName || selected.businessName}
                </strong>
                <small>Se guardará también en el portal de cotizaciones.</small>
              </div>
              <div className="quick-contact-grid">
                <label>
                  Nombre completo
                  <input
                    required
                    value={contactDraft.fullName}
                    onChange={(e) =>
                      setContactDraft({
                        ...contactDraft,
                        fullName: e.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Cargo
                  <input
                    value={contactDraft.position}
                    onChange={(e) =>
                      setContactDraft({
                        ...contactDraft,
                        position: e.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Correo
                  <input
                    type="email"
                    value={contactDraft.email}
                    onChange={(e) =>
                      setContactDraft({
                        ...contactDraft,
                        email: e.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Teléfono
                  <input
                    value={contactDraft.phone}
                    onChange={(e) =>
                      setContactDraft({
                        ...contactDraft,
                        phone: e.target.value,
                      })
                    }
                  />
                </label>
              </div>
              <button
                type="button"
                className="primary quick-contact-save"
                disabled={contactBusy || !contactDraft.fullName.trim()}
                onClick={createContact}
              >
                {contactBusy ? "Guardando…" : "Guardar y seleccionar"}
              </button>
            </section>
          )}
          <div className="form-grid">
            <label>
              Fecha
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <div className="time-pair">
              <label>
                Desde
                <input
                  type="time"
                  required
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                Hasta
                <input
                  type="time"
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
          </div>
          <label>
            Lugar o modalidad
            <input
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Dirección, oficina o videollamada"
            />
          </label>
          <label>
            Objetivo de la visita
            <textarea
              required
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="¿Qué resultado esperas obtener?"
            />
          </label>
          <label>
            Actividades planificadas
            <textarea
              value={activities}
              onChange={(e) => setActivities(e.target.value)}
              placeholder="Describe lo que realizarás con el cliente"
            />
          </label>
          <fieldset className="attendee-fieldset">
            <legend>
              Asistentes internos <small>Opcional</small>
            </legend>
            <p>
              Puedes definirlos ahora o incorporarlos posteriormente desde el
              detalle de la visita.
            </p>
            <div className="attendee-add">
              <select
                aria-label="Seleccionar asistente"
                value={attendeeChoice}
                onChange={(e) => setAttendeeChoice(Number(e.target.value))}
              >
                <option value={0}>Selecciona una persona</option>
                {directory
                  .filter((user) => !attendeeIds.includes(user.id))
                  .map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.displayName} — {user.role || user.email}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!attendeeChoice}
                onClick={() => {
                  setAttendeeIds((current) => [...current, attendeeChoice]);
                  setAttendeeChoice(0);
                }}
              >
                Agregar
              </button>
            </div>
            <div className="attendee-chips">
              {attendeeIds.map((id) => {
                const user = directory.find((item) => item.id === id);
                return (
                  <span key={id}>
                    <b>{user?.displayName || `Usuario #${id}`}</b>
                    <small>{user?.role || user?.email}</small>
                    <button
                      type="button"
                      aria-label={`Quitar ${user?.displayName || "asistente"}`}
                      onClick={() =>
                        setAttendeeIds((current) =>
                          current.filter((value) => value !== id),
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend>Mis tareas de preparación</legend>
            <div className="inline">
              <input
                value={taskText}
                onChange={(e) => setTaskText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTask();
                  }
                }}
                placeholder="Ej. Preparar muestras"
              />
              <button type="button" onClick={addTask}>
                Agregar
              </button>
            </div>
            <div className="task-chips">
              {tasks.map((t, i) => (
                <span key={`${t.title}-${i}`}>
                  {t.title}
                  <button
                    type="button"
                    onClick={() => setTasks((x) => x.filter((_, n) => n !== i))}
                    aria-label={`Quitar ${t.title}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </fieldset>
          <div className="actions">
            <button type="button" className="ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="secondary" disabled={busy}>
              Guardar borrador
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => persist(true)}
            >
              {busy ? "Guardando…" : "Enviar para aprobación"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
