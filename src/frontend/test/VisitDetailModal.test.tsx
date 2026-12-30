import userEvent from "@testing-library/user-event";
import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import VisitDetailModal from "../src/VisitDetailModal";
import { directoryApi, opportunityApi, visitApi } from "../src/api";
import type { VisitDetail } from "../src/api";
import * as reportPdf from "../src/visitReportPdf";

const detail: VisitDetail = {
  id: 4,
  status: 4,
  client: { id: 1, businessName: "El Abra" },
  contact: { id: 2, fullName: "Mario", isActive: true },
  seller: { id: 1, displayName: "Vendedor Prueba" },
  creator: { id: 2, displayName: "Gerente Prueba" },
  approver: { id: 2, displayName: "Gerente Prueba" },
  startsAt: "2026-12-10T13:00:00Z",
  endsAt: "2026-12-10T15:00:00Z",
  location: "Faena",
  objective: "Levantar requerimientos",
  plannedActivities: "Revisar antecedentes",
  tasks: [
    {
      id: 8,
      title: "Preparar propuesta",
      assignee: { id: 1, displayName: "Vendedor Prueba" },
      origin: "Manager",
      status: "Pending",
      isRequired: true,
      version: 3,
      comments: [
        {
          id: 1,
          text: "En preparación",
          author: { id: 1, displayName: "Vendedor Prueba" },
          createdAt: "2026-12-09T12:00:00Z",
        },
      ],
    },
  ],
  attendees: [],
  comments: [
    {
      id: 2,
      text: "Cliente confirmó",
      author: { id: 1, displayName: "Vendedor Prueba" },
      createdAt: "2026-12-09T13:00:00Z",
    },
  ],
  history: [
    {
      id: 2,
      action: "visit.approved",
      entityType: "Visit",
      entityId: "4",
      actorName: "Gerente Prueba",
      createdAt: "2026-12-09T14:00:00Z",
    },
  ],
  capabilities: {
    canEditPlanning: false,
    canDecide: false,
    canUpdateTasks: true,
    canAddBoardTask: false,
    canComment: true,
    canClose: false,
  },
};
afterEach(() => vi.restoreAllMocks());

test("loads and renders the complete visit detail with capability hints", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    planActions: [{
      assignmentId: 13,
      planId: 3,
      planName: "Plan de Negocios Zona Sur",
      title: "Identificar cuentas con base instalada ABB",
      deliverable: "Registrar hallazgos y próximos pasos",
      progress: 25,
    }, {
      assignmentId: 14,
      planId: 4,
      planName: "Servicios",
      title: "Revisar contratos",
      deliverable: "Confirmar vigencia",
      progress: 0,
    }],
  });
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent("Cargando");
  expect(await screen.findByRole("heading", { name: "El Abra" })).toBeVisible();
  const actions = screen.getByRole("button", { name: /^Acciones\s*3$/ });
  expect(actions).toHaveAttribute("aria-expanded", "true");
  const actionsPanel = within(actions.closest("section")!);
  expect(actionsPanel.getByRole("heading", { name: "Plan de acción · Plan de Negocios Zona Sur" })).toBeVisible();
  expect(actionsPanel.getByText("Identificar cuentas con base instalada ABB")).toBeVisible();
  expect(actionsPanel.getByText("Registrar hallazgos y próximos pasos")).toBeVisible();
  expect(actionsPanel.getByText("Avance actual · 25 %")).toBeVisible();
  const services = actionsPanel.getByRole("heading", { name: "Plan de acción · Servicios" }).parentElement!;
  expect(within(services).getByText("Revisar contratos")).toBeVisible();
  expect(actionsPanel.getByText("Acciones de aprobación")).toBeVisible();
  expect(actionsPanel.getByText("Obligatoria")).toBeVisible();
  expect(
    screen.getByRole("progressbar", { name: "Avance de acciones internas" }),
  ).toHaveAttribute("aria-valuenow", "0");
  expect(screen.getByText("0 de 1 completadas")).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Información de la visita/ }),
  ).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Levantar requerimientos")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Actividades planificadas" })).not.toBeInTheDocument();
  expect(screen.queryByText(detail.plannedActivities)).not.toBeInTheDocument();
  expect(visitApi.getDetail).toHaveBeenCalledWith(4, expect.any(AbortSignal));
});

