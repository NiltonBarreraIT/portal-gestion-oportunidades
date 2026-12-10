import { useEffect, useRef, useState } from 'react'
import { apiErrorMessage, visitApi } from './api'
import type { VisitDetail, VisitTaskDetail } from './api'

const dateTime=new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santiago'})
const statusLabel:Record<string,string>={0:'Borrador',1:'Pendiente de aprobación',2:'Correcciones solicitadas',3:'Rechazada',4:'Aprobada',5:'En preparación',6:'Informe pendiente',7:'Cerrada',8:'Cancelada',9:'En ejecución',Draft:'Borrador',PendingApproval:'Pendiente de aprobación',ChangesRequested:'Correcciones solicitadas',Rejected:'Rechazada',Approved:'Aprobada',InPreparation:'En preparación',ReportPending:'Informe pendiente',Closed:'Cerrada',Cancelled:'Cancelada',InExecution:'En ejecución'}
const originLabel:Record<string,string>={0:'Tareas del vendedor',1:'Tareas de aprobación',2:'Tareas del Directorio',Seller:'Tareas del vendedor',Manager:'Tareas de aprobación',Board:'Tareas del Directorio'}
const taskStatus:Record<string,string>={0:'Pendiente',1:'En progreso',2:'Completada',Pending:'Pendiente',InProgress:'En progreso',Completed:'Completada'}

export default function VisitDetailModal({visitId,onClose}:{visitId:number;onClose:()=>void}){
 const [detail,setDetail]=useState<VisitDetail|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 const closeButton=useRef<HTMLButtonElement>(null)
 useEffect(()=>{const controller=new AbortController();visitApi.getDetail(visitId,controller.signal).then(setDetail).catch(e=>{if(!controller.signal.aborted)setError(apiErrorMessage(e))}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});return()=>controller.abort()},[visitId])
 useEffect(()=>{const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose()};document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey)},[onClose])
 useEffect(()=>{closeButton.current?.focus()},[loading])
 const groups=detail?.tasks.reduce<Record<string,VisitTaskDetail[]>>((all,task)=>{const key=String(task.origin);(all[key]??=[]).push(task);return all},{})??{}
 return <div className="backdrop" onMouseDown={onClose}><section className="modal visit-detail-modal" role="dialog" aria-modal="true" aria-labelledby="visit-detail-title" onMouseDown={event=>event.stopPropagation()}>
  <div className="modal-head"><div><p>Detalle de visita</p><h2 id="visit-detail-title">{detail?.client.tradeName||detail?.client.businessName||`Visita #${visitId}`}</h2></div><button ref={closeButton} type="button" aria-label="Cerrar detalle de visita" onClick={onClose}>×</button></div>
  {loading&&<p role="status">Cargando detalle…</p>}
  {error&&<div className="form-error" role="alert">{error}</div>}
  {detail&&<div className="visit-detail-content">
   <div className="detail-summary"><span className="status">{statusLabel[String(detail.status)]||String(detail.status)}</span><strong>{dateTime.formatRange(new Date(detail.startsAt),new Date(detail.endsAt))}</strong><span>{detail.location}</span></div>
   <section className="review-block"><h3>Planificación</h3><dl><dt>Contacto</dt><dd>{detail.contact?.fullName||'Sin contacto específico'}</dd><dt>Vendedor</dt><dd>{detail.seller.displayName}</dd><dt>Creada por</dt><dd>{detail.creator?.displayName||'Sin registro histórico'}</dd><dt>Aprobada por</dt><dd>{detail.approver?.displayName||'Pendiente'}</dd></dl><h4>Objetivo</h4><p>{detail.objective}</p><h4>Actividades planificadas</h4><p>{detail.plannedActivities||'Sin actividades adicionales.'}</p>{detail.decisionNote&&<><h4>Observación de decisión</h4><p>{detail.decisionNote}</p></>}</section>
   <section className="review-block"><h3>Tareas</h3>{!detail.tasks.length&&<p>No hay tareas registradas.</p>}{Object.entries(groups).map(([origin,tasks])=><div className="task-group" key={origin}><h4>{originLabel[origin]||'Tareas'}</h4>{tasks.map(task=><article className="detail-task" key={task.id}><div><strong>{task.title}</strong>{task.isRequired&&<span className="required-tag">Obligatoria</span>}<small>{task.assignee?.displayName}</small></div><span>{taskStatus[String(task.status)]||String(task.status)}</span>{task.comments.length>0&&<ul>{task.comments.map(comment=><li key={comment.id}><b>{comment.author.displayName}:</b> {comment.text}</li>)}</ul>}</article>)}</div>)}</section>
   <section className="review-block"><h3>Comentarios generales</h3>{detail.comments.length?<ul>{detail.comments.map(comment=><li key={comment.id}><b>{comment.author.displayName}:</b> {comment.text}</li>)}</ul>:<p>Sin comentarios generales.</p>}</section>
   <section className="review-block"><h3>Historial</h3>{detail.history.length?<ol>{detail.history.map(item=><li key={item.id}><time>{dateTime.format(new Date(item.createdAt))}</time> — {item.action} · {item.actorName}</li>)}</ol>:<p>Sin eventos registrados.</p>}</section>
   {(detail.capabilities.canUpdateTasks||detail.capabilities.canComment||detail.capabilities.canAddBoardTask)&&<section className="review-block" aria-label="Acciones disponibles"><h3>Acciones disponibles</h3>{detail.capabilities.canUpdateTasks&&<p>Puede actualizar el avance de las tareas.</p>}{detail.capabilities.canComment&&<p>Puede registrar comentarios de avance.</p>}{detail.capabilities.canAddBoardTask&&<p>Puede agregar tareas obligatorias para el vendedor.</p>}</section>}
  </div>}
 </section></div>
}
