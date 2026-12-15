import {expect,test,vi} from "vitest"
import {render,screen,fireEvent} from "@testing-library/react"
import {planApi} from "../src/api"
import {summarize} from "../src/planSummary"
import ActionPlanDashboard from "../src/ActionPlanDashboard"

test("filtra por zona y abre el resultado de la asignación",async()=>{
  const row={planId:1,plan:"Sur",zone:"Sur",initiativeId:4,initiative:"Base",sellerId:8,seller:"Ana",
    due:"2027-01-03",progress:100,overdue:false,visits:[8]}
  vi.spyOn(planApi,"dashboard").mockResolvedValue([
    {...row,id:1,title:"Visita A",state:"review",clientId:7,client:"El Abra",publishedAt:"2027-01-01T14:00:00Z"},
    {...row,id:2,title:"Visita B",state:"approved",zone:"Norte",plan:"Norte",planId:2,clientId:8,client:"Laja"}
  ])
  const open=vi.fn()
  render(<ActionPlanDashboard open={open} refresh={0}/>)
  expect(await screen.findByText("50 %")).toBeTruthy()
  fireEvent.change(screen.getByLabelText("Cliente"),{target:{value:"7"}})
  expect(screen.queryByText("Visita B")).toBeNull()
  expect(screen.getByText("Acciones publicadas")).toBeVisible()
  fireEvent.change(screen.getByLabelText("Estado"),{target:{value:"approved"}})
  expect(screen.queryByText("Visita A")).toBeNull()
  fireEvent.change(screen.getByLabelText("Estado"),{target:{value:"review"}})
  fireEvent.click(screen.getByText("Ver resultado"))
  expect(open).toHaveBeenCalledWith(1)
  vi.restoreAllMocks()
})

test("cuenta asignaciones y visitas distintas, excluye anuladas y separa revisión",()=>{
  const approved={state:"approved" as const,overdue:false,visits:[1,2,3]}
  const cancelled={state:"cancelled" as const,overdue:false,visits:[7]}
  expect(summarize([cancelled]).percent).toBeNull()
  expect(summarize([approved,cancelled,{state:"open",overdue:true,visits:[1]}])).toMatchObject({
    percent:50,total:2,overdue:1,approved:1,visits:3
  })
  expect(summarize([{state:"review",overdue:true,visits:[]}])).toMatchObject({review:1,overdue:0,percent:0})
})
