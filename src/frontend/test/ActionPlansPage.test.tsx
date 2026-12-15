import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react"
import {afterEach,expect,test,vi} from "vitest"
import ActionPlansPage from "../src/ActionPlansPage"
import {planApi} from "../src/api"

afterEach(()=>{cleanup();vi.restoreAllMocks()})

test("gerencia crea un borrador con dos responsables",async()=>{
  vi.spyOn(planApi,"list").mockResolvedValue([])
  vi.spyOn(planApi,"sellers").mockResolvedValue([{id:1,displayName:"Ana"},{id:15,displayName:"Juan"}])
  const save=vi.spyOn(planApi,"save").mockResolvedValue({id:3})
  render(<ActionPlansPage personal={false}/>)
  await screen.findByText(/Crea un plan/)
  fireEvent.click(screen.getByText("Nuevo plan"))
  for(const [label,value] of Object.entries({
    "Nombre del plan":"Sur","Zona comercial":"Sur","Objetivo":"Mapear",
    "Indicador de cumplimiento":"Cantidad","Inicio":"2027-01-01","Término":"2027-03-31",
    "Nombre de la iniciativa":"Base","Descripción":"Laja","Resultado esperado":"Informe","Fecha límite":"2027-01-31"
  })) fireEvent.change(screen.getByLabelText(label),{target:{value}})
  for(const name of ["Ana","Juan"])fireEvent.click(screen.getByLabelText(name))
  fireEvent.click(screen.getByText("Guardar borrador"))
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][0].initiatives[0].actions[0].sellerIds).toEqual([1,15])
})

test("el vendedor solo consulta sus acciones", async()=>{
  vi.spyOn(planApi,"list").mockResolvedValue([])
  render(<ActionPlansPage personal />)
  expect(await screen.findByText("Aún no tienes planes asignados.")).toBeTruthy()
  expect(screen.queryByText("Nuevo plan")).toBeNull()
})
