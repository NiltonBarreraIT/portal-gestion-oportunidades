import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import OpportunitiesPage from "../src/OpportunitiesPage";
import ClientsPage from "../src/ClientsPage";
import { clientApi, opportunityApi } from "../src/api";

afterEach(() => {vi.useRealTimers();vi.restoreAllMocks()});

test("lists opportunities from the current commercial scope", async () => {
  vi.spyOn(opportunityApi, "list").mockResolvedValue([
    {
      id: 7,
      visitId: 4,
      clientId: 1,
      clientName: "AMSA Centinela",
      contactId: 2,
      contactName: "Pedro Leiva",
      sellerId: 1,
      sellerName: "Vendedor",
      title: "Modernización de bombeo",
      description: "Preparar solución técnica",
      needs: "Cambio de impulsión",
      estimatedAmount: 12500000,
      priority: 2,
      estimatedCloseDate: "2027-02-15",
      stage: 0,
      createdAt: "2026-12-12T12:00:00Z",
      attachments: [],
    },
  ]);
  render(<OpportunitiesPage />);
  await userEvent.click(screen.getByRole("button", {name: "Tarjetas"}));
  expect(
    await screen.findByRole("heading", { name: "Modernización de bombeo" }),
  ).toBeVisible();
  expect(screen.getByText("AMSA Centinela")).toBeVisible();
  expect(screen.getByText("Contacto cliente: Pedro Leiva")).toBeVisible();
  expect(screen.getByText(/Prioridad Alta/)).toBeVisible();
});

test("explains how to register the first opportunity", async () => {
  vi.spyOn(opportunityApi, "list").mockResolvedValue([]);
  render(<OpportunitiesPage />);
  expect(
    await screen.findByRole("heading", { name: "Aún no hay oportunidades" }),
  ).toBeVisible();
  expect(screen.getByText(/visita cerrada/)).toBeVisible();
});

test("opens the selected opportunity", async () => {
  const item = {
    id: 7,
    visitId: 4,
    clientId: 1,
    clientName: "AMSA Centinela",
    contactId: 2,
    contactName: "Pedro Leiva",
    sellerId: 1,
    sellerName: "Vendedor",
    title: "Modernización de bombeo",
    description: "Preparar solución técnica",
    needs: "Cambio de impulsión",
    estimatedAmount: 12500000,
    priority: 2,
    estimatedCloseDate: "2027-02-15",
    stage: 0,
    createdAt: "2026-12-12T12:00:00Z",
    attachments: [],
  };
  vi.spyOn(opportunityApi, "list").mockResolvedValue([
    item,
    {...item, id: 8, title: "Bomba auxiliar", quoteNumber: "ITS-SOL-004016", quoteStatus: "issued"},
  ]);
  const open = vi.fn();
  const report = vi.fn();
  render(<OpportunitiesPage onOpen={open} onReport={report} />);
  expect(screen.getByRole("button", {name: "Vista compacta", pressed: true})).toBeVisible();
  await userEvent.click(screen.getByRole("button", {name: "Tarjetas"}));
  await userEvent.click(await screen.findByRole("button", { name: "Ver informe" }));
  expect(report).toHaveBeenCalledWith(4);
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByText("Visita #4")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Necesidad" })).toBeVisible();
  expect(screen.getByText("Cambio de impulsión")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Próxima acción" })).toBeVisible();
  await userEvent.click(
    await screen.findByRole("button", { name: "Modernización de bombeo" }),
  );
  expect(open).toHaveBeenCalledWith(7);
  await userEvent.click(screen.getByRole("button", {name: "Vista compacta"}));
  expect(screen.getByText("Cambio de impulsión")).not.toBeVisible();
  await userEvent.click(screen.getByText("Modernización de bombeo"));
  expect(screen.getByText("Cambio de impulsión")).toBeVisible();
  await userEvent.click(screen.getByRole("button", {name: "Ver informe"}));
  expect(report).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("button", {name: "Tarjetas"}));
  await userEvent.click(screen.getByRole("button", { name: /AMSA Centinela Bomba auxiliar ITS-SOL-004016 Emitida/ }));
  expect(open).toHaveBeenCalledWith(8);
});

