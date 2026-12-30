import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import VisitClosurePanel from "../src/VisitClosurePanel";
import { visitApi, type VisitDetail } from "../src/api";

const detail: VisitDetail = {
  id: 7,
  status: "ReportPending",
  client: { id: 1, businessName: "Cliente" },
  contact: null,
  seller: { id: 2, displayName: "Vendedor" },
  creator: null,
  approver: null,
  startsAt: "2026-12-11T10:00:00Z",
  endsAt: "2026-12-11T11:00:00Z",
  location: "Faena",
  objective: "Revisar",
  plannedActivities: "Inspeccionar",
  report: {
    id: 3,
    summary: "Resumen existente",
    activitiesPerformed: "Actividad existente",
    needs: "",
    agreements: "",
    nextSteps: "",
    observations: "",
    updatedAt: "2026-12-11T12:00:00Z",
  },
  tasks: [
    {
      id: 8,
      title: "Revisar equipo",
      origin: "Seller",
      status: "Pending",
      isRequired: true,
      version: 4,
      comments: [],
    },
  ],
  comments: [],
  attendees: [],
  attachments: [],
  history: [],
  capabilities: {
    canEditPlanning: false,
    canDecide: false,
    canUpdateTasks: false,
    canAddBoardTask: false,
    canComment: false,
    canEditReport: true,
    canUploadAttachment: true,
    canClose: true,
    canDownloadReport: false,
    canManageAttendees: false,
  },
};
afterEach(() => vi.restoreAllMocks());

test("exige resultado para la acción aunque no existan tareas de visita", async()=>{
  const user=userEvent.setup()
  render(<VisitClosurePanel detail={{...detail,tasks:[],planActions:[{
    assignmentId:8,planId:2,planName:"Sur",title:"Mapear planta",progress:20,deliverable:"Listado"
  }]}} onClosed={vi.fn()} onCancel={vi.fn()}/>)
  await user.click(screen.getByRole("button",{name:"Continuar"}))
  expect(screen.getByRole("button",{name:"Continuar"})).toBeDisabled()
  await user.selectOptions(screen.getByLabelText("Resultado de Mapear planta"),"completed")
  await user.type(screen.getByLabelText("Comentario de Mapear planta"),"Equipos identificados")
  await user.click(screen.getByRole("button",{name:"Continuar"}))
  expect(screen.getByText(/Equipos identificados/)).toBeTruthy()
})

test("precarga el informe y guía la resolución obligatoria", async () => {
  render(
    <VisitClosurePanel detail={detail} onClosed={vi.fn()} onCancel={vi.fn()} />,
  );
  const user = userEvent.setup();
  expect(screen.getByLabelText("Resumen de cierre")).toHaveValue(
    "Resumen existente",
  );
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.selectOptions(
    screen.getByLabelText("Resolución de Revisar equipo"),
    "Rescheduled",
  );
  expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await user.type(
    screen.getByLabelText("Justificación de Revisar equipo"),
    "Se coordina otra fecha",
  );
  expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await user.type(
    screen.getByLabelText("Nueva fecha de Revisar equipo"),
    "2099-12-20",
  );
  await user.type(screen.getByLabelText("Hora (24 h)"), "1000");
  await user.click(screen.getByLabelText("Evidencia no aplica para Revisar equipo"));
  expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
});

