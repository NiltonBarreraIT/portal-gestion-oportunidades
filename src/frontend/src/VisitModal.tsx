import { Time24 } from "./Time24";
import {useDialogFocus} from "./useDialogFocus";
import "./VisitPlan.css";
import VisitActionPicker from "./VisitActionPicker";
import { AccountKey } from "./accountKey";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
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
import { validTime24, fromChileFormParts, toChileFormParts } from "./visitDateTime";

type Props = {
  decisionNote?: string | null;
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
  decisionNote,
  initialDate = "",
  initialClient = "",
  visit,
  role = "Seller",
  onClose,
  onSaved,
}: Props) {
  const dialog=useDialogFocus();
  const saving = useRef(false);
  const visitStart = visit ? toChileFormParts(visit.startsAt) : null,
    visitEnd = visit ? toChileFormParts(visit.endsAt) : null;
  const delegated = role !== null && role !== "Seller";
  const [planId,choosePlan]=useState<number>();
  const [assignmentIds,setAssignments]=useState<number[]>(()=>visit?.assignmentIds ??
    (visit?.planActions??visit?.planLinks??[]).map(link=>link.assignmentId));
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
    [tasks, setTasks] = useState<
      (VisitTaskInput & { followVisitDate?: boolean })[]
    >(visit?.tasks?.map((x) => ({ title: x.title, dueAt: x.dueAt })) || []),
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
  const account = useContext(AccountKey);
  const storageKey = JSON.stringify([
    "visit-plan-v1",
    account,
    role,
    visit?.id ?? "new",
  ]);
  const [step, setStep] = useState(visit ? 2 : 0);
  const [invalid, setInvalid] = useState<{ field: string; message: string }>();
  const [dirty, setDirty] = useState(false);
  const [failedStorage, setFailedStorage] = useState(false);
  const [savedDraft, setSavedDraft] = useState(visit?.id);
  const [creationKey, setCreationKey] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const initialMatch = useRef(Boolean(initialClient && !visit));
  const snapshot = {
    planId,
    assignmentIds,
    step,
    contactDraft,
    showContactForm,
    sellerId,
    clientId,
    clientQuery,
    contactId,
    date,
    start,
    end,
    location,
    objective,
    activities,
    tasks,
    taskText,
    attendeeIds,
    attendeeChoice,
    creationKey,
    savedDraft,
  };
  const serial = JSON.stringify(snapshot);
  const [recovery, setRecovery] = useState<typeof snapshot | null>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return [0, 1, 2].includes(value?.step) &&
        Array.isArray(value.tasks) &&
        Array.isArray(value.attendeeIds) &&
        typeof value.creationKey === "string" &&
        typeof value.clientQuery === "string"
        ? value
        : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!dirty || recovery) return;
    try {
      sessionStorage.setItem(storageKey, serial);
    } catch {
      queueMicrotask(() => setFailedStorage(true));
    }
  }, [dirty, recovery, storageKey, serial]);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.closest(".visit-modal")?.scrollTo?.(0, 0);
  }, [step, recovery]);
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  const clearLocal = () => {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      setFailedStorage(true);
    }
  };
  const resume = () => {
    if (!recovery) return;
    initialMatch.current = false;
    setStep(recovery.step);
    if (recovery.contactDraft) setContactDraft(recovery.contactDraft);
    setShowContactForm(Boolean(recovery.showContactForm));
    setSellerId(recovery.sellerId);
    setAssignments(recovery.assignmentIds??[]);
    choosePlan(recovery.planId);
    setClientId(recovery.clientId);
    setClientQuery(recovery.clientQuery);
    setContactId(recovery.contactId);
    setDate(recovery.date);
    setStart(recovery.start);
    setEnd(recovery.end);
    setLocation(recovery.location);
    setObjective(recovery.objective);
    setActivities(recovery.activities);
    setTasks(recovery.tasks);
    setTaskText(recovery.taskText);
    setAttendeeIds(recovery.attendeeIds);
    setAttendeeChoice(recovery.attendeeChoice);
    setCreationKey(recovery.creationKey);
    setSavedDraft(recovery.savedDraft);
    setDirty(true);
    setRecovery(null);
  };
  const [reload, setReload] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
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
        if (!clientId && initialMatch.current && initialClient) {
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
          setLoadFailed(true);
          setError(apiErrorMessage(error));
        }
      });
    return () => {
      active = false;
    };
  }, [clientId, delegated, initialClient, sellerId, reload]);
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
          setLoadFailed(true);
          setError(apiErrorMessage(e));
        }
      });
    return () => {
      active = false;
    };
  }, [delegated, sellerId, reload]);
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
    setDirty(true);
    initialMatch.current = false;
    setInvalid(undefined);
    setError("");
    if(client.id!==clientId){setAssignments([]);choosePlan(undefined)}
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
      {
        title: taskText.trim(),
        followVisitDate: true,
      },
    ]);
    setTaskText("");
  };
  const payload = (): VisitInput => ({
    ...(role!=="Administrator" && (assignmentIds.length || visit || savedDraft!==undefined) ? {assignmentIds} : {}),
    ...(delegated ? { sellerId } : {}),
    clientId,
    contactId: contactId || null,
    startsAt: fromChileFormParts(date, start),
    endsAt: fromChileFormParts(date, end),
    location,
    objective,
    plannedActivities: activities,
    tasks: tasks.map((t) =>
      t.followVisitDate
        ? { title: t.title, dueAt: fromChileFormParts(date, "18:00") }
        : t,
    ),
    attendeeIds,
  });
  const backTo = (target: number) => {
    setError("");
    setInvalid(undefined);
    setStep(target);
  };
  const fieldProps = (name: string) =>
    invalid?.field === name
      ? { "aria-invalid": true, "aria-describedby": "plan-warning" }
      : {};
  const warning = (name: string) =>
    invalid?.field === name && (
      <span className="plan-warning" role="alert" id="plan-warning">
        {invalid.message}
      </span>
    );
  useEffect(() => {
    if (invalid)
      document
        .querySelector<HTMLElement>('.planning [aria-invalid="true"]')
        ?.focus();
  }, [invalid]);
  const validate = (through: number) => {
    const fail = (target: number, message: string, field?: string) => {
      setStep(target);
      if (field) setInvalid({ field, message });
      else setError(message);
      return false;
    };
    if (delegated && !sellerId)
      return fail(0, "Selecciona el responsable de la visita.", "sellerId");
    if (!selected?.isActive)
      return fail(0, "Busca al cliente y selecciónalo en la lista.", "client");
    if (showContactForm)
      return fail(
        0,
        "Guarda el contacto o cancela su creación para continuar.",
      );
    if (
      contactId &&
      !selected.contacts.some((c) => c.id === contactId && c.isActive)
    )
      return fail(
        0,
        "Selecciona un contacto activo o continúa sin contacto.",
        "contact",
      );
    if (through === 0) return true;
    if (!date) return fail(1, "Indica la fecha.", "date");
    if (!start) return fail(1, "Indica la hora de inicio.", "start");
    if (!end) return fail(1, "Indica la hora de término.", "end");
    if (!validTime24(start)) return fail(1, "Usa el formato de 24 horas, por ejemplo 09:30.", "start");
    if (!validTime24(end)) return fail(1, "Usa el formato de 24 horas, por ejemplo 15:30.", "end");
    if (end <= start)
      return fail(
        1,
        "La hora de término debe ser posterior a la de inicio.",
        "end",
      );
    if (
      [start, end].some((time) => {
        const local = toChileFormParts(fromChileFormParts(date, time));
        return local.date !== date || local.time !== time;
      })
    )
      return fail(
        1,
        "Ese horario no está disponible en Chile. Elige otra hora.",
      );
    if (!location.trim())
      return fail(
        1,
        "Escribe la dirección o indica si será una videollamada.",
        "location",
      );
    if (through === 1) return true;
    if(planId && !assignmentIds.length)
      return fail(2,"Marca al menos una acción o elige «Sin plan de acción».");
    if (!objective.trim())
      return fail(2, "Escribe qué esperas lograr en la visita.", "objective");
    if (taskText.trim() || attendeeChoice)
      return fail(
        2,
        "En los detalles opcionales, agrega o quita la tarea o el asistente pendiente.",
      );
    return true;
  };
  const persist = async (send: boolean) => {
    if (saving.current || contactBusy) return;
    if (visit && !canEditVisit(visit.status)) {
      setError(visitNotEditableMessage);
      return;
    }
    if (!validate(2)) return;
    setError("");
    saving.current = true;
    setBusy(true);
    let sending = false;
    try {
      const saved =
        savedDraft !== undefined
          ? await visitApi.update(savedDraft, payload())
          : await visitApi.create(payload(), creationKey);
      setSavedDraft(saved.id);
      if (send) {
        sending = true;
        await visitApi.send(saved.id);
      }
      setDirty(false);
      clearLocal();
      onSaved(send ? "Visita enviada para aprobación" : "Borrador guardado");
    } catch (e) {
      setError(
        (sending
          ? "El borrador se guardó. No se pudo confirmar el envío. "
          : "No se pudo confirmar el guardado. ") + apiErrorMessage(e),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const close = () => {
    if (!saving.current && !contactBusy) onClose();
  };
  const titles = [
    "¿A quién visitarás?",
    "¿Cuándo y dónde?",
    "¿Qué esperas lograr?",
  ];
  const contact = selected?.contacts.find((c) => c.id === contactId);
  return (
    <div className="backdrop" onMouseDown={close}>
      <section
        ref={dialog} tabIndex={-1}
        className="modal visit-modal planning"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-title"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !clientListOpen) close();
        }}
      >
        <div className="modal-head">
          <div>
            <p>
              {visit ? "Editar visita" : "Nueva visita"}
              {!recovery && " · Paso " + (step + 1) + " de 3"}
            </p>
            <h2 id="plan-title" tabIndex={-1} ref={heading}>
              {recovery ? "¿Retomar tu planificación?" : titles[step]}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Cerrar planificación"
            onClick={close}
            disabled={busy || contactBusy}
          >
            ×
          </button>
        </div>
        {recovery ? (
          <div className="plan-resume">
            <p>
              Hay un avance en esta pestaña para{" "}
              {recovery.clientQuery || "una visita sin cliente"}. Puedes
              retomarlo desde el paso {recovery.step + 1}.
            </p>
            <div className="actions">
              <button
                className="secondary"
                onClick={() => {
                  clearLocal();
                  setRecovery(null);
                }}
              >
                Descartar avance local
              </button>
              <button className="primary" onClick={resume}>
                Retomar visita
              </button>
            </div>
          </div>
        ) : (
          <>
            <ol className="plan-track" aria-label="Pasos de la visita">
              {["Cliente", "Fecha y lugar", "Revisión"].map((label, i) => (
                <li
                  key={label}
                  aria-current={step === i ? "step" : undefined}
                  className={step >= i ? "reached" : ""}
                >
                  <button
                    type="button"
                    disabled={i >= step || busy}
                    onClick={() => backTo(i)}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ol>
            {decisionNote && (
              <p className="plan-note">
                <strong>Observación de la revisión</strong>
                {decisionNote}
              </p>
            )}
            <form
              noValidate
              onChangeCapture={() => {
                setDirty(true);
                setInvalid(undefined);
                if (!loadFailed) setError("");
              }}
              onSubmit={(e) => {
                e.preventDefault();
                if (step < 2 && validate(step)) backTo(step + 1);
              }}
            >
              {error && (
                <div
                  ref={alert}
                  tabIndex={-1}
                  className="form-error"
                  role="alert"
                >
                  {error}
                  {loadFailed && (
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setLoadFailed(false);
                        setReload((x) => x + 1);
                      }}
                    >
                      Reintentar
                    </button>
                  )}
                </div>
              )}
              <fieldset className="plan-body" disabled={busy || contactBusy}>
                {step === 0 && (
                  <>
                    {delegated && (
                      <div>
                        <label>
                          Responsable asignado
                          <select
                            required
                            {...fieldProps("sellerId")}
                            value={sellerId}
                            onChange={(e) => {
                              setSellerId(Number(e.target.value));
                              choosePlan(undefined);
                              setAssignments([]);
                              setClients([]);
                              setClientId(0);
                              setContactId(0);
                              setClientQuery("");
                              setShowContactForm(false);
                              initialMatch.current = false;
                            }}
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
                        {warning("sellerId")}
                      </div>
                    )}
                    <div className="form-grid">
                      <div>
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
                              {...fieldProps("client")}
                              value={clientQuery}
                              onFocus={() => setClientListOpen(true)}
                              onChange={(e) => {
                                initialMatch.current = false;
                                setClientQuery(e.target.value);
                                choosePlan(undefined);
                                setAssignments([]);
                                setClientId(0);
                                setContactId(0);
                                setShowContactForm(false);
                                setClientListOpen(true);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Escape")
                                  setClientListOpen(false);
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
                                      <span>
                                        {c.tradeName || c.businessName}
                                      </span>
                                      <small>
                                        {
                                          c.contacts.filter((x) => x.isActive)
                                            .length
                                        }{" "}
                                        contacto
                                        {c.contacts.filter((x) => x.isActive)
                                          .length === 1
                                          ? ""
                                          : "s"}
                                      </small>
                                    </button>
                                  ))
                                ) : (
                                  <p>
                                    No encontramos clientes con ese nombre o
                                    RUT.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </label>
                        {warning("client")}
                      </div>
                      <div className="contact-field">
                        <div>
                          <label>
                            Contacto (opcional)
                            <select
                              {...fieldProps("contact")}
                              value={contactId}
                              onChange={(e) =>
                                setContactId(Number(e.target.value))
                              }
                              disabled={!selected}
                            >
                              <option value={0}>Continuar sin contacto</option>
                              {selected?.contacts
                                .filter((c) => c.isActive)
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.fullName} — {c.position}
                                  </option>
                                ))}
                            </select>
                          </label>
                          {warning("contact")}
                        </div>
                        {selected && (
                          <button
                            type="button"
                            className="contact-add-trigger"
                            onClick={() =>
                              setShowContactForm((value) => !value)
                            }
                          >
                            {showContactForm ? "Cancelar" : "+ Crear contacto"}
                          </button>
                        )}
                      </div>
                    </div>
                    {selected && showContactForm && (
                      <section
                        className="quick-contact"
                        aria-label="Nuevo contacto"
                      >
                        <div>
                          <strong>
                            Nuevo contacto para{" "}
                            {selected.tradeName || selected.businessName}
                          </strong>
                          <small>
                            Se guardará también en el portal de cotizaciones.
                          </small>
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
                          disabled={
                            contactBusy || !contactDraft.fullName.trim()
                          }
                          onClick={createContact}
                        >
                          {contactBusy ? "Guardando…" : "Guardar y seleccionar"}
                        </button>
                      </section>
                    )}
                  </>
                )}
                {step === 1 && (
                  <>
                    <p className="plan-context">
                      {selected?.tradeName || selected?.businessName} · Hora de
                      Santiago (24 h). Escribe 1530 para indicar las 15:30.
                    </p>
                    <div className="form-grid">
                      <div>
                        <label>
                          Fecha
                          <input
                            type="date"
                            required
                            {...fieldProps("date")}
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                          />
                        </label>
                        {warning("date")}
                      </div>
                      <div className="time-pair">
                        <div>
                          <label>
                            Desde
                            <Time24
                              required
                              {...fieldProps("start")}
                              value={start}
                              onValue={setStart}
                            />
                          </label>
                          {warning("start")}
                        </div>
                        <div>
                          <label>
                            Hasta
                            <Time24
                              required
                              {...fieldProps("end")}
                              value={end}
                              onValue={setEnd}
                            />
                          </label>
                          {warning("end")}
                        </div>
                      </div>
                    </div>
                    <div>
                      <label>
                        Lugar o modalidad
                        <input
                          required
                          {...fieldProps("location")}
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="Dirección, oficina o videollamada"
                        />
                      </label>
                      {warning("location")}
                    </div>
                  </>
                )}
                {step === 2 && (
                  <>
                    <div className="plan-summary">
                      <div>
                        <strong>
                          {selected?.tradeName ||
                            selected?.businessName ||
                            clientQuery}
                        </strong>
                        {contact && <span>{contact.fullName}</span>}
                        {delegated && (
                          <span>
                            Responsable:{" "}
                            {
                              sellers.find((s) => s.id === sellerId)
                                ?.displayName
                            }
                          </span>
                        )}
                      </div>
                      <div>
                        <strong>
                          {date.split("-").reverse().join("/")} · {start} a{" "}
                          {end}
                        </strong>
                        <span>{location}</span>
                      </div>
                    </div>
                    <div>
                      <label>
                        Objetivo de la visita
                        <textarea
                          required
                          {...fieldProps("objective")}
                          value={objective}
                          onChange={(e) => setObjective(e.target.value)}
                          placeholder="¿Qué resultado esperas obtener?"
                        />
                      </label>
                      {warning("objective")}
                    </div>
                    {role!=="Administrator"&&clientId>0&&<VisitActionPicker
                      selected={planId} choose={choosePlan}
                      key={sellerId+"-"+clientId} clientId={clientId}
                      sellerId={delegated?sellerId:undefined} ids={assignmentIds} change={setAssignments}/>}
                    <details
                      className="plan-extra"
                      open={Boolean(
                        activities ||
                        tasks.length ||
                        attendeeIds.length ||
                        taskText ||
                        attendeeChoice,
                      )}
                    >
                      <summary>Agregar detalles opcionales</summary>
                      <p>Actividades, asistentes y tareas de preparación</p>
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
                          Puedes definirlos ahora o incorporarlos posteriormente
                          desde el detalle de la visita.
                        </p>
                        <div className="attendee-add">
                          <select
                            aria-label="Seleccionar asistente"
                            value={attendeeChoice}
                            onChange={(e) =>
                              setAttendeeChoice(Number(e.target.value))
                            }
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
                            disabled={
                              !attendeeChoice || attendeeIds.length >= 20
                            }
                            onClick={() => {
                              setAttendeeIds((current) => [
                                ...current,
                                attendeeChoice,
                              ]);
                              setAttendeeChoice(0);
                            }}
                          >
                            Agregar
                          </button>
                        </div>
                        <div className="attendee-chips">
                          {attendeeIds.map((id) => {
                            const user = directory.find(
                              (item) => item.id === id,
                            );
                            return (
                              <span key={id}>
                                <b>{user?.displayName || `Usuario #${id}`}</b>
                                <small>{user?.role || user?.email}</small>
                                <button
                                  type="button"
                                  aria-label={`Quitar ${user?.displayName || "asistente"}`}
                                  onClick={() => {
                                    setDirty(true);
                                    setAttendeeIds((current) =>
                                      current.filter((value) => value !== id),
                                    );
                                  }}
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
                                onClick={() => {
                                  setDirty(true);
                                  setTasks((x) => x.filter((_, n) => n !== i));
                                }}
                                aria-label={`Quitar ${t.title}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </fieldset>
                    </details>
                  </>
                )}
              </fieldset>
              <div className="plan-footer">
                <small>
                  {failedStorage
                    ? "No se pudo guardar en esta pestaña. Mantén abierta la ventana."
                    : dirty
                      ? "Avance guardado en esta pestaña."
                      : step === 2
                        ? "Solo se enviará cuando elijas enviar para aprobación."
                        : "El avance se guarda en esta pestaña."}
                </small>
                <div className="actions">
                  <button
                    type="button"
                    className="ghost"
                    disabled={busy || contactBusy}
                    onClick={() => (step ? backTo(step - 1) : close())}
                  >
                    {step ? "Atrás" : dirty ? "Cerrar" : "Cancelar"}
                  </button>
                  {step < 2 ? (
                    <button
                      key="next"
                      type="submit"
                      className="primary"
                      disabled={contactBusy}
                    >
                      Continuar
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => persist(false)}
                      >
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
                    </>
                  )}
                </div>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