test("ordena cada etapa por seguimiento y deja al final las oportunidades sin fecha", async () => {
  const now = Date.now();
  const item = {
    visitId: 4, clientId: 1, clientName: "Cliente", sellerId: 1, sellerName: "Vendedor",
    description: "", needs: "", priority: 1, stage: 0, nextAction: "Llamar", version: 0,
    createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
    attachments: [], stageHistory: [], quoteStatusHistory: [],
  };
  vi.spyOn(opportunityApi, "list").mockResolvedValue([
    {...item, id: 1, title: "Sin fecha", followUpAt: ""},
    {...item, id: 2, title: "Después", followUpAt: new Date(now + 86400000).toISOString()},
    {...item, id: 3, title: "Vencida", followUpAt: new Date(now - 86400000).toISOString()},
    {...item, id: 4, title: "Pronto", followUpAt: new Date(now + 3600000).toISOString()},
    {...item, id: 5, title: "Otra etapa", stage: 1, followUpAt: new Date(now - 172800000).toISOString()},
  ]);
  render(<OpportunitiesPage />);
  await userEvent.click(screen.getByRole("button", {name: "Tarjetas"}));
  await screen.findByText("Sin fecha");
  expect(screen.getAllByRole("heading", {level: 3}).map(node => node.textContent)
    .filter(name => ["Sin fecha", "Después", "Vencida", "Pronto", "Otra etapa"].includes(name ?? "")))
    .toEqual(["Vencida", "Pronto", "Después", "Sin fecha", "Otra etapa"]);
  expect(screen.getByText("Sin fecha de seguimiento")).toBeVisible();
  expect(screen.getByText("2", {selector: ".has-overdue strong"})).toBeVisible();
  const filter = screen.getByRole("button", {name: /vencidas/i});
  await userEvent.click(filter);
  expect(filter).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Pronto")).toBeNull();
  expect(screen.getByText("Vencida")).toBeVisible();
  expect(screen.getByText("Otra etapa")).toBeVisible();
  await userEvent.click(filter);
  expect(screen.getByText("Pronto")).toBeVisible();
  const card = screen.getByRole("heading", {name: "Pronto"}).closest("article")!;
  await userEvent.click(card.querySelector<HTMLButtonElement>(".pipeline-card > .pipeline-report")!);
  const stage = screen.getByRole("combobox", {name: "Etapa"});
  await userEvent.selectOptions(stage, "4");
  expect(screen.getByRole("textbox", {name: "Próxima acción"})).toHaveValue("Preparar solicitud de cotización");
  await userEvent.selectOptions(stage, "6");
  expect(screen.getByRole("textbox", {name: "Motivo"})).toBeRequired();
  expect(screen.queryByRole("textbox", {name: "Próxima acción"})).toBeNull();
});

test("marks a follow-up overdue without reloading the module", async()=>{
  const now=Date.now();
  vi.spyOn(opportunityApi,"list").mockResolvedValue([{id:8,visitId:4,clientId:1,clientName:"Cliente",contactName:"Contacto",sellerId:1,sellerName:"Vendedor",title:"Prueba alerta",description:"",needs:"",priority:1,stage:1,nextAction:"Llamar",followUpAt:new Date(now+20_000).toISOString(),version:0,createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),attachments:[],stageHistory:[]}]);
  vi.useFakeTimers();vi.setSystemTime(now);
  render(<OpportunitiesPage/>);
  await act(async()=>{await Promise.resolve()});
  expect(screen.getByText(/Seguimiento ·/)).toBeVisible();
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000)});
  expect(screen.getByText(/Vencida ·/)).toBeVisible();
  expect(screen.getByText("1",{selector:".has-overdue strong"})).toBeVisible();
});