test("an approved visit shows its start time and can be cancelled before the start", async () => {
  const startsAt = new Date(Date.now() + 3_600_000).toISOString();
  const endsAt = new Date(Date.now() + 7_200_000).toISOString();
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "Approved",
    startsAt,
    endsAt,
    capabilities: { ...detail.capabilities, canStartVisit: false, canCancelVisit: true },
  });
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  const start = await screen.findByRole("button", { name: "Iniciar visita" });
  expect(start).toBeDisabled();
  expect(start).toHaveAccessibleDescription(/Podrás iniciar la visita desde/);
  expect(screen.getByRole("button", { name: "Anular visita" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Finalizar visita" })).not.toBeInTheDocument();
});

test("offers cancellation, rescheduling and the report for a missed visit", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "ReportPending",
    capabilities: { ...detail.capabilities, canClose: true, canCancelVisit: true, canRescheduleVisit: true },
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "Completar informe" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Salir" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "Reagendar visita" }));
  expect(screen.getByLabelText("Fecha de inicio")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Volver", exact: true }));
  await user.click(screen.getByRole("button", { name: "Anular visita" }));
  expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeDisabled();
});

test("shows the guided closure when the scheduled time passed and the seller can close", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "ReportPending",
    history: [{ ...detail.history[0], actorName: "Sistema", action: "visit.report_pending" }],
    capabilities: {
      ...detail.capabilities,
      canClose: true,
      canEditReport: true,
    },
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  expect(screen.getByText(/El horario programado terminó y la visita pasó a Informe pendiente/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Iniciar visita" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Anular visita" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Cerrar visita" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Informe de visita" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Completar informe" }));
  expect(screen.getByRole("heading", { name: "Cerrar visita" })).toBeVisible();
  const back = () => screen.getByRole("button", { name: "Volver al detalle" });
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  await user.click(back());
  expect(confirm).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Completar informe" })).toBeVisible();
  expect(screen.getByRole("button", { name: /Información de la visita/ })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Completar informe" }));
  const summary = screen.getAllByRole("textbox")[0];
  await user.type(summary, "Requisitos confirmados");
  await user.click(back());
  expect(confirm).toHaveBeenCalledOnce();
  expect(summary).toHaveValue("Requisitos confirmados");
  await user.click(back());
  expect(screen.queryByRole("heading", { name: "Cerrar visita" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Completar informe" })).toBeVisible();
});

test("offers the PDF report only for a closed visit", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "Closed",
    capabilities: {
      ...detail.capabilities,
      canDownloadReport: true,
      canManageAttendees: false,
    },
  });
  vi.spyOn(reportPdf, "buildVisitReportPdf").mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  const download = vi
    .spyOn(reportPdf, "downloadVisitReport")
    .mockImplementation(() => {});
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  await userEvent.click(
    screen.getByRole("button", { name: "Descargar informe PDF" }),
  );
  expect(download).toHaveBeenCalledWith(expect.any(Blob), 4);
});

test("assigned seller manages attendees from the visit detail", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    attendees: [],
    capabilities: { ...detail.capabilities, canManageAttendees: true },
  });
  vi.spyOn(directoryApi, "list").mockResolvedValue([
    {
      id: 12,
      externalId: 70,
      displayName: "Ana Técnica",
      email: "ana@its.cl",
      role: "Técnica",
    },
  ]);
  const add = vi.spyOn(visitApi, "addAttendee").mockResolvedValue({
    id: 12,
    displayName: "Ana Técnica",
    email: "ana@its.cl",
    role: "Técnica",
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  const attendees = screen.getByRole("button", { name: /^Asistentes\s*0$/ });
  expect(attendees).toHaveAttribute("aria-expanded", "false");
  await user.click(attendees);
  await user.selectOptions(screen.getByLabelText("Agregar asistente"), "12");
  await user.click(screen.getByRole("button", { name: "Agregar asistente" }));
  expect(add).toHaveBeenCalledWith(4, 12);
  expect(await screen.findByText("Ana Técnica")).toBeVisible();
});

test("creates another opportunity from a closed visit and inherits selected evidence", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    planActions:[{assignmentId:13,planId:3,planName:"Sur",title:"Revisar planta",progress:70,deliverable:"Informe"}],
    status: "Closed",
    attachments: [
      {
        id: 21,
        originalName: "levantamiento.pdf",
        contentType: "application/pdf",
        sizeBytes: 120,
        uploadedBy: { id: 1, displayName: "Vendedor Prueba" },
        createdAt: "2026-12-10T12:00:00Z",
      },
    ],
    capabilities: { ...detail.capabilities, canCreateOpportunity: true },
  });
  vi.spyOn(opportunityApi, "list").mockResolvedValue([]);
  const create = vi.spyOn(opportunityApi, "createFromVisit").mockResolvedValue({
    id: 9,
    visitId: 4,
    clientId: 1,
    clientName: "El Abra",
    sellerId: 1,
    sellerName: "Vendedor Prueba",
    title: "Nueva línea",
    description: "Preparar propuesta",
    needs: "",
    estimatedAmount: null,
    priority: 2,
    stage: 0,
    createdAt: "2026-12-12T12:00:00Z",
    attachments: [],
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  expect(screen.getByRole("button", { name: "Ver" })).toBeVisible();
  await user.click(
    screen.getAllByRole("button", { name: "Nueva oportunidad" })[0],
  );
  expect(screen.getByText("Informe de visita incluido")).toBeVisible();
  expect(
    screen
      .getByText("Informe de visita incluido")
      .closest(".visit-detail-content"),
  ).toHaveClass("is-opportunity");
  expect(screen.getByLabelText("levantamiento.pdf")).not.toBeChecked();
  const link=screen.getByRole("checkbox",{name:/Sur · Revisar planta/});
  expect(link).not.toBeChecked();
  await user.click(link);
  await user.click(screen.getByLabelText("levantamiento.pdf"));
  await user.type(screen.getByLabelText("Título"), "Nueva línea");
  await user.type(screen.getByLabelText("Descripción"), "Preparar propuesta");
  await user.selectOptions(screen.getByLabelText("Prioridad"), "2");
  await user.click(screen.getByRole("button", { name: "Crear oportunidad" }));
  expect(create).toHaveBeenCalledWith(
    4,
    expect.objectContaining({
      title: "Nueva línea",
      priority: 2,
      attachmentIds: [21],
      assignmentIds: [13],
    }),
    expect.any(String),
  );
  expect(
    (await screen.findAllByText(/Se creó la oportunidad/))[0],
  ).toBeVisible();
});

test("opens a linked opportunity without leaving the visit", async () => {
  const linked = {
    id: 9,
    visitId: 4,
    clientId: 1,
    clientName: "El Abra",
    sellerId: 1,
    sellerName: "Vendedor Prueba",
    title: "Nueva línea",
    description: "Preparar propuesta",
    needs: "Cambio detectado",
    estimatedAmount: null,
    priority: 2,
    stage: 0,
    createdAt: "2026-12-12T12:00:00Z",
    attachments: [],
  };
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "Closed",
    capabilities: { ...detail.capabilities, canCreateOpportunity: true },
  });
  vi.spyOn(opportunityApi, "list").mockResolvedValue([linked]);
  vi.spyOn(opportunityApi, "get").mockResolvedValue(linked);
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  await user.click(await screen.findByRole("button", { name: /Nueva línea/ }));
  expect(
    await screen.findByRole("heading", { name: "Nueva línea" }),
  ).toBeVisible();
  expect(screen.getByText("Visita #4")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Volver a la visita" }));
  expect(screen.getByText("Oportunidades vinculadas")).toBeVisible();
});

