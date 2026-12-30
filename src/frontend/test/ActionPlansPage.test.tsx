import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react"
import {beforeEach,afterEach,expect,test,vi} from "vitest"
import ActionPlansPage from "../src/ActionPlansPage"
import {planApi} from "../src/api"

beforeEach(()=>{
  vi.spyOn(planApi,"myObjectives").mockResolvedValue({strategies:"",metrics:""})
  vi.spyOn(planApi,"leaders").mockResolvedValue([])
  vi.spyOn(planApi,"objectives").mockResolvedValue([])
  vi.spyOn(planApi,"portfolios").mockResolvedValue([])
})

afterEach(()=>{cleanup();vi.restoreAllMocks()})

test("guarda estrategias y métricas de un usuario del directorio", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([])
  vi.spyOn(planApi, "sellers").mockResolvedValue([])
  vi.spyOn(planApi, "objectives").mockResolvedValue([
    { id: 7, displayName: "Ana", role: "Soporte", strategies: "", metrics: "", version: 0 },
  ])
  const save = vi.spyOn(planApi, "saveObjectives").mockResolvedValue({version: 1})
  render(<ActionPlansPage personal={false}/>)
  fireEvent.click(screen.getByRole("button", { name: "Estrategias y métricas" }))
  fireEvent.change(await screen.findByLabelText("Estrategias claves y objetivos de Ana"), {
    target: { value: "Desarrollar cuentas foco\nCompletar entrenamientos" },
  })
  fireEvent.change(screen.getByLabelText("Métricas 2027 de Ana"), { target: { value: "10 visitas" } })
  fireEvent.click(screen.getByRole("button", {name: "Guardar", exact: true}))
  await screen.findByText("Guardado.")
  expect(save).toHaveBeenCalledWith(2027, expect.objectContaining({
    id: 7, strategies: "Desarrollar cuentas foco\nCompletar entrenamientos", metrics: "10 visitas",
  }))
})

test("editar un plan publicado muestra los datos generales", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([{
    id: 3, version: 2, name: "Zona Sur", zone: "Sur", objective: "Mapear",
    indicator: "Plantas", start: "2027-01-01", end: "2027-03-31",
    published: true, initiatives: [{ id: 9, name: "Base instalada", actions: [] }],
  }])
  vi.spyOn(planApi, "sellers").mockResolvedValue([])
  const update = vi.spyOn(planApi, "updateDetails").mockResolvedValue({ id: 3 })
  render(<ActionPlansPage personal={false}/>)
  fireEvent.click(await screen.findByRole("button", { name: "Editar plan" }))
  expect(screen.queryByRole("button", { name: "Añadir iniciativa" })).toBeNull()
  fireEvent.change(screen.getByLabelText("Zona comercial"), { target: { value: "Zona Sur" } })
  fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }))
  await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: 3, zone: "Zona Sur" })))
})

test("al cambiar de vendedor se limpia el cliente y solo aparece su cartera",async()=>{
  vi.spyOn(planApi,"portfolios").mockResolvedValue([
    {sellerId:1,id:7,name:"Laja",taxId:"111"},

    {sellerId:15,id:8,name:"Empresa Sur",taxId:"222"}
  ])
  vi.spyOn(planApi,"list").mockResolvedValue([])
  vi.spyOn(planApi,"sellers").mockResolvedValue([{id:1,displayName:"Ana"},{id:15,displayName:"Juan"}])
  const save=vi.spyOn(planApi,"save").mockResolvedValue({id:3})
  render(<ActionPlansPage personal={false}/>)
  await screen.findByText(/Crea un plan/)
  fireEvent.click(screen.getByText("Nuevo plan"))
  for(const [label,value] of Object.entries({
    "Nombre del plan":"Sur","Zona comercial":"Sur","Objetivo":"Mapear",
    "Indicador de cumplimiento":"Cantidad","Inicio":"2027-01-01","Término":"2027-03-31",
    "Nombre de la iniciativa":"Base","Descripción":"Laja","Resultado esperado":"Informe"
  })) fireEvent.change(screen.getByLabelText(label),{target:{value}})
  const clients=screen.getByLabelText("Cliente") as HTMLSelectElement
  expect(clients.disabled).toBe(true)
  const seller=screen.getByLabelText("Vendedor responsable")
  fireEvent.change(seller,{target:{value:"1"}})
  await screen.findByRole("option",{name:/Laja/})
  fireEvent.change(clients,{target:{value:"7"}})
  fireEvent.change(seller,{target:{value:"15"}})
  expect(clients.value).toBe("")
  expect(screen.queryByRole("option",{name:/Laja/})).toBeNull()
  fireEvent.change(clients,{target:{value:"8"}})
  fireEvent.click(screen.getByText("Guardar borrador"))
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][0].initiatives[0].actions[0].sellerIds).toEqual([15])
  expect(save.mock.calls[0][0].initiatives[0].actions[0].clientId).toBe(8)
})