test("evita doble envío y conserva los datos cuando falla", async () => {
  let reject!: (reason?: unknown) => void;
  vi.spyOn(visitApi, "close").mockImplementation(
    () =>
      new Promise((_, r) => {
        reject = r;
      }),
  );
  render(
    <VisitClosurePanel detail={detail} onClosed={vi.fn()} onCancel={vi.fn()} />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await user.selectOptions(
    screen.getByLabelText("Resolución de Revisar equipo"),
    "Completed",
  );
  await user.type(screen.getByLabelText("Resultado de Revisar equipo"), "Equipo revisado");
  expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await user.click(screen.getByLabelText("Evidencia no aplica para Revisar equipo"));
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.click(screen.getByRole("checkbox"));
  const submit = screen.getByRole("button", {
    name: "Cerrar visita definitivamente",
  });
  await user.click(submit);
  expect(submit).toBeDisabled();
  expect(visitApi.close).toHaveBeenCalledOnce();
  reject(new Error("falló"));
  expect(await screen.findByRole("alert")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Atrás" }));
  await user.click(screen.getByRole("button", { name: "Atrás" }));
  expect(screen.getByLabelText("Resumen de cierre")).toHaveValue(
    "Resumen existente",
  );
});

test("sin tareas explica cómo continuar y exige confirmar de nuevo después de volver", async () => {
  const user = userEvent.setup();
  render(
    <VisitClosurePanel
      detail={{ ...detail, tasks: [] }}
      onClosed={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  const next = () =>
    user.click(screen.getByRole("button", { name: "Continuar" }));
  await next();
  expect(screen.getByText(/Esta visita no tiene acciones pendientes/)).toBeVisible();
  await next();
  expect(screen.getByText("Resumen existente")).toBeVisible();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Atrás" }));
  await next();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(
    screen.getByRole("button", { name: "Cerrar visita definitivamente" }),
  ).toBeDisabled();
});

test("reprograma en hora de Santiago y al fallar la recarga no vuelve a cerrar", async () => {
  const user = userEvent.setup();
  const close = vi
    .spyOn(visitApi, "close")
    .mockResolvedValue({
      visitId: 7,
      status: "Closed",
      closedAt: "2026-12-10T15:00:00Z",
    });
  vi.spyOn(visitApi, "getDetail")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({ ...detail, status: "Closed" });
  const onClosed = vi.fn();
  render(
    <VisitClosurePanel
      detail={detail}
      onClosed={onClosed}
      onCancel={vi.fn()}
    />,
  );
  const next = () =>
    user.click(screen.getByRole("button", { name: "Continuar" }));
  await next();
  await user.selectOptions(
    screen.getByLabelText("Resolución de Revisar equipo"),
    "Rescheduled",
  );
  await user.type(
    screen.getByLabelText("Justificación de Revisar equipo"),
    "Nueva cita",
  );
  const date = screen.getByLabelText("Nueva fecha de Revisar equipo");
  await user.type(date, "2020-07-21");
  await user.type(screen.getByLabelText("Hora (24 h)"), "1000");
  await user.click(screen.getByLabelText("Evidencia no aplica para Revisar equipo"));
  expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await user.clear(date);
  await user.type(date, "2099-07-21");
  await next();
  expect(screen.getByText(/Nueva cita/)).toBeVisible();
  await user.click(screen.getByRole("checkbox"));
  await user.click(
    screen.getByRole("button", { name: "Cerrar visita definitivamente" }),
  );
  expect((await screen.findByRole("alert")).textContent).toMatch(/se cerró/);
  expect(close.mock.calls[0][1].resolutions[0].followUpDueAt).toBe(
    "2099-07-21T14:00:00.000Z",
  );
  await user.click(
    screen.getByRole("button", { name: "Volver a cargar el detalle" }),
  );
  expect(close).toHaveBeenCalledTimes(1);
  expect(onClosed).toHaveBeenCalledOnce();
});

test("subir evidencia la vincula a la tarea y la muestra antes de cerrar", async () => {
  const upload = vi.spyOn(visitApi, "uploadAttachment").mockResolvedValue({
    id: 31, originalName: "Minuta.pdf", contentType: "application/pdf",
    sizeBytes: 100, createdAt: "2026-12-11T12:00:00Z",
    uploadedBy: detail.seller,
  });
  const user = userEvent.setup();
  render(<VisitClosurePanel detail={detail} onClosed={vi.fn()} onCancel={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  await user.selectOptions(screen.getByLabelText("Resolución de Revisar equipo"), "Completed");
  await user.type(screen.getByLabelText("Resultado de Revisar equipo"), "Revisión validada");
  const file = new File(["%PDF-"], "Minuta.pdf", { type: "application/pdf" });
  await user.upload(screen.getByLabelText("Subir evidencia para Revisar equipo"), file);
  expect(upload).toHaveBeenCalledWith(detail.id, file, "");
  expect(screen.getByLabelText("Evidencia de Revisar equipo")).toHaveValue("31");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
  expect(screen.getByText("Evidencia: Minuta.pdf")).toBeVisible();
});
