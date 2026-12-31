import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import OpportunityDetail from "../src/OpportunityDetail";
import { ApiError, opportunityApi } from "../src/api";

afterEach(() => vi.restoreAllMocks());

test("confirma las acciones de origen desde la ficha sin modificar la etapa",async()=>{
  const action={assignmentId:14,title:"Instrumentación",planName:"Sur",initiative:"Mapeo",linked:false};
  vi.spyOn(opportunityApi,"get").mockResolvedValue({
    id:7,visitId:4,clientId:1,clientName:"Empresa",sellerId:1,sellerName:"Ana",title:"Bombeo",
    description:"Revisión",needs:"",priority:1,stage:0,version:3,attachments:[],stageHistory:[],
    createdAt:"2026-12-12T12:00:00Z",updatedAt:"2026-12-12T12:00:00Z",nextAction:"Visitar",
    followUpAt:"2027-01-03T15:00:00Z",planActions:[action]
  });
  const save=vi.spyOn(opportunityApi,"linkActions").mockResolvedValue({
    version:4,updatedAt:"2026-12-15T12:00:00Z",planActions:[{...action,linked:true}]
  });
  const user=userEvent.setup();
  const updated=vi.fn();
  render(<OpportunityDetail opportunityId={7} onBack={vi.fn()} onUpdated={updated}/>);
  await user.click(await screen.findByText("Editar vínculos"));
  await user.click(screen.getByRole("checkbox",{name:/Instrumentación/}));
  await user.click(screen.getByText("Guardar vínculos"));
  expect(save).toHaveBeenCalledWith(7,3,[14]);
  expect(updated).toHaveBeenCalledWith(expect.objectContaining({stage:0,version:4}));
})

