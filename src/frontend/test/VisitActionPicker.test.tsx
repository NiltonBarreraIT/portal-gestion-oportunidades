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
