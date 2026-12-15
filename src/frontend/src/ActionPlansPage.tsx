import {useEffect,useState} from 'react'
import {apiErrorMessage,planApi,type CommercialPlan,type EligibleSeller,type PlanActivity} from './api'
import './ActionPlansPage.css'
import PlanTask from './PlanTask'
import ActionPlanDashboard from './ActionPlanDashboard'
import ActionImportPage from './ActionImportPage'
import BusinessReferences from './BusinessReferences'
import {reviewLabels} from './api'

const activity=():PlanActivity=>({title:'',deliverable:'',priority:'Media',due:'',brand:'',client:'',plant:'',requiresVisit:false,sellerIds:[]})
const initiative=()=>({name:'',actions:[activity()]})
const blank=():CommercialPlan=>({version:0,name:'',zone:'',objective:'',indicator:'',start:'',end:'',published:false,initiatives:[initiative()]})
const date=(value:string)=>value.split('-').reverse().join('/')

export default function ActionPlansPage({personal,opportunityVersion=0,openOpportunity}:{
  personal:boolean;opportunityVersion?:number;openOpportunity?:(id:number)=>void
}){
  const [plans,setPlans]=useState<CommercialPlan[]>([])
  const [selected,select]=useState<number>()
  const [dashboard,setDashboard]=useState(false)
  const [importing,setImporting]=useState(false)
  const [notice,setNotice]=useState('')
  const [sellers,setSellers]=useState<EligibleSeller[]>([])
  const [savedDraft,edit]=useState<CommercialPlan|null>(null)
  const draft=savedDraft && structuredClone(savedDraft)
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [refresh,reload]=useState(0)
  useEffect(()=>{
    let current=true
    Promise.all([planApi.list(),personal?Promise.resolve([]):planApi.sellers()])
      .then(([rows,users])=>{if(current){setPlans(rows);setSellers(users)}})
      .catch(e=>{if(current)setError(apiErrorMessage(e))})
      .finally(()=>{if(current)setBusy(false)})
    return ()=>{current=false}
  },[personal,refresh])
  async function submit(p:CommercialPlan,publish=false){
    setBusy(true)
    setError('')
    try{
      if(publish && p.id) await planApi.publish(p.id)
      else await planApi.save(p)
      edit(null)
      reload(n=>n+1)
    }catch(e){setError(apiErrorMessage(e));setBusy(false)}
  }
  function change(update:()=>void){
    if(!draft)return
    update()
    edit(draft)
  }
  const field=(label:string,value:string|null,onChange:(v:string)=>void,required=true)=>
    <label>{label}<input required={required} value={value??''} onChange={e=>change(()=>onChange(e.target.value))}/></label>
  if(importing&&!personal)return <ActionImportPage cancel={()=>setImporting(false)} done={result=>{
    setImporting(false)
    setDashboard(false)
    setBusy(true)
    setError('')
    setNotice(result.repeated?'Este plan ya estaba importado.':'Borrador creado. Revisa las acciones y los responsables antes de publicar.')
    reload(n=>n+1)
  }}/>
  return <section className="commercial-plans">
    {selected&&<PlanTask id={selected} personal={personal} close={saved=>{
      select(undefined)
      if(saved)reload(n=>n+1)
    }}/>}
    <header><h2>{draft?(draft.id?'Editar borrador':'Nuevo plan'):'Planes de acción'}</h2>
      {!personal&&!draft&&<div className="plan-switch">
        <button aria-pressed={!dashboard} onClick={()=>setDashboard(false)}>Planes</button>
        <button aria-pressed={dashboard} onClick={()=>setDashboard(true)}>Seguimiento</button>
        <button disabled={busy} onClick={()=>{setNotice('');setImporting(true)}}>Importar Excel</button>
        <button disabled={busy} onClick={()=>{setDashboard(false);edit(blank())}}>Nuevo plan</button>
      </div>}
    </header>
    {busy&&<p role="status">Procesando…</p>}
    {notice&&!busy&&!draft&&!dashboard&&<p role="status">{notice} <button onClick={()=>setNotice('')}>Cerrar</button></p>}
    {error&&<p role="alert">{error} {!draft&&<button onClick={()=>{setError('');setBusy(true);reload(n=>n+1)}}>Actualizar</button>}</p>}
    {dashboard&&!personal?<ActionPlanDashboard refresh={refresh+opportunityVersion} open={select} openOpportunity={openOpportunity}/>:draft?<form onSubmit={e=>{e.preventDefault();void submit(draft)}}>
      <fieldset disabled={busy}>
        <div className="plan-grid">
          {field('Nombre del plan',draft.name,v=>draft.name=v)}
          {field('Zona comercial',draft.zone,v=>draft.zone=v)}
          {field('Objetivo',draft.objective,v=>draft.objective=v)}
          {field('Indicador de cumplimiento',draft.indicator,v=>draft.indicator=v)}
          <label>Inicio<input type="date" required value={draft.start} onChange={e=>edit({...draft,start:e.target.value})}/></label>
          <label>Término<input type="date" required min={draft.start} value={draft.end} onChange={e=>edit({...draft,end:e.target.value})}/></label>
        </div>
        {draft.hasReferences&&draft.id&&<>
          <BusinessReferences id={draft.id}/>
          <label>Asignar acciones sin responsable a
            <select value="" onChange={e=>{
              const id=Number(e.target.value)
              if(id)change(()=>draft.initiatives.forEach(i=>i.actions.forEach(a=>{
                if(!a.sellerIds.length)a.sellerIds=[id]
              })))
            }}>
              <option value="">Selecciona un vendedor</option>
              {sellers.map(s=><option key={s.id} value={s.id}>{s.displayName}</option>)}
            </select>
          </label>
        </>}
        {draft.initiatives.map((i,index)=><article key={index}>
          <header><h3>Iniciativa {index+1}</h3>
            {draft.initiatives.length>1&&<button type="button" onClick={()=>change(()=>draft.initiatives.splice(index,1))}>Quitar iniciativa</button>}
          </header>
          {field('Nombre de la iniciativa',i.name,v=>i.name=v)}
          {i.actions.map((a,j)=><div className="plan-action" key={j}>
            <header><strong>Acción {j+1}</strong>
              {i.actions.length>1&&<button type="button" onClick={()=>change(()=>i.actions.splice(j,1))}>Quitar acción</button>}
            </header>
            <div className="plan-grid">
              {field('Descripción',a.title,v=>a.title=v)}
              {field('Resultado esperado',a.deliverable,v=>a.deliverable=v)}
              <label>Fecha límite<input required type="date" min={draft.start} max={draft.end} value={a.due} onChange={e=>change(()=>a.due=e.target.value)}/></label>
              <label>Prioridad<select value={a.priority} onChange={e=>change(()=>a.priority=e.target.value)}>
                {['Alta','Media','Baja'].map(v=><option key={v}>{v}</option>)}
              </select></label>
              {field('Cliente (opcional)',a.client,v=>a.client=v,false)}
              {field('Planta (opcional)',a.plant,v=>a.plant=v,false)}
              {field('Marca (opcional)',a.brand,v=>a.brand=v,false)}
              <label><input type="checkbox" checked={a.requiresVisit} onChange={e=>change(()=>a.requiresVisit=e.target.checked)}/> Requiere visita</label>
            </div>
            <h4>Vendedores responsables</h4>
            {a.sellerIds.some(id=>!sellers.some(s=>s.id===id))&&
              <button type="button" onClick={()=>change(()=>{
                a.sellerIds=a.sellerIds.filter(id=>sellers.some(s=>s.id===id))
              })}>Quitar vendedores inactivos</button>}
            <div className="plan-grid">{sellers.map(s=><label key={s.id}>
              <input type="checkbox" checked={a.sellerIds.includes(s.id)} onChange={e=>change(()=>{
                a.sellerIds=e.target.checked?[...a.sellerIds,s.id]:a.sellerIds.filter(id=>id!==s.id)
              })}/> {s.displayName}</label>)}</div>
            {!sellers.length&&<p>No hay vendedores activos disponibles.</p>}
          </div>)}
          <button type="button" onClick={()=>change(()=>i.actions.push(activity()))}>Añadir acción</button>
        </article>)}
        <header><button type="button" onClick={()=>change(()=>draft.initiatives.push(initiative()))}>Añadir iniciativa</button>
          <button type="button" onClick={()=>{edit(null);setError('')}}>Cancelar</button>
          <button type="submit">Guardar borrador</button></header>
      </fieldset>
    </form>:<>
      {!busy&&!plans.length&&!error&&<p>{personal?'Aún no tienes planes asignados.':'Crea un plan para organizar las acciones de tu equipo.'}</p>}
      {plans.map(p=>{
        const ready=p.initiatives.every(i=>i.actions.every(a=>a.sellerIds.length&&a.sellerIds.every(id=>sellers.some(s=>s.id===id))))
        return <article key={p.id}>
          <header><h3>{p.name}</h3><strong>{p.published?'Publicado':'Borrador'}</strong></header>
          <small>{p.zone} · {date(p.start)} – {date(p.end)}</small>
          <p>{p.objective}</p><p>Indicador · {p.indicator}</p>
          {!personal&&p.hasReferences&&p.id&&<BusinessReferences id={p.id}/>}
          {p.initiatives.map((i,k)=><details key={k} open={!p.published}>
            <summary>{i.name} ({i.actions.length})</summary>
            {i.actions.map((a,j)=><div className="plan-action" key={j}>
              <strong>{a.title}</strong><p>{a.deliverable}</p>
              <small>{[date(a.due),'Prioridad '+a.priority,a.client,a.plant,a.brand,a.requiresVisit?'Requiere visita':null].filter(Boolean).join(' · ')}</small>
              {!personal&&!p.published&&<p>{a.sellerIds.map(id=>sellers.find(s=>s.id===id)?.displayName??'Vendedor inactivo').join(', ')||'Sin responsable'}</p>}
              {p.published&&a.assignments?.map(s=><p key={s.id}>
                <button onClick={()=>select(s.id)}>
                  {personal?'Mi avance':sellers.find(user=>user.id===s.sellerId)?.displayName??'Vendedor inactivo'}
                  {' · '}{reviewLabels[s.state]}{s.state!=='cancelled'&&' · '+s.progress+' %'} · Ver historial
                </button>
              </p>)}
            </div>)}
          </details>)}
          {!personal&&!p.published&&<>
            <p>{ready?'Al publicar, los vendedores verán sus acciones y el plan quedará bloqueado para edición.':'Asigna vendedores activos a cada acción antes de publicar.'}</p>
            <header><button disabled={busy} onClick={()=>edit(structuredClone(p))}>Editar borrador</button>
              <button disabled={!ready||busy} onClick={()=>submit(p,true)}>Publicar plan</button></header>
          </>}
        </article>
      })}
    </>}
  </section>
}
