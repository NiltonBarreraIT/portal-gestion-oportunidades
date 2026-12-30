import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react'
import {expect,test,vi,afterEach} from 'vitest'
import PlanTask from '../src/PlanTask'
import TasksPage from '../src/TasksPage'
import {taskApi} from '../src/api'

afterEach(()=>{cleanup();vi.restoreAllMocks()})

test('el gerente debe justificar la devolución de la versión revisada',async()=>{
  vi.spyOn(taskApi,'detail').mockResolvedValue({title:'Contrato',planName:'Sur',initiative:'Base',
    deliverable:'Informe',requiresVisit:false,progress:100,entries:[],canReview:true,state:'review',revision:7})
  const decide=vi.spyOn(taskApi,'decide').mockResolvedValue(undefined)
  const close=vi.fn()
  render(<PlanTask personal={false} id={4} close={close}/>)
  fireEvent.change(await screen.findByRole('combobox'),{target:{value:'return'}})
  const button=screen.getByRole('button',{name:'Devolver al vendedor'})
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.change(screen.getByLabelText('Motivo obligatorio'),{target:{value:'Falta fecha'}})
  fireEvent.click(button)
  await waitFor(()=>expect(close).toHaveBeenCalledWith(true))
  expect(decide).toHaveBeenCalledWith(4,'return',7,'Falta fecha')
})

test('cerrar un trabajo de oficina exige resultado y actualiza la bandeja',async()=>{
  vi.spyOn(taskApi,'detail').mockResolvedValue({title:'Contrato',planName:'Sur',initiative:'Base',deliverable:'Informe',requiresVisit:false,progress:40,entries:[]})
  const save=vi.spyOn(taskApi,'update').mockResolvedValue(undefined)
  const close=vi.fn()
  render(<PlanTask personal id={6} close={close}/>)
  fireEvent.change(await screen.findByRole('spinbutton'),{target:{value:'100'}})
  const button=screen.getByText('Enviar resultado a revisión')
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
  fireEvent.click(await screen.findByRole('button',{name:'Registrar avance'}))
  expect(await screen.findByText('Informe')).toBeTruthy()
  expect(screen.getByRole('spinbutton').getAttribute('max')).toBe('99')
  expect(open).not.toHaveBeenCalled()
})

test("Tareas agrupa por visita y conserva el acceso individual", async () => {
  const task = {
    id: 1, visitId: 7, title: "Revisar oferta", client: "El Abra",
    assignee: "Ariel", dueAt: "2026-12-16T21:00:00Z", overdue: true, inProgress: false,
  };
  vi.spyOn(taskApi, "list").mockResolvedValue({
    total: 3, page: 0, size: 12,
    rows: [task, { ...task, id: 2, title: "Confirmar entrega" }, { ...task, id: 3, visitId: 15 }],
  });
  const open = vi.fn();
  render(<TasksPage personal refresh={0} onOpen={open} />);
  fireEvent.click(await screen.findByRole("button", { name: /Confirmar entrega/ }));
  expect(open).toHaveBeenCalledWith(7, 2);
  expect(screen.getAllByText(/El Abra · Visita #7/)).toHaveLength(1);
  expect(screen.getByText(/El Abra · Visita #15/)).toBeVisible();
  expect(screen.getAllByText("18:00")).toHaveLength(3);
});
