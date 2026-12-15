import {useEffect,useState} from 'react'
import {visitApi,type PlanVisitItem} from './api'

type Props={clientId:number;sellerId?:number;ids:number[];change:(ids:number[])=>void;selected?:number;choose:(id:number)=>void}

export default function VisitActionPicker({clientId,sellerId,ids,change,selected,choose}:Props){
  const [items,setItems]=useState<PlanVisitItem[]>()
  const [failed,setFailed]=useState(false)
  const [retry,reload]=useState(0)
  useEffect(()=>{
    let current=true
    visitApi.actions(clientId,sellerId).then(data=>{
      if(current)setItems(data)
    }).catch(()=>{if(current)setFailed(true)})
    return ()=>{current=false}
  },[clientId,sellerId,retry])
  if(failed)return <p role="status">No se pudieron consultar las acciones del plan. <button type="button" onClick={()=>{setFailed(false);reload(n=>n+1)}}>Reintentar</button>
    {!!selected&&<button type="button" onClick={()=>{choose(0);change([])}}>Continuar sin plan</button>}</p>
  if(!items)return <small>Consultando acciones pendientes…</small>
  const plan=selected??items.find(i=>ids.includes(i.assignmentId))?.planId
  const plans=new Map(items.map(i=>[i.planId,i.planName]))
  const suggested=items.filter(i=>i.clientMatch)
  const stale=ids.some(id=>!items.some(i=>i.assignmentId===id))
  return <div className="visit-action-picker">
    <label>Plan de acción (opcional)
      <select value={plan||''} onChange={e=>{choose(Number(e.target.value));change([])}}>
        <option value="">Sin plan de acción</option>
        {[...plans].map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {stale&&<p role="alert">Hay acciones que ya no están pendientes. <button type="button" onClick={()=>change(ids.filter(id=>items.some(i=>i.assignmentId===id)))}>Quitar acciones no disponibles</button></p>}
    {!items.length?<small>No hay acciones pendientes para este cliente y vendedor.</small>:
      !plan?suggested.length?<fieldset>
        <legend>Acciones sugeridas para este cliente y vendedor</legend>
        {suggested.map(i=><label key={i.assignmentId}>
          <input type="checkbox" checked={false} onChange={()=>{choose(i.planId);change([i.assignmentId])}}/>
          <span>{i.title} · {i.progress} %<small>{i.planName} · {i.deliverable}</small></span>
        </label>)}
      </fieldset>:<small>No hay sugerencias para esta empresa. Puedes elegir un plan con acciones generales.</small>:
      <fieldset><legend>Acciones para esta visita</legend>
        {items.filter(i=>i.planId===plan).map(i=><label key={i.assignmentId}>
          <input type="checkbox" checked={ids.includes(i.assignmentId)}
            onChange={e=>{choose(i.planId);change(e.target.checked?[...ids,i.assignmentId]:ids.filter(id=>id!==i.assignmentId))}}/>
          <span>{i.title} · {i.progress} %<small>{i.clientMatch?'Sugerida para este cliente':'General'} · {i.deliverable}</small></span>
        </label>)}
        {!ids.length&&<small>Selecciona al menos una acción para vincular el plan.</small>}
      </fieldset>}
  </div>
}
