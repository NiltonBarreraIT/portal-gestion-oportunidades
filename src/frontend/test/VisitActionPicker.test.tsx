import {render,screen,fireEvent} from '@testing-library/react'
import {test,expect,vi} from 'vitest'
import VisitActionPicker from '../src/VisitActionPicker'
import {visitApi} from '../src/api'

test('permite asociar dos acciones del mismo plan y quitar el vínculo',async()=>{
  const item={planId:3,planName:'Zona Sur',progress:0,deliverable:'Listado',clientMatch:true}
  vi.spyOn(visitApi,'actions').mockResolvedValue([{...item,assignmentId:4,title:'Laja'},{...item,assignmentId:9,title:'ABB'}])
  const change=vi.fn()
  render(<VisitActionPicker clientId={5} ids={[4]} change={change} choose={vi.fn()}/>)
  fireEvent.click(await screen.findByRole('checkbox',{name:/ABB/}))
  expect(change).toHaveBeenCalledWith([4,9])
  fireEvent.change(screen.getByRole('combobox'),{target:{value:''}})
  expect(change).toHaveBeenCalledWith([])
})
test('sugiere la coincidencia del cliente sin vincular hasta marcarla',async()=>{
  const item={planId:3,planName:'Sur',progress:0,deliverable:'Inventario'}
  vi.spyOn(visitApi,'actions').mockResolvedValue([{...item,assignmentId:8,title:'Equipos',clientMatch:true},{...item,assignmentId:5,title:'General'}])
  const choose=vi.fn(),change=vi.fn()
  render(<VisitActionPicker clientId={7} sellerId={15} ids={[]} choose={choose} change={change}/>)
  const option=await screen.findByRole('checkbox',{name:/Equipos/})
  expect(visitApi.actions).toHaveBeenCalledWith(7,15)
  expect(change).not.toHaveBeenCalled()
  expect(screen.queryByRole('checkbox',{name:/General/})).toBeNull()
  fireEvent.click(option)
  expect(choose).toHaveBeenCalledWith(3)
  expect(change).toHaveBeenCalledWith([8])
})