test("organizes secondary content in accessible accordions", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue(detail);
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  expect(screen.queryByText(/Cliente confirmó/)).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: /Comentarios generales/ }),
  );
  expect(screen.getByText(/Cliente confirmó/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: /Historial/ }));
  expect(screen.getByText(/visit.approved/)).toBeVisible();
});

test("supports close button, escape and safe loading errors", async () => {
  vi.spyOn(visitApi, "getDetail").mockRejectedValue(new Error("falló"));
  const onClose = vi.fn();
  render(<VisitDetailModal visitId={4} onClose={onClose} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "servicio no está disponible",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Cerrar detalle de visita" }),
  );
  expect(onClose).toHaveBeenCalledOnce();
});

test("updates task state with its version and adds a general comment", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue(detail);
  const update = vi.spyOn(visitApi, "updateTaskStatus").mockResolvedValue({
    id: 8,
    status: "InProgress",
    version: 4,
    visitStatus: "InPreparation",
  });
  const comment = vi.spyOn(visitApi, "addVisitComment").mockResolvedValue({
    id: 9,
    text: "Nuevo avance",
    authorUserId: 1,
    createdAt: "2026-12-10T10:00:00Z",
    visitStatus: "InPreparation",
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  await user.click(
    screen.getByRole("button", {
      name: "Marcar Preparar propuesta como En progreso",
    }),
  );
  expect(update).toHaveBeenCalledWith(4, 8, "InProgress", 3);
  await user.click(
    screen.getByRole("button", { name: /Comentarios generales/ }),
  );
  await user.type(
    screen.getByLabelText("Nuevo comentario general"),
    "Nuevo avance",
  );
  await user.click(screen.getByRole("button", { name: "Agregar comentario" }));
  expect(comment).toHaveBeenCalledWith(4, "Nuevo avance", expect.any(String));
  expect(await screen.findByText(/Nuevo avance/)).toBeVisible();
});

test("board capability adds an obligatory task", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    tasks: [],
    capabilities: { ...detail.capabilities, canAddBoardTask: true },
  });
  const add = vi.spyOn(visitApi, "addBoardTask").mockResolvedValue({
    id: 12,
    text: "Confirmar costos",
    authorUserId: 3,
    createdAt: "2026-12-10T10:00:00Z",
    visitStatus: "Approved",
    version: 0,
    origin: "Board",
    isRequired: true,
    assigneeId: 1,
  });
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  await user.type(
    screen.getByLabelText("Nueva acción obligatoria"),
    "Confirmar costos",
  );
  await user.click(screen.getByRole("button", { name: "Agregar acción" }));
  expect(add).toHaveBeenCalledWith(
    4,
    "Confirmar costos",
    null,
    expect.any(String),
  );
  expect(await screen.findByText("Confirmar costos")).toBeVisible();
  expect(screen.getByText("Obligatoria")).toBeVisible();
});

