import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import VisitDetailModal from "../src/VisitDetailModal";
import OpportunityDetail from "../src/OpportunityDetail";
import {
  directoryApi,
  opportunityApi,
  visitApi,
  type VisitDetail,
  type Opportunity,
} from "../src/api";

const record = {
  id: 11,
  visitId: 27,
  title: "Renovar bomba",
  description: "Renovar bomba",
  needs: "Renovar bomba",
  sellerName: "Pedro",
  clientName: "Empresa Sur",
  stage: "ReadyToQuote",
  priority: 1,
  nextAction: "Llamar al cliente",
  followUpAt: "2099-07-20T15:00:00Z",
  createdAt: "2026-11-13T13:00:00Z",
  attachments: [],
  version: 3,
} as Opportunity;

beforeEach(() => {
  vi.spyOn(visitApi, "getDetail").mockResolvedValue({
    id: 27,
    status: 7,
    client: { businessName: "Empresa Sur" },
    seller: { displayName: "Pedro" },
    startsAt: "2026-11-13T13:00:00Z",
    endsAt: "2026-11-13T14:00:00Z",
    report: {
      needs: record.needs,
      nextSteps: record.nextAction,
      summary: "Visita realizada",
    },
    tasks: [],
    history: [],
    comments: [],
    attachments: [],
    attendees: [],
    capabilities: { canCreateOpportunity: true },
  } as VisitDetail);
  vi.spyOn(directoryApi, "list").mockResolvedValue([]);
  vi.spyOn(opportunityApi, "list").mockResolvedValue([]);
  vi.spyOn(opportunityApi, "get").mockResolvedValue(record);
});
afterEach(() => vi.restoreAllMocks());

test("permite terminar sin crear una oportunidad", async () => {
  const exit = vi.fn();
  const create = vi.spyOn(opportunityApi, "createFromVisit");
  render(<VisitDetailModal visitId={27} onClose={exit} />);
  await userEvent.click(await screen.findByRole("button", { name: "Salir" }));
  expect(exit).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});
test("reutiliza el informe y mantiene la clave si se interrumpe la creación", async () => {
  const user = userEvent.setup();
  const create = vi
    .spyOn(opportunityApi, "createFromVisit")
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(record);
  render(<VisitDetailModal visitId={27} onClose={vi.fn()} />);
  await user.click(await screen.findByText("Nueva oportunidad"));
  expect(screen.getByLabelText("Título")).toHaveValue(record.title);
  expect(screen.getByLabelText("Descripción")).toHaveValue(record.description);
  expect(screen.getByLabelText("Próxima acción")).toHaveValue(
    record.nextAction,
  );
  await user.click(screen.getByText("Crear oportunidad"));
  await screen.findByRole("alert");
  await user.click(screen.getByText("Crear oportunidad"));
  expect(create.mock.calls[0][2]).toBe(create.mock.calls[1][2]);
  await user.click(
    await screen.findByRole("button", { name: /Renovar bomba/ }),
  );
  await user.click(await screen.findByText("Preparar solicitud"));
  await user.click(screen.getByRole("button", {name:"Continuar"}));
  expect(screen.getByRole("button", {name:"Continuar"})).toBeDisabled();
  await user.type(screen.getByLabelText("Nombre y apellido"), "Ana Perez");
  await user.type(screen.getByLabelText("Cargo"), "Compras");
  await user.type(screen.getByLabelText("Correo del cliente"), "ana@cliente.cl");
  await user.click(screen.getByRole("button", {name:"Continuar"}));
  expect(screen.getByLabelText("Requerimiento o comentarios")).toHaveValue(
    "Renovar bomba",
  );
});
test("un error de carga no se interpreta como una visita sin oportunidades", async () => {
  vi.mocked(opportunityApi.list)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue([record]);
  render(<VisitDetailModal visitId={27} onClose={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Reintentar" }),
  );
  expect(await screen.findByRole("button",{name:/Renovar bomba/})).toBeVisible();
});
test("consulta una solicitud existente aunque falte el estado y permite actualizarla", async () => {
  vi.mocked(opportunityApi.get)
    .mockResolvedValueOnce({ ...record, quoteRequestId: 43 })
    .mockResolvedValue({
      ...record,
      quoteRequestId: 43,
      quoteNumber: "C-43",
      quoteStatus: "issued",
    });
  render(<OpportunityDetail opportunityId={11} onBack={vi.fn()} />);
  await userEvent.click(await screen.findByText("Actualizar estado"));
  expect(await screen.findByText("C-43")).toBeVisible();
  expect(screen.queryByText("Preparar solicitud")).toBeNull();
});
test("Directorio consulta sin acciones de edición", async () => {
  render(<OpportunityDetail opportunityId={11} readOnly onBack={vi.fn()} />);
  await screen.findByText("Empresa Sur");
  expect(screen.queryByText("Preparar solicitud")).toBeNull();
  expect(screen.queryByText("Actualizar seguimiento")).toBeNull();
});
