import { useEffect, useMemo, useRef, useState } from 'react'
import { actorApi, apiErrorMessage, clientApi, visitApi } from './api'
import type { Client, EligibleSeller, Visit, VisitInput, VisitTaskInput } from './api'
import { canEditVisit, visitNotEditableMessage } from './access'
import type { AppRole } from './access'
import { fromChileFormParts, toChileFormParts } from './visitDateTime'

type Props={initialDate?:string;initialClient?:string;visit?:Visit|null;role?:AppRole|null;onClose:()=>void;onSaved:(message:string)=>void}
export default function VisitModal({initialDate='',initialClient='',visit,role='Seller',onClose,onSaved}:Props){
 const savedId=useRef<number | undefined>(visit?.id)
 const saving=useRef(false)
 const visitStart=visit?toChileFormParts(visit.startsAt):null,visitEnd=visit?toChileFormParts(visit.endsAt):null
 const delegated=role!==null&&role!=='Seller'
 const [clients,setClients]=useState<Client[]>([]),[sellers,setSellers]=useState<EligibleSeller[]>([]),[sellerId,setSellerId]=useState(visit?.sellerId||0),[clientId,setClientId]=useState(visit?.clientId||visit?.client?.id||0),[contactId,setContactId]=useState(visit?.contactId||0),[date,setDate]=useState(initialDate||visitStart?.date||''),[start,setStart]=useState(visitStart?.time||''),[end,setEnd]=useState(visitEnd?.time||''),[location,setLocation]=useState(visit?.location||''),[objective,setObjective]=useState(visit?.objective||''),[activities,setActivities]=useState(visit?.plannedActivities||''),[tasks,setTasks]=useState<VisitTaskInput[]>(visit?.tasks?.map(x=>({title:x.title,dueAt:x.dueAt}))||[]),[taskText,setTaskText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{
  let active=true
  clientApi.list().then(data=>{
   if(!active)return
   setClients(data)
   if(!clientId&&initialClient){const found=data.find(c=>(c.tradeName||c.businessName)===initialClient);if(found)setClientId(found.id)}
  }).catch(error=>{if(active){setClients([]);setError(apiErrorMessage(error))}})
  return ()=>{active=false}
 },[clientId,initialClient])
 useEffect(()=>{if(!delegated)return;let active=true;actorApi.eligibleSellers().then(data=>{if(active){setSellers(data);if(!sellerId&&data.length===1)setSellerId(data[0].id)}}).catch(e=>{if(active){setSellers([]);setError(apiErrorMessage(e))}});return()=>{active=false}},[delegated,sellerId])
 const selected=useMemo(()=>clients.find(c=>c.id===clientId),[clients,clientId])
 const addTask=()=>{if(!taskText.trim())return;setTasks(x=>[...x,{title:taskText.trim(),dueAt:date?`${date}T18:00:00-03:00`:null}]);setTaskText('')}
 const payload=():VisitInput=>({...(delegated?{sellerId}:{}),clientId,contactId:contactId||null,startsAt:fromChileFormParts(date,start),endsAt:fromChileFormParts(date,end),location,objective,plannedActivities:activities,tasks})
 const persist = async (send: boolean) => {
  if (visit && !canEditVisit(visit.status)) {
   setError(visitNotEditableMessage)
   return
  }
  setError('')
  if ((delegated&&!sellerId) || !clientId || !date || !start || !end || !location.trim() || !objective.trim()) {
   setError(delegated&&!sellerId?'Selecciona el vendedor asignado.':'Completa cliente, fecha, horario, lugar y objetivo.')
   return
  }
  if(saving.current)return
  saving.current=true
  setBusy(true)
  try {
   const saved = savedId.current !== undefined ? await visitApi.update(savedId.current, payload()) : await visitApi.create(payload())
   savedId.current = saved.id
   if (send) await visitApi.send(saved.id)
   localStorage.removeItem('visit-recovery')
   onSaved(send ? 'Visita enviada para aprobación' : 'Borrador guardado')
  } catch (e) {
   localStorage.setItem('visit-recovery', JSON.stringify(payload()))
   setError(`No se pudo guardar. Tus datos quedaron protegidos en este navegador. ${apiErrorMessage(e)}`)
  } finally {
   saving.current=false
   setBusy(false)
  }
 }
 return <div className="backdrop" onMouseDown={onClose}><section className="modal visit-modal" role="dialog" aria-modal="true" onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><div><p>{visit?'Editar planificación':'Nueva planificación'}</p><h2>Solicitar visita</h2></div><button onClick={onClose}>×</button></div><form onSubmit={e=>{e.preventDefault();persist(false)}}>
  {error&&<div className="form-error" role="alert">{error}</div>}
  {delegated&&<label>Vendedor asignado<select required value={sellerId} onChange={e=>setSellerId(Number(e.target.value))}><option value={0} disabled>Selecciona un vendedor</option>{sellers.map(s=><option key={s.id} value={s.id}>{s.displayName}</option>)}</select></label>}
  <div className="form-grid"><label>Cliente<select required value={clientId} onChange={e=>{setClientId(Number(e.target.value));setContactId(0)}}><option value={0} disabled>Selecciona un cliente</option>{clients.filter(c=>c.isActive).map(c=><option key={c.id} value={c.id}>{c.tradeName||c.businessName}</option>)}</select></label><label>Contacto<select value={contactId} onChange={e=>setContactId(Number(e.target.value))}><option value={0}>Sin contacto específico</option>{selected?.contacts.filter(c=>c.isActive).map(c=><option key={c.id} value={c.id}>{c.fullName} — {c.position}</option>)}</select></label></div>
  <div className="form-grid"><label>Fecha<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><div className="time-pair"><label>Desde<input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>Hasta<input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label></div></div>
  <label>Lugar o modalidad<input required value={location} onChange={e=>setLocation(e.target.value)} placeholder="Dirección, oficina o videollamada"/></label><label>Objetivo de la visita<textarea required value={objective} onChange={e=>setObjective(e.target.value)} placeholder="¿Qué resultado esperas obtener?"/></label><label>Actividades planificadas<textarea value={activities} onChange={e=>setActivities(e.target.value)} placeholder="Describe lo que realizarás con el cliente"/></label>
  <fieldset><legend>Mis tareas de preparación</legend><div className="inline"><input value={taskText} onChange={e=>setTaskText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addTask()}}} placeholder="Ej. Preparar muestras"/><button type="button" onClick={addTask}>Agregar</button></div><div className="task-chips">{tasks.map((t,i)=><span key={`${t.title}-${i}`}>{t.title}<button type="button" onClick={()=>setTasks(x=>x.filter((_,n)=>n!==i))} aria-label={`Quitar ${t.title}`}>×</button></span>)}</div></fieldset>
  <div className="actions"><button type="button" className="ghost" onClick={onClose}>Cancelar</button><button className="secondary" disabled={busy}>Guardar borrador</button><button type="button" className="primary" disabled={busy} onClick={()=>persist(true)}>{busy?'Guardando…':'Enviar para aprobación'}</button></div>
 </form></section></div>
}