test("el vendedor solo consulta sus acciones", async()=>{
  vi.spyOn(planApi,"list").mockResolvedValue([])
  render(<ActionPlansPage personal />)
  expect(await screen.findByText("Aún no tienes acciones publicadas asignadas.")).toBeTruthy()
  expect(screen.queryByText("Nuevo plan")).toBeNull()
})

test("el gerente publica una acción nueva dentro de una iniciativa vigente", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([{
    id: 3, version: 2, name: "Zona Sur", zone: "Sur", objective: "Mapear",
    indicator: "Plantas", start: "2027-01-01", end: "2027-03-31",
    published: true, initiatives: [{ id: 9, name: "Base instalada", actions: [] }],
  }])
  vi.spyOn(planApi, "portfolios").mockResolvedValue([])
  vi.spyOn(planApi, "sellers").mockResolvedValue([{ id: 1, displayName: "Ana" }])
  const expand = vi.spyOn(planApi, "expand").mockResolvedValue({ id: 3 })
  render(<ActionPlansPage personal={false}/>)
  fireEvent.click(await screen.findByRole("button", { name: "Agregar ideas" }))
  for (const [label, value] of Object.entries({
    "Destino de las acciones": "9", "Descripción": "Validar equipos",
    "Resultado esperado": "Informe", "Vendedor responsable": "1",
  })) fireEvent.change(screen.getByLabelText(label), { target: { value } })
  fireEvent.click(screen.getByRole("button", { name: "Publicar acciones nuevas" }))
  await waitFor(() => expect(expand).toHaveBeenCalledWith(expect.objectContaining({
    id: 3, version: 2, initiatives: [expect.objectContaining({
      id: 9, actions: [expect.objectContaining({ title: "Validar equipos", sellerIds: [1] })],
    })],
  }), true))
})

test("el vendedor ve la expectativa, la medición, la meta y el plazo definidos", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([]);
  vi.spyOn(planApi, "myObjectives").mockResolvedValue({
    strategies: "Ejecutar calendario de visitas", metrics: "Visitas realizadas",
    expectations: [{
      objective: "Ejecutar calendario de visitas", indicator: "Visitas realizadas versus calendario",
      target: "10 visitas", due: "2027-03-31",
    }],
  });
  render(<ActionPlansPage personal />);
  expect(await screen.findByText("Visitas realizadas versus calendario")).toBeVisible();
  expect(screen.getByText("Meta: 10 visitas")).toBeVisible();
  expect(screen.getByText("31 mar 2027")).toBeVisible();
});

test("las métricas anteriores se conservan sin asignarlas por orden", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([]);
  vi.spyOn(planApi, "myObjectives").mockResolvedValue({ strategies: "Visitar clientes", metrics: "10 visitas" });
  render(<ActionPlansPage personal />);
  expect(await screen.findByText("Visitar clientes")).toBeVisible();
  expect(screen.queryByText("Por definir")).toBeNull();
  expect(screen.getByText("10 visitas")).toBeVisible();
});

test("distingue entregables iguales por cliente y vencimiento en ambas tablas", async () => {
  vi.spyOn(planApi, "list").mockResolvedValue([{
    id: 1, version: 1, name: "Iniciativas 2027", zone: "Sur", objective: "Mapear", indicator: "Cuentas",
    start: "2027-01-01", end: "2027-03-31", published: true,
    initiatives: [{
      name: "Base instalada",
      actions: ["Minera El Abra", "SQM Carmen la Negra"].map((client, index) => ({
        title: "Revisar cuenta", deliverable: "Registrar hallazgos", priority: "Media",
        due: index ? "2027-03-22" : "2027-03-15", requiresVisit: false,
        brand: null, plant: null, client, sellerIds: [1],
        assignments: [{ id: index + 1, sellerId: 1, progress: 0, state: "open", lastComment: null, lastUpdated: null }],
      })),
    }],
  }]);
  render(<ActionPlansPage personal />);
  expect(screen.getByRole("heading", { name: "Mis objetivos 2027" })).toBeVisible();
  await screen.findByRole("heading", { name: "Acciones por iniciativa" });
  for (const title of ["Registrar hallazgos", "Revisar cuenta"]) {
    expect(screen.getByRole("row", { name: new RegExp(title + ".*Minera El Abra.*15 mar 2027") })).toBeVisible();
    expect(screen.getByRole("row", { name: new RegExp(title + ".*SQM Carmen la Negra.*22 mar 2027") })).toBeVisible();
  }
});
