import {useEffect,useState} from 'react'
import {planApi,reviewLabels,type DashboardRow} from './api'
import './ActionPlanDashboard.css'

import {commercialSummary,summarize} from "./planSummary"

const clp=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'})
const quoteStates:Record<string,string>={
  pending:'En cola',received:'Recibida',in_preparation:'En preparación',requires_information:'Falta información',
  issued:'Emitida',rejected:'Rechazada',cancelled:'Anulada',temporary_error:'Reintento pendiente'
}

const initial={zone:'',planId:'',initiativeId:'',sellerId:'',from:'',until:''}
const percentage=(n:number|null)=>n===null?'Sin acciones':n.toLocaleString('es-CL')+' %'
const status=(r:DashboardRow)=>r.overdue?'overdue':r.state
const statusLabels={...reviewLabels,overdue:'Vencida'}

export default function ActionPlanDashboard({refresh,open,openOpportunity}:{
  refresh:number;open:(id:number)=>void;openOpportunity?:(id:number)=>void
}){
  const [retry,reload]=useState(0)
  const key=refresh+':'+retry
  const [result,setResult]=useState<{key:string;rows?:DashboardRow[]}>()
  const [filters,set]=useState(initial)
  const [state,filter]=useState('')
  const [group,by]=useState<'sellerId'|'initiativeId'|'planId'>('sellerId')
  useEffect(()=>{
    let active=true
    planApi.dashboard().then(rows=>{if(active)setResult({key,rows})})
      .catch(()=>{if(active)setResult({key})})
    return ()=>{active=false}
  },[key])
  if(result?.key!==key)return <p role="status">Cargando seguimiento…</p>
  if(!result.rows)return <p role="alert">No se pudo cargar el seguimiento. <button onClick={()=>reload(n=>n+1)}>Reintentar</button></p>
  const all=result.rows
  const options=(field:'zone'|'planId'|'initiativeId'|'sellerId',label:string,name:(row:DashboardRow)=>string)=>
    <label>{label}<select value={filters[field]} onChange={e=>set({...filters,[field]:e.target.value})}>
      <option value="">Todos</option>
      {[...new Map(all.map(r=>[String(r[field]),name(r)]))].map(([id,text])=><option key={id} value={id}>{text}</option>)}
    </select></label>
  const rows=all.filter(r=>(!filters.zone||r.zone===filters.zone)&&(!filters.planId||String(r.planId)===filters.planId)
    &&(!filters.sellerId||String(r.sellerId)===filters.sellerId)&&(!filters.initiativeId||String(r.initiativeId)===filters.initiativeId)
    &&(!filters.from||r.due>=filters.from)&&(!filters.until||r.due<=filters.until))
  const summary=summarize(rows)
  const commercial=commercialSummary(rows)
  const groups=new Map<number,DashboardRow[]>()
  for(const r of rows){
    const members=groups.get(r[group])??[]
    members.push(r)
    groups.set(r[group],members)
  }
  const list=rows.filter(r=>!state||status(r)===state)
    .sort((a,b)=>Number(b.state==='review')-Number(a.state==='review'))
  return <div className="plan-monitor">
    <article>
      <header><h3>Seguimiento comercial</h3><button type="button" onClick={()=>{set(initial);filter('')}}>Limpiar filtros</button></header>
      <div className="plan-grid">
        {options('zone','Zona',r=>r.zone)}
        {options('planId','Plan',r=>r.plan)}
        {options('initiativeId','Iniciativa',r=>r.plan+' · '+r.initiative)}
        {options('sellerId','Vendedor',r=>r.seller)}
        <label>Vencimiento desde<input type="date" value={filters.from} onChange={e=>set({...filters,from:e.target.value})}/></label>
        <label>Vencimiento hasta<input type="date" value={filters.until} onChange={e=>set({...filters,until:e.target.value})}/></label>
      </div>
      {filters.until&&filters.from>filters.until&&<p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
    </article>
    <div className="plan-metrics">
      <div><span>Cumplimiento</span><strong>{percentage(summary.percent)}</strong><small>{summary.approved} de {summary.total} asignaciones</small></div>
      <div><span>En revisión</span><strong>{summary.review}</strong></div>
      <div><span>En plazo</span><strong>{summary.pending}</strong></div>
      <div><span>Vencidas</span><strong>{summary.overdue}</strong></div>
      <div><span>Visitas realizadas</span><strong>{summary.visits}</strong></div>
    </div>
    <p>El cumplimiento incluye las asignaciones aprobadas y los cierres históricos. Se excluyen las anuladas. Cada visita realizada se cuenta una vez.</p>
    <article>
      <header><h3>Resultados comerciales</h3></header>
      <div className="plan-grid">
        <div>Oportunidades<strong>{commercial.items.length}</strong></div>
        <div>Monto estimado (CLP)<strong>{commercial.estimated==null?'Sin datos':clp.format(commercial.estimated)}</strong>
          {!!commercial.missing&&<small>Sin monto registrado en {commercial.missing} de {commercial.items.length}.</small>}</div>
        <div>Solicitudes recibidas<strong>{commercial.requests}</strong></div>
        <div>Cotizaciones emitidas<strong>{commercial.issued}</strong></div>
        <div>Ventas confirmadas<strong>Sin datos</strong></div>
        <div>Margen<strong>Sin datos</strong></div>
      </div>
      <p>Se cuenta cada oportunidad una vez para las acciones filtradas por vencimiento. El portal aún no registra órdenes de compra ni costos verificados.</p>
      {commercial.items.length>0&&<details>
        <summary>Ver oportunidades vinculadas ({commercial.items.length})</summary>
        {commercial.items.map(o=><div className="plan-review-row" key={o.id}>
          <div><strong>{o.title}</strong><small>#{o.id} · {o.estimatedAmount==null?'Sin monto':clp.format(o.estimatedAmount)}</small></div>
          <span>{[o.quoteNumber,o.quoteStatus?quoteStates[o.quoteStatus]??'Estado sin confirmar':'Sin solicitud'].filter(Boolean).join(' · ')}</span>
          {openOpportunity&&<button onClick={()=>openOpportunity(o.id)}>Ver oportunidad</button>}
        </div>)}
      </details>}
    </article>
    <article>
      <header><h3>Cumplimiento</h3><label>Agrupar por<select value={group} onChange={e=>by(e.target.value as typeof group)}>
        <option value="sellerId">Vendedor</option><option value="initiativeId">Iniciativa</option><option value="planId">Plan</option>
      </select></label></header>
      {!groups.size&&<p>Sin asignaciones para estos filtros.</p>}
      {[...groups].map(([id,members])=>{
        const r=members[0], stats=summarize(members)
        return <div className="plan-breakdown" key={id}>
          <strong>{group==='sellerId'?r.seller:group==='planId'?r.plan:r.plan+' · '+r.initiative}</strong>
          <progress max={100} value={stats.percent??0} aria-label={'Cumplimiento de '+(group==='sellerId'?r.seller:group==='planId'?r.plan:r.initiative)}/>
          <span>{stats.approved} de {stats.total} · {percentage(stats.percent)}</span>
        </div>
      })}
    </article>
    <article>
      <header><h3>Asignaciones ({list.length})</h3>
        <label>Estado del listado<select value={state} onChange={e=>filter(e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(statusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      {!list.length&&<p>Sin asignaciones para este estado.</p>}
      {list.map(r=><div className="plan-review-row" key={r.id}>
        <div><small>{r.plan} · {r.initiative}</small><strong>{r.title}</strong>
          <small>{r.seller} · Vencimiento {r.due.split('-').reverse().join('/')}</small></div>
        <span data-state={status(r)}>{reviewLabels[r.state]}{r.overdue?' · Vencida':''}</span>
        <button onClick={()=>open(r.id)}>{r.state==='review'?'Ver resultado':'Ver detalle'}</button>
      </div>)}
    </article>
  </div>
}
