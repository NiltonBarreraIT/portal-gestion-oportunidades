import { render,screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach,expect,test,vi } from 'vitest'
import VisitClosurePanel from '../src/VisitClosurePanel'
import { visitApi,type VisitDetail } from '../src/api'

const detail:VisitDetail={id:7,status:'ReportPending',client:{id:1,businessName:'Cliente'},contact:null,seller:{id:2,displayName:'Vendedor'},creator:null,approver:null,startsAt:'2026-12-11T10:00:00Z',endsAt:'2026-12-11T11:00:00Z',location:'Faena',objective:'Revisar',plannedActivities:'Inspeccionar',report:{id:3,summary:'Resumen existente',activitiesPerformed:'Actividad existente',needs:'',agreements:'',nextSteps:'',observations:'',updatedAt:'2026-12-11T12:00:00Z'},tasks:[{id:8,title:'Revisar equipo',origin:'Seller',status:'Pending',isRequired:true,version:4,comments:[]}],comments:[],attendees:[],attachments:[],history:[],capabilities:{canEditPlanning:false,canDecide:false,canUpdateTasks:false,canAddBoardTask:false,canComment:false,canEditReport:true,canUploadAttachment:true,canClose:true,canDownloadReport:false,canManageAttendees:false}}
afterEach(()=>vi.restoreAllMocks())

test('precarga el informe y guía la resolución obligatoria',async()=>{
 render(<VisitClosurePanel detail={detail} onClosed={vi.fn()} onCancel={vi.fn()}/>);const user=userEvent.setup()
 expect(screen.getByLabelText('Resumen de cierre')).toHaveValue('Resumen existente')
 await user.click(screen.getByRole('button',{name:'Continuar'}))
 await user.selectOptions(screen.getByLabelText('Resolución de Revisar equipo'),'Rescheduled')
 expect(screen.getByRole('button',{name:'Continuar'})).toBeDisabled()
 await user.type(screen.getByLabelText('Justificación de Revisar equipo'),'Se coordina otra fecha')
 expect(screen.getByRole('button',{name:'Continuar'})).toBeDisabled()
 await user.type(screen.getByLabelText('Nueva fecha de Revisar equipo'),'2026-12-20T10:00')
 expect(screen.getByRole('button',{name:'Continuar'})).toBeEnabled()
})

test('evita doble envío y conserva los datos cuando falla',async()=>{
 let reject!: (reason?:unknown)=>void
 vi.spyOn(visitApi,'close').mockImplementation(()=>new Promise((_,r)=>{reject=r}))
 render(<VisitClosurePanel detail={detail} onClosed={vi.fn()} onCancel={vi.fn()}/>);const user=userEvent.setup()
 await user.click(screen.getByRole('button',{name:'Continuar'}));await user.click(screen.getByRole('button',{name:'Continuar'}))
 await user.click(screen.getByRole('checkbox'));const submit=screen.getByRole('button',{name:'Cerrar visita definitivamente'})
 await user.click(submit);expect(submit).toBeDisabled();expect(visitApi.close).toHaveBeenCalledOnce()
 reject(new Error('falló'))
 expect(await screen.findByRole('alert')).toBeVisible()
 await user.click(screen.getByRole('button',{name:'Atrás'}));await user.click(screen.getByRole('button',{name:'Atrás'}))
 expect(screen.getByLabelText('Resumen de cierre')).toHaveValue('Resumen existente')
})
