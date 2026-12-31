import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "../src/App";
import VisitModal from "../src/VisitModal";
import { actorApi, clientApi, notificationApi, visitApi, taskApi } from "../src/api";
import type { Client, Visit, VisitDetail } from "../src/api";

const client: Client = {
  id: 8,
  taxId: "",
  businessName: "Cliente de prueba",
  isActive: true,
  contacts: [{ id: 1, fullName: "Contacto de prueba", isActive: true }],
};

function visit(status: Visit["status"]): Visit {
  return {
    id: 15,
    clientId: client.id,
    contactId: client.contacts[0].id,
    contact: client.contacts[0],
    sellerId: 1,
    client,
    startsAt: "2026-12-09T09:30:00-03:00",
    endsAt: "2026-12-09T10:30:00-03:00",
    location: "Santiago",
    objective: "Revisar el proyecto",
    plannedActivities: "",
    status,
    tasks: [],
  };
}

function stubLists(visits: Visit[] = []) {
  vi.spyOn(visitApi,"actions").mockResolvedValue([]);
  vi.spyOn(clientApi, "list").mockResolvedValue([client]);
  vi.spyOn(notificationApi, "list").mockResolvedValue([]);
  vi.spyOn(actorApi, "eligibleSellers").mockResolvedValue([{ id:1, displayName:"Vendedor Prueba" }]);
  vi.spyOn(visitApi,"getDetail").mockImplementation(async(id)=>detailFrom(visits.find(item=>item.id===id)??visit(4)));
  return vi.spyOn(visitApi, "list").mockResolvedValue(visits);
}

function detailFrom(item:Visit):VisitDetail{return {id:item.id,status:item.status,client:item.client!,contact:item.contact??null,seller:{id:item.sellerId,displayName:'Vendedor Prueba'},startsAt:item.startsAt,endsAt:item.endsAt,location:item.location,objective:item.objective,plannedActivities:item.plannedActivities,tasks:[],comments:[],history:[],capabilities:{canEditPlanning:item.status===0||item.status===2,canDecide:false,canUpdateTasks:false,canAddBoardTask:false,canComment:false,canClose:false}}}

beforeEach(()=>{vi.setSystemTime(new Date("2026-12-13T14:00:00Z"))});
afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

test("Tareas abre la tarea exacta y mantiene el filtro al volver", async () => {
  stubLists([visit(4)]);
  const task = { id: 27, title: "Confirmar asistencia", visitId: 15, client: client.businessName,
    assignee: "Vendedor", overdue: true, inProgress: false, dueAt: "2026-12-01T10:00:00Z" };
  vi.mocked(visitApi.getDetail).mockResolvedValue({
    ...detailFrom(visit(4)),
    tasks: [{ ...task, origin: "Seller", status: "Pending", version: 1, isRequired: false, comments: [], assignee: null }],
  });
  const list = vi.spyOn(taskApi, "list").mockResolvedValue({ rows:[task], total:1, page:0, size:12 });
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", {name:"Tareas"}));
  await user.click(screen.getByRole("button", {name:"Vencidas"}));
  await user.click(await screen.findByRole("button", {name:/Ver tarea en la visita/}));
  expect(await screen.findByRole("article", {name:task.title})).toHaveFocus();
  await user.click(screen.getByRole("button", {name:"Cerrar detalle de visita"}));
  expect(await screen.findByRole("button", {name:"Vencidas"})).toHaveAttribute("aria-pressed","true");
  expect(list).toHaveBeenLastCalledWith("overdue",0,expect.any(AbortSignal));
});

test("el calendario conserva el filtro al cerrar el detalle", async () => {
  stubLists([visit(4)]);
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole("button", {name:"Calendario"}));
  const filter = screen.getByRole("option", {name:"Todas"}).closest("select")!;
  await user.selectOptions(filter, "Aprobada");
  await user.click(await screen.findByText(client.businessName));
  await user.click(await screen.findByRole("button", {name:"Cerrar detalle de visita"}));
  expect(screen.getByRole("option", {name:"Todas"}).closest("select")).toHaveValue("Aprobada");
});