test("shows the commercial record, source visit and only its linked evidence", async () => {
  vi.spyOn(opportunityApi, "get").mockResolvedValue({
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
    attachments: [
      {
        id: 9,
        originalName: "placa-equipo.png",
        contentType: "image/png",
        sizeBytes: 120,
        description: "Placa del equipo",
      },
    ],
  });
  render(<OpportunityDetail opportunityId={7} onBack={vi.fn()} />);
  expect(
    await screen.findByRole("heading", { name: "Modernización de bombeo" }),
  ).toBeVisible();
  expect(screen.getByText("Visita #4")).toBeVisible();
  expect(screen.getByText("AMSA Centinela")).toBeVisible();
  expect(screen.getByText("Contacto cliente: Pedro Leiva")).toBeVisible();
  expect(screen.getByText("placa-equipo.png")).not.toBeVisible();
  await userEvent.click(screen.getByText("Evidencias vinculadas"));
  expect(screen.getByText("placa-equipo.png")).toBeVisible();
  expect(screen.getByRole("button", { name: "Ver" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Descargar informe de visita" }),
  ).toBeVisible();
});

test("clears only the inherited next action and reports the saved update", async () => {
  const opportunity = {
    id: 7, visitId: 4, clientId: 1, clientName: "AMSA Centinela", contactId: 2,
    contactName: "Pedro Leiva", sellerId: 1, sellerName: "Vendedor", title: "Modernización",
    description: "Preparar solución", needs: "", estimatedAmount: null, priority: 1,
    estimatedCloseDate: null, stage: 5, nextAction: "Definir próximo paso comercial",
    followUpAt: "2027-01-15T15:00:00Z", outcomeReason: "Cliente pidió esperar", version: 1,
    createdAt: "2026-12-12T12:00:00Z", updatedAt: "2026-12-12T12:00:00Z",
    attachments: [], stageHistory: [{id:1,fromStage:1,toStage:5,nextAction:"Definir próximo paso comercial",followUpAt:"2027-01-15T15:00:00Z",reason:"Cliente pidió esperar",changedByName:"Vendedor",createdAt:"2026-12-13T12:00:00Z"}],
  };
  vi.spyOn(opportunityApi,"get").mockResolvedValue(opportunity);
  const update=vi.spyOn(opportunityApi,"updateTracking").mockResolvedValue({...opportunity,stage:1,nextAction:"Reunión técnica",outcomeReason:null});
  const onUpdated=vi.fn();
  const user=userEvent.setup();
  render(<OpportunityDetail opportunityId={7} onBack={vi.fn()} onUpdated={onUpdated}/>);
  await user.click(await screen.findByText("Historial comercial"));
  expect(screen.getByText("Motivo: Cliente pidió esperar")).toBeVisible();
  await user.click(await screen.findByRole("button",{name:"Actualizar seguimiento"}));
  await user.selectOptions(screen.getByLabelText("Etapa"),"1");
  const nextAction=screen.getByLabelText("Próxima acción");
  expect(nextAction).toHaveValue("");
  await user.type(nextAction,"Reunión técnica");
  await user.click(screen.getByRole("button",{name:"Guardar seguimiento"}));
  expect(update).toHaveBeenCalledWith(7,expect.objectContaining({stage:1,reason:null}));
  expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({stage:1,nextAction:"Reunión técnica"}));
});

test("replaces the previous next action when moving directly to quote", async () => {
  const opportunity = {
    id: 7, visitId: 4, clientId: 1, clientName: "AMSA Centinela", contactId: 2,
    contactName: "Pedro Leiva", sellerId: 1, sellerName: "Vendedor", title: "Modernización",
    description: "Preparar solución", needs: "", estimatedAmount: null, priority: 1,
    estimatedCloseDate: null, stage: 3, nextAction: "Validar solución anterior",
    followUpAt: "2027-01-15T15:00:00Z", outcomeReason: null, version: 2,
    createdAt: "2026-12-12T12:00:00Z", updatedAt: "2026-12-12T12:00:00Z",
    attachments: [], stageHistory: [],
  };
  vi.spyOn(opportunityApi,"get").mockResolvedValue(opportunity);
  const user=userEvent.setup();
  render(<OpportunityDetail opportunityId={7} onBack={vi.fn()}/>);
  await user.click(await screen.findByRole("button",{name:"Actualizar seguimiento"}));
  expect(screen.getByLabelText("Próxima acción")).toHaveValue("Validar solución anterior");
  await user.selectOptions(screen.getByLabelText("Etapa"),"4");
  expect(screen.getByLabelText("Próxima acción")).toHaveValue("Preparar solicitud de cotización");
  expect(screen.getByText("Puedes pasar directamente a cotización cuando el cliente confirma su solicitud.")).toBeVisible();
});

test("uses the Cotizaciones fields and submits the prefilled opportunity", async () => {
  const opportunity = {
    id: 9, visitId: 5, clientId: 2, clientName: "AMSA Puerto Michilla", contactId: 3,
    contactName: "Mauricio Perez", contactPosition: "Mantenedor eléctrico",
    contactEmail: "mauricio@cliente.cl", contactPhone: "+56912345678",
    sellerId: 1, sellerName: "Nilton Barrera", title: "Cambio de instrumentación",
    description: "Cotizar sensores de pH", needs: "Requiere alternativa industrial",
    estimatedAmount: null, priority: 1, estimatedCloseDate: "2026-12-20", stage: 4,
    nextAction: "Enviar a cotización", followUpAt: "2026-12-20T15:00:00Z", version: 2,
    createdAt: "2026-12-12T12:00:00Z", updatedAt: "2026-12-12T12:00:00Z",
    attachments: [], stageHistory: [],
  };
  vi.spyOn(opportunityApi,"get").mockResolvedValue(opportunity);
  const submit=vi.spyOn(opportunityApi,"requestQuote").mockRejectedValueOnce(new ApiError(503, "Servicio no disponible")).mockResolvedValue({internalId:null,number:null,status:"pending",receivedAt:null,correlationId:"corr-9",replayed:false});
  const user=userEvent.setup();
  render(<OpportunityDetail opportunityId={9} prepareQuoteOnOpen onBack={vi.fn()}/>);
  await screen.findByRole("heading", {name:"Nueva solicitud de cotización"});
  expect(screen.getByLabelText("Vendedor")).toHaveValue("Nilton Barrera");
  expect(screen.getByLabelText("Cliente")).toHaveValue("AMSA Puerto Michilla");
  await user.click(screen.getByRole("button", {name:"Continuar"}));
  expect(screen.getByLabelText("Nombre y apellido")).toHaveValue("Mauricio Perez");
  await user.click(screen.getByRole("button", {name:"Continuar"}));
  expect((screen.getByLabelText("Requerimiento o comentarios") as HTMLTextAreaElement).value).toContain("Cotizar sensores de pH");
  await user.click(screen.getByRole("button",{name:"Revisar solicitud"}));
  await user.click(screen.getByRole("button",{name:"Enviar a cotización"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo validar con Cotizaciones");
  expect(screen.getByText("Mauricio Perez · Mantenedor eléctrico")).toBeVisible();
  await user.click(screen.getByRole("button",{name:"Reintentar validación"}));
  expect(submit).toHaveBeenCalledWith(9,expect.objectContaining({quoteType:"Comercial",contactEmail:"mauricio@cliente.cl",version:2}));
  expect((await screen.findAllByText("Pendiente de envío")).length).toBeGreaterThan(0);
});

test("shows synchronized quote status, reason, link and history", async () => {
  vi.spyOn(opportunityApi,"get").mockResolvedValue({
    id:9,visitId:5,clientId:2,clientName:"Minera",sellerId:1,sellerName:"Ariel",
    title:"Modernización",description:"Cotizar",needs:"Plano",priority:1,stage:4,
    nextAction:"Transferida",followUpAt:"2026-12-20T15:00:00Z",version:3,
    createdAt:"2026-12-12T12:00:00Z",updatedAt:"2026-12-13T20:00:00Z",
    quoteRequestId:44,quoteNumber:"ITS-SOL-004016",quoteStatus:"requires_information",
    quoteRemoteChangedAt:"2026-12-13T20:00:00Z",quoteStatusReason:"Falta plano eléctrico",
    quoteUrl:"https://cotizaciones.example.test/quote/44",attachments:[],stageHistory:[],
    quoteStatusHistory:[
      {id:2,previousStatus:"received",newStatus:"requires_information",sourceStatus:"requiere_informacion/borrador",reason:"Evento descartado",remoteChangedAt:"2026-12-13T19:59:00Z",source:"webhook",result:"ignored",receivedAt:"2026-12-13T19:59:01Z"},
      {id:1,previousStatus:"received",newStatus:"requires_information",sourceStatus:"requiere_informacion/borrador",reason:"Falta plano eléctrico",remoteChangedAt:"2026-12-13T20:00:00Z",source:"webhook",result:"applied",receivedAt:"2026-12-13T20:00:01Z"},
      {id:3,previousStatus:"requires_information",newStatus:"requires_information",sourceStatus:"requiere_informacion/en_revision",reason:"Falta plano eléctrico",remoteChangedAt:"2026-12-13T19:58:00Z",source:"webhook",result:"applied",receivedAt:"2026-12-13T19:58:01Z"},
    ],
  });
  render(<OpportunityDetail opportunityId={9} onBack={vi.fn()}/>);
  expect((await screen.findAllByText("Requiere información")).length).toBeGreaterThan(0);
  expect(screen.queryByText("Lista para cotizar")).not.toBeInTheDocument();
  expect(screen.getAllByText("Falta plano eléctrico").length).toBeGreaterThan(0);
  expect(screen.queryByText("Evento descartado")).not.toBeInTheDocument();
  expect(screen.getByText("Historial de sincronización (1)")).toBeVisible();
  expect(screen.getByRole("link",{name:"Abrir en Cotizaciones"})).toHaveAttribute("href","https://cotizaciones.example.test/quote/44");
  expect(screen.queryByRole("textbox",{name:/respuesta/i})).not.toBeInTheDocument();
});