test("la ficha del cliente muestra etapa, próxima acción y seguimiento en hora de Santiago", async () => {
  vi.spyOn(clientApi, "list").mockResolvedValue([{
    id: 1, businessName: "Minera El Abra", taxId: "EXT-2", isActive: true, contacts: [],
  }]);
  const opportunity = {
    id: 7, visitId: 4, clientId: 1, clientName: "Minera El Abra",
    sellerId: 1, sellerName: "Vendedor", title: "Modernización de bombeo",
    description: "Revisión técnica", needs: "", priority: 1, stage: "Evaluation",
    nextAction: "Confirmar alcance con operaciones", followUpAt: "2027-01-15T13:00:00Z",
    version: 1, createdAt: "2026-12-12T12:00:00Z", updatedAt: "2026-12-12T12:00:00Z",
    attachments: [], stageHistory: [], quoteStatusHistory: [],
  };
  vi.spyOn(opportunityApi, "list").mockResolvedValue([
    opportunity,
    { ...opportunity, id: 8, title: "Oferta emitida", stage: "ReadyToQuote",
      quoteStatus: "issued", nextAction: "Preparar solicitud de cotización", followUpAt: "2000-01-01T13:00:00Z" },
    { ...opportunity, id: 9, title: "Contacto pendiente", followUpAt: "2000-01-02T13:00:00Z" },
  ]);
  const save = vi.spyOn(opportunityApi, "updateTracking").mockResolvedValue({
    ...opportunity, id: 8, title: "Oferta emitida", stage: "ReadyToQuote", quoteStatus: "issued",
    nextAction: "Confirmar recepción", followUpAt: "2099-01-15T13:00:00Z", version: 2,
  });
  const onOpen = vi.fn();
  render(<ClientsPage onOpenOpportunity={onOpen} />);
  expect((await screen.findAllByText("Confirmar alcance con operaciones"))[0]).toBeVisible();
  expect(screen.getAllByText("Evaluación")).toHaveLength(2);
  expect(screen.getByText("Cotización emitida")).toBeVisible();
  expect(screen.getByText("Seguimiento por actualizar")).toBeVisible();
  expect(screen.getByText("Última fecha programada").nextElementSibling?.querySelector("time"))
    .toHaveAttribute("datetime", "2000-01-01T13:00:00Z");
  expect(screen.getAllByText("Seguimiento", { exact: true })).toHaveLength(2);
  expect(screen.queryByText("Preparar solicitud de cotización")).toBeNull();
  expect(screen.getByText(/^Vencido/)).toHaveAttribute("datetime", "2000-01-02T13:00:00Z");
  expect(screen.getByText(/15 ene 2027.*10:00/)).toHaveAttribute("datetime", "2027-01-15T13:00:00Z");
  await userEvent.click(screen.getByRole("button", { name: /Modernización de bombeo/ }));
  expect(onOpen).toHaveBeenCalledWith(7);
  const trigger = screen.getByRole("button", { name: "Seguimiento por actualizar" });
  await userEvent.click(trigger);
  expect(screen.getByRole("dialog", { name: "Actualizar seguimiento" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "Actualizar seguimiento" })).toBeNull();
  expect(trigger).toHaveFocus();
  await userEvent.click(trigger);
  fireEvent.change(screen.getByLabelText("Próxima acción"), { target: { value: "Confirmar recepción" } });
  fireEvent.change(screen.getByLabelText("Fecha de seguimiento"), { target: { value: "2099-01-15" } });
  await userEvent.type(screen.getByLabelText("Hora (24 h)"), "1000");
  await userEvent.click(screen.getByRole("button", { name: "Guardar seguimiento" }));
  expect(await screen.findByText("Confirmar recepción")).toBeVisible();
  expect(screen.getByText("Seguimiento guardado.")).toBeVisible();
  expect(save).toHaveBeenCalledWith(8, {
    stage: 4, nextAction: "Confirmar recepción", followUpAt: "2099-01-15T13:00:00.000Z", version: 1,
  });

});