test("a seller never sees the approvals navigation or pending-review card", () => {
  stubLists();
  render(<App />);

  expect(screen.queryByRole("button", { name: "Aprobaciones" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Revisar pendientes" })).not.toBeInTheDocument();
});

test.each([[1, "/visitas/15"], [4, "/visitas/15"], [4, "/calendario?visita=15"]])("a read notification opens its exact visit with status %s from %s", async (status, link) => {
  const target = visit(status);
  stubLists([{ ...visit(1), id: 12 }, target]);
  vi.mocked(notificationApi.list).mockResolvedValue([{
    id: 3, type: "visit.submitted", title: "Nueva visita pendiente", message: "Revisar",
    link, createdAt: target.startsAt, readAt: target.startsAt,
  }]);
  const get = vi.spyOn(visitApi, "get").mockResolvedValue(target);
  const markRead = vi.spyOn(notificationApi, "markRead");
  const user = userEvent.setup();
  render(<App />);

  await user.selectOptions(screen.getByRole("combobox"), "CommercialManager");
  const bell = screen.getByRole("button", { name: /notificaciones sin leer/ });
  await user.click(bell);
  await user.click(await screen.findByRole("button", { name: /nueva visita pendiente/i }));

  if (status === 1) {
    expect(await screen.findByText("Solicitud de visita #15")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Aprobar visita" })).toBeVisible();
  } else {
    expect(await screen.findByRole("dialog")).toHaveTextContent("Detalle de visita");
    expect(screen.getByRole("dialog")).toHaveTextContent("Cliente de prueba");
    expect(screen.queryByRole("button", { name: "Aprobar visita" })).toBeNull();
  }
  expect(get).toHaveBeenCalledWith(15, expect.any(AbortSignal));
  expect(markRead).not.toHaveBeenCalled();
  expect(bell).toHaveAttribute("aria-expanded", "false");
});

test("switching from administrator to seller leaves approvals and closes the visit modal", async () => {
  const list = stubLists([visit(1)]);
  const user = userEvent.setup();
  render(<App />);
  const rolePicker = screen.getByRole("combobox");

  await user.selectOptions(rolePicker, "Administrator");
  await user.click(screen.getByRole("button", { name: "Revisar pendientes" }));
  expect(screen.getByRole("heading", { name: "Aprobaciones" })).toBeVisible();
  expect(list).toHaveBeenCalledWith(1);
  await user.click(screen.getByRole("button", { name: "+ Nueva visita" }));
  expect(screen.getByRole("dialog")).toBeVisible();

  await user.selectOptions(rolePicker, "Seller");

  expect(screen.getByRole("heading", { name: "Tu jornada comercial" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Aprobaciones" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Aprobar visita" })).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test.each(["Seller", "CommercialManager"])("an approved visit opens read-only detail for %s", async (role) => {
  stubLists([visit(4)]);
  const user = userEvent.setup();
  render(<App />);

  await user.selectOptions(screen.getByRole("combobox"), role);
  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText("Cliente de prueba"));

  expect(await screen.findByRole("dialog")).toHaveTextContent("Revisar el proyecto");
  expect(screen.queryByLabelText("Objetivo de la visita")).not.toBeInTheDocument();
});

test("a manager reviews linked plan actions and approves only the additional actions they entered", async () => {
  const pending = visit(1);
  stubLists([pending]);
  const linked = {
    assignmentId: 13, planId: 3, planName: "Zona Sur", title: "Mapear base instalada",
    progress: 25, deliverable: "Registrar hallazgos",
  };
  vi.mocked(visitApi.actions).mockResolvedValue([
    linked,
    { ...linked, assignmentId: 14, title: "Validar inventario" },
    { ...linked, assignmentId: 15, planId: 4, planName: "Servicios", title: "Revisar contratos" },
  ]);
  const pendingDetail = detailFrom(pending);
  vi.mocked(visitApi.getDetail).mockResolvedValue({
    ...pendingDetail,
    capabilities: { ...pendingDetail.capabilities, canDecide: true },
    plannedActivities: "Actividad registrada antes del cambio de formulario",
    planActions: [linked],
    tasks: [{ id: 9, title: "Preparar antecedentes", origin: "Seller", status: "Pending", version: 1, isRequired: false, comments: [] }],
  });
  const approve = vi.spyOn(visitApi, "approve").mockResolvedValue(visit(4));
  const user = userEvent.setup();
  render(<App />);

  await user.selectOptions(screen.getByRole("combobox"), "CommercialManager");
  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText(client.businessName));
  expect(await screen.findByRole("heading", { name: "Acciones de la visita (2)" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Plan de acción · Zona Sur" })).toBeVisible();
  expect(screen.getByText("Mapear base instalada")).toBeVisible();
  expect(screen.getByText("Registrar hallazgos")).toBeVisible();
  expect(screen.getByText("Avance actual · 25 %")).toBeVisible();
  expect(screen.getByText("Preparar antecedentes")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Acciones propuestas por el vendedor" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Acciones adicionales del gerente" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Actividades planificadas" })).not.toBeInTheDocument();
  expect(screen.queryByText("Actividad registrada antes del cambio de formulario")).not.toBeInTheDocument();

  const plan = await screen.findByRole("combobox", { name: "Agregar acciones de un plan" });
  expect(visitApi.actions).toHaveBeenCalledWith(pending.clientId, pending.sellerId);
  await user.selectOptions(plan, "3");
  expect(screen.queryByRole("checkbox", { name: /Mapear base instalada/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /Validar inventario/ }));
  await user.selectOptions(plan, "4");
  await user.click(screen.getByRole("checkbox", { name: /Revisar contratos/ }));

  await user.type(screen.getByRole("textbox", { name: "Nueva acción para el vendedor" }), "Incluir comparativo");
  await user.click(screen.getByRole("button", { name: "Agregar", exact: true }));
  expect(screen.getByRole("heading", { name: "Acciones de la visita (5)" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Aprobar visita" }));
  expect(approve).toHaveBeenCalledWith(pending.id, [{ title: "Incluir comparativo", dueAt: pending.startsAt }], [14, 15]);
});

test("double-clicking a monthly event does not open a new visit", async () => {
  stubLists([visit(4)]);
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.dblClick(await screen.findByText(client.businessName));

  expect(await screen.findByRole("dialog")).toHaveTextContent("Revisar el proyecto");
  expect(screen.queryByLabelText("Objetivo de la visita")).not.toBeInTheDocument();
});

test("after sending a draft the calendar discards the stale editable event and reloads its status", async () => {
  const draft = { ...visit(0), plannedActivities: "Revisar el tablero en terreno" };
  const pending = visit(1);
  let finishRefresh!: (visits: Visit[]) => void;
  const refresh = new Promise<Visit[]>((resolve) => {
    finishRefresh = resolve;
  });
  stubLists([draft]).mockResolvedValueOnce([draft]).mockReturnValueOnce(refresh);
  const update = vi.spyOn(visitApi, "update").mockResolvedValue(draft);
  const send = vi.spyOn(visitApi, "send").mockResolvedValue(pending);
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText(client.businessName));
  await user.click(screen.getByRole("button", { name: "Enviar para aprobación" }));

  expect(update).toHaveBeenCalledWith(
    draft.id,
    expect.objectContaining({ plannedActivities: draft.plannedActivities }),
  );
  expect(send).toHaveBeenCalledWith(draft.id);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByText(client.businessName)).not.toBeInTheDocument();

  finishRefresh([pending]);
  await user.click(await screen.findByText(client.businessName));

  expect(await screen.findByRole("dialog")).toHaveTextContent("Revisar el proyecto");
});

test("changes requested opens the editor for the selected visit", async () => {
  stubLists([visit(2)]);
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText("Cliente de prueba"));

  expect(screen.getByRole("dialog")).toBeVisible();
  expect(screen.getByLabelText("Objetivo de la visita")).toHaveValue("Revisar el proyecto");
});

test("a stale pending calendar event can be corrected and resent from the fresh visit detail", async () => {
  const returned = { ...visit(2), objective: "Revisar la base instalada" };
  stubLists([visit(1)]);
  vi.mocked(visitApi.getDetail).mockResolvedValue({
    ...detailFrom(returned),
    decisionNote: "Vincula la acción del plan",
  });
  vi.mocked(visitApi.actions).mockResolvedValue([{
    assignmentId: 13, planId: 3, planName: "Zona Sur", title: "Mapear base instalada",
    progress: 0, deliverable: "Registrar hallazgos", clientMatch: true,
  }]);
  const update = vi.spyOn(visitApi, "update").mockResolvedValue(returned);
  const send = vi.spyOn(visitApi, "send").mockResolvedValue(visit(1));
  const user = userEvent.setup();
  render(<App />);

  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText(client.businessName));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Con observaciones");
  await user.click(screen.getByRole("button", { name: "Corregir" }));

  expect(screen.getByRole("dialog")).toHaveTextContent("Vincula la acción del plan");
  expect(screen.getByLabelText("Objetivo de la visita")).toHaveValue(returned.objective);
  await user.click(await screen.findByRole("checkbox", { name: /Mapear base instalada/ }));
  await user.click(screen.getByRole("button", { name: "Enviar para aprobación" }));
  expect(update).toHaveBeenCalledWith(returned.id, expect.objectContaining({ assignmentIds: [13] }));
  expect(send).toHaveBeenCalledWith(returned.id);
});

test("the visit modal rejects saving or sending a visit in a non-editable state", async () => {
  const approved = visit(4);
  stubLists();
  const update = vi.spyOn(visitApi, "update").mockResolvedValue(approved);
  const send = vi.spyOn(visitApi, "send").mockResolvedValue(approved);
  const onSaved = vi.fn();
  const user = userEvent.setup();
  render(<VisitModal visit={approved} onClose={vi.fn()} onSaved={onSaved} />);
  const sendButton = screen.getByRole("button", { name: "Enviar para aprobación" });
  const form = sendButton.closest("form")!;

  fireEvent.submit(form);
  await user.click(sendButton);

  expect(screen.getByRole("alert")).toHaveTextContent(
    /^Esta visita ya no puede editarse\.$/,
  );
  expect(update).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

test("a manager can review and open delegated visit planning", async () => {
  stubLists([visit(0)]);
  const user = userEvent.setup();
  render(<App />);
  await user.selectOptions(screen.getByRole("combobox"), "CommercialManager");
  expect(screen.getByRole("button", { name: "Revisar pendientes" })).toBeVisible();
  expect(screen.getByRole("button", { name: "+ Nueva visita" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Clientes" }));
  await screen.findByRole("heading", { name: client.businessName });
  expect(screen.queryByRole("button", { name: "+ Nueva visita" })).toBeNull();
  expect(screen.getByRole("button", { name: "Ver historial" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Programar visita" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Programar visita" }));
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(screen.getByLabelText("Responsable asignado")).toHaveValue("1");
  await user.click(screen.getByRole("button",{name:"Cancelar"}));
  vi.mocked(visitApi.getDetail).mockResolvedValue({...detailFrom(visit(0)),capabilities:{...detailFrom(visit(0)).capabilities,canEditPlanning:false}})
  await user.click(screen.getByRole("button", { name: "Calendario" }));
  await user.click(await screen.findByText(client.businessName));
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(screen.queryByLabelText("Responsable asignado")).toBeNull();
});

test("changing the responsible user reloads that users client portfolio", async () => {
  vi.spyOn(actorApi,"eligibleSellers").mockResolvedValue([
    {id:1,displayName:"Vendedor Prueba"},
    {id:2,displayName:"Gerente Prueba"},
  ]);
  const list=vi.spyOn(clientApi,"list").mockImplementation(async(_search,responsibleId)=>responsibleId===1?[client]:[]);
  const user=userEvent.setup();
  render(<VisitModal role="CommercialManager" onClose={vi.fn()} onSaved={vi.fn()} />);

  await user.selectOptions(await screen.findByLabelText("Responsable asignado"),"1");
  await vi.waitFor(()=>expect(list).toHaveBeenCalledWith("",1));
  await user.click(screen.getByRole("combobox",{name:"Cliente"}));
  expect(await screen.findByText(client.businessName)).toBeVisible();

  await user.selectOptions(screen.getByLabelText("Responsable asignado"),"2");
  await vi.waitFor(()=>expect(list).toHaveBeenCalledWith("",2));
  expect(screen.queryByText(client.businessName)).toBeNull();
});

test("retry after failed send uses the same new draft", async () => {
  stubLists();
  const draft = visit(0);
  const create = vi.spyOn(visitApi, "create").mockResolvedValue(draft);
  vi.spyOn(visitApi, "update").mockResolvedValue(draft);
  const send = vi.spyOn(visitApi, "send").mockRejectedValueOnce(new Error()).mockResolvedValue(visit(1));
  const user = userEvent.setup();
  render(<VisitModal initialDate="2026-12-09" initialClient={client.businessName} onClose={vi.fn()} onSaved={vi.fn()} />);
  await screen.findByDisplayValue(client.businessName);
  await user.selectOptions(screen.getByLabelText("Contacto", { exact: true }), "1");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "09:30" } });
  fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "10:30" } });
  await user.type(screen.getByLabelText("Lugar o modalidad"), "Santiago");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.type(screen.getByLabelText("Objetivo de la visita"), "Revisar");
  const button = screen.getByRole("button", { name: "Enviar para aprobación" });
  await user.click(button);
  await screen.findByRole("alert");
  await user.click(button);
  expect(send.mock.calls).toEqual([[draft.id], [draft.id]]);
  expect(create).toHaveBeenCalledTimes(1);
});

test("switching from manager to seller closes an unfinished review", async () => {
  stubLists([visit(1)]);
  const user = userEvent.setup();
  render(<App />);
  const roles = screen.getByRole("combobox");
  await user.selectOptions(roles, "CommercialManager");
  await user.click(screen.getByRole("button", { name: "Aprobaciones" }));
  await user.click(await screen.findByRole("button", { name: "Rechazar" }));
  await user.type(screen.getByLabelText("Motivo del rechazo"), "Pendiente");
  await user.selectOptions(roles, "Seller");
  expect(screen.getByRole("heading", { name: "Tu jornada comercial" })).toBeVisible();
  expect(screen.queryByLabelText("Motivo del rechazo")).toBeNull();
  expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
});
