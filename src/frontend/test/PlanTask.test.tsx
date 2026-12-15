import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react'
import {expect,test,vi,afterEach} from 'vitest'
import PlanTask from '../src/PlanTask'
import TasksPage from '../src/TasksPage'
import {taskApi} from '../src/api'

afterEach(()=>{cleanup();vi.restoreAllMocks()})

test('cerrar un trabajo de oficina exige resultado y actualiza la bandeja',async()=>{
  vi.spyOn(taskApi,'detail').mockResolvedValue({title:'Contrato',planName:'Sur',initiative:'Base',deliverable:'Informe',requiresVisit:false,progress:40,entries:[]})
  const save=vi.spyOn(taskApi,'update').mockResolvedValue(undefined)
  const close=vi.fn()
  render(<PlanTask personal id={6} close={close}/>)
  fireEvent.change(await screen.findByRole('spinbutton'),{target:{value:'100'}})
  const button=screen.getByText('Completar acción')
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByLabelText('Resultado obtenido'),{target:{value:'Revisado'}})
  fireEvent.click(button)
  await waitFor(()=>expect(close).toHaveBeenCalledWith(true))
  expect(save).toHaveBeenCalledWith(6,100,'Revisado')
})

test('una acción se abre sin visita y conserva la restricción de terreno',async()=>{
  vi.spyOn(taskApi,'list').mockResolvedValue({total:1,page:0,size:12,rows:[{
    id:1,visitId:null,planName:'Sur',title:'Laja',client:'CMPC',assignee:'Ana',dueAt:null,overdue:false,inProgress:false,priority:'Alta',progress:0
  }]})
  vi.spyOn(taskApi,'detail').mockResolvedValue({title:'Laja',planName:'Sur',initiative:'Base',deliverable:'Informe',requiresVisit:true,progress:0,entries:[]})
  const open=vi.fn()
  render(<TasksPage personal refresh={0} onOpen={open}/>)
  fireEvent.click(await screen.findByText('Ver acción'))
  expect(await screen.findByText('Informe')).toBeTruthy()
  expect(screen.getByRole('spinbutton').getAttribute('max')).toBe('99')
  expect(open).not.toHaveBeenCalled()
})