test("seller attaches field evidence with a description", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    attendees: [],
    attachments: [],
    capabilities: { ...detail.capabilities, canUploadAttachment: true },
  });
  const uploaded = {
    id: 21,
    originalName: "placa-equipo.png",
    contentType: "image/png",
    sizeBytes: 2048,
    description: "Placa del equipo",
    uploadedBy: { id: 1, displayName: "Vendedor Prueba" },
    createdAt: "2026-12-10T15:00:00Z",
  };
  const upload = vi
    .spyOn(visitApi, "uploadAttachment")
    .mockResolvedValue(uploaded);
  const user = userEvent.setup();
  render(<VisitDetailModal visitId={4} onClose={vi.fn()} />);
  await screen.findByRole("heading", { name: "El Abra" });
  const file = new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
    "placa-equipo.png",
    { type: "image/png" },
  );
  await user.upload(screen.getByLabelText("Archivo"), file);
  await user.type(
    screen.getByLabelText("Descripción opcional"),
    "Placa del equipo",
  );
  await user.click(screen.getByRole("button", { name: "Adjuntar archivo" }));
  expect(upload).toHaveBeenCalledWith(4, file, "Placa del equipo");
  expect(await screen.findByText("placa-equipo.png")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Se adjuntó");
  expect(screen.getByLabelText("Archivo")).toHaveValue("");
});

test.each([true,false])("el acceso desde Inicio respeta el permiso de cierre %s",async canClose=>{
 vi.spyOn(visitApi,"getDetail").mockResolvedValue({...detail,status:6,capabilities:{...detail.capabilities,canClose}})
 render(<VisitDetailModal visitId={4} startClosure onClose={vi.fn()}/>)
 await screen.findByRole("heading",{name:"El Abra"})
 if(canClose)expect(screen.getByRole("heading",{name:"Cerrar visita"})).toBeVisible()
 else {
   expect(screen.queryByRole("heading",{name:"Cerrar visita"})).toBeNull()
   expect(screen.getByText(/Falta que el vendedor/)).toBeVisible()
 }
})

test("el detalle reúne datos comunes y enfoca la acción seleccionada", async () => {
  const first = { ...detail.tasks[0], comments: [], dueAt: detail.startsAt };
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "ReportPending",
    tasks: [first, { ...first, id: 9, title: "Confirmar entrega" }],
    capabilities: { ...detail.capabilities, canClose: true, canUpdateTasks: false },
  });
  render(<VisitDetailModal visitId={4} taskId={9} onClose={vi.fn()} />);
  expect(await screen.findByRole("article", { name: "Confirmar entrega" })).toHaveFocus();
  const panel = screen.getByRole("button", { name: /^Acciones\s*2$/ }).closest("section")!;
  expect(within(panel).getAllByText(/Vence /)).toHaveLength(1);
  expect(within(panel).getAllByText("Pendiente")).toHaveLength(1);
  expect(within(panel).getByText(/resultado de 2 acciones/)).toBeVisible();
});

test("una visita cerrada sin oportunidades permite salir y reabrir el detalle", async () => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    ...detail,
    status: "Closed",
    capabilities: { ...detail.capabilities, canCreateOpportunity: true },
  });
  vi.spyOn(opportunityApi, "list").mockResolvedValue([]);
  const onClose = vi.fn();
  const user = userEvent.setup();
  const first = render(<VisitDetailModal visitId={4} onClose={onClose} />);
  await screen.findByText("Sin oportunidades vinculadas.");
  await user.click(screen.getByRole("button", { name: "Salir", exact: true }));
  expect(onClose).toHaveBeenCalledOnce();
  first.unmount();

  render(<VisitDetailModal visitId={4} onClose={onClose} />);
  expect(await screen.findByText("Sin oportunidades vinculadas.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Nueva oportunidad" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Finalizar sin oportunidad" })).toBeNull();
});
