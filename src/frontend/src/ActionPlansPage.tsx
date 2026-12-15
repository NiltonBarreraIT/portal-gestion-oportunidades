import {useEffect,useId,useState} from 'react'
import {useManualSession} from './auth'
import {apiErrorMessage,planApi,type CommercialPlan,type EligibleSeller,type PlanActivity,type UserPlanObjectives} from './api'
import './ActionPlansPage.css'
import PlanTask from './PlanTask'
import ActionPlanDashboard from './ActionPlanDashboard'
import ActionImportPage from './ActionImportPage'
import PlanObjectives, {PersonalObjectives} from './PlanObjectives'
import BusinessReferences from './BusinessReferences'
import {reviewLabels} from './api'
import type {PortfolioClient} from './api'

const activity=():PlanActivity=>({title:'',deliverable:'',priority:'Media',due:'',brand:'',client:'',plant:'',requiresVisit:false,sellerIds:[]})
const initiative=()=>({name:'',actions:[activity()]})
const blank=():CommercialPlan=>({version:0,name:'',zone:'',objective:'',indicator:'',start:'',end:'',published:false,initiatives:[initiative()]})
const date=(value:string)=>value.split('-').reverse().join('/')
const businessDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'})
function addDays(start:string,days:number){
  if(!start)return ''
  const date=new Date(start+'T00:00:00Z')
  date.setUTCDate(date.getUTCDate()+days)
  return date.toISOString().slice(0,10)
}

function PlanField({label,value,update,example,hint,required}:{
  label:string;value:string;update:(value:string)=>void;example:string;hint?:string;required:boolean
}){
  const id=useId()
  return <div className="plan-form-field">
    <label htmlFor={id}>{label}</label>
    {hint&&<small id={id+'-hint'}>{hint}</small>}
    <input id={id} aria-describedby={hint?id+'-hint':undefined} placeholder={example}
      required={required} value={value} onChange={e=>update(e.target.value)}/>
  </div>
}

export default function ActionPlansPage({personal,opportunityVersion=0,openOpportunity,openVisit}:{
  personal:boolean;opportunityVersion?:number;openOpportunity?:(id:number)=>void;openVisit?:(id:number)=>void
}){
  const [plans,setPlans]=useState<CommercialPlan[]>([])
  const [selected,select]=useState<number>()
  const [dashboard,setDashboard]=useState(false)
  const [showObjectives,setShowObjectives]=useState(false)
  const [monitoredPlan,setMonitoredPlan]=useState<number>()
  const [importing,setImporting]=useState(false)
  const [notice,setNotice]=useState('')
  const [sellers,setSellers]=useState<EligibleSeller[]>([])
  const [objectives,setObjectives]=useState<UserPlanObjectives[]>([])
  const [savedDraft,edit]=useState<CommercialPlan|null>(null)
  const [expanding,setExpanding]=useState<CommercialPlan|null>(null)
  const [editingInitiative,setEditingInitiative]=useState(false)
  const [accounts,setAccounts]=useState<PortfolioClient[]>()
  const [loadFailed,setFailed]=useState('')
  const session=useManualSession()
  const [retry,retryLoad]=useState(0)
  const editing=!!savedDraft&&(!savedDraft.published||!!expanding||editingInitiative)
  useEffect(()=>{
    if(!editing||personal)return
    let active=true
    planApi.portfolios().then(list=>{if(active){setAccounts(list);setFailed('')}})
      .catch(error=>{if(active)setFailed(apiErrorMessage(error))})
    return ()=>{active=false}
  },[editing,personal,retry,session])
  const portfolios=new Map<number,PortfolioClient[]>()
  for(const client of accounts??[]){
    if(!portfolios.has(client.sellerId))portfolios.set(client.sellerId,[])
    portfolios.get(client.sellerId)!.push(client)
  }
  const draft=savedDraft && structuredClone(savedDraft)
  const editingDetails=!!draft?.published&&!expanding&&!editingInitiative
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
  useEffect(()=>{
    if(personal)return
    let current=true
    planApi.objectives(2027).then(rows=>{if(current)setObjectives(rows)}).catch(()=>{if(current)setObjectives([])})
    return ()=>{current=false}
  },[personal,refresh])
  const objectiveBySeller=new Map<number,UserPlanObjectives>()
  for(const item of objectives)if(item.appUserId)objectiveBySeller.set(item.appUserId,item)
  async function submit(p:CommercialPlan,publish=false){
    setBusy(true)
    setError('')
    try{
      if(expanding) {
        await planApi.expand(p,publish)
        setNotice(publish?'Acciones nuevas publicadas.':'Borrador de ampliación guardado.')
        setExpanding(null)
      } else if(publish && p.id) await planApi.publish(p.id)
      else if(editingInitiative) {
        await planApi.updateInitiative(p,p.initiatives[0])
        setNotice('Iniciativa actualizada.')
        setEditingInitiative(false)
      } else if(p.published) {
        await planApi.updateDetails(p)
        setNotice('Datos del plan actualizados.')
      }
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
  const field=(label:string,value:string|null,onChange:(v:string)=>void,example:string,hint?:string,required=true)=>
    <PlanField label={label} value={value??''} update={value=>change(()=>onChange(value))}
      example={example} hint={hint} required={required}/>
  if(importing&&!personal)return <ActionImportPage cancel={()=>setImporting(false)} done={result=>{
    setImporting(false)
    setDashboard(false)
    setBusy(true)
    setError('')
    setNotice(result.repeated?'Este plan ya estaba importado.':'Borrador creado. Revisa las acciones y los responsables antes de publicar.')
    reload(n=>n+1)
  }}/>
  return <section className="commercial-plans">
    {personal&&<PersonalObjectives/>}
    {selected&&<PlanTask id={selected} personal={personal} close={saved=>{
      select(undefined)
      if(saved)reload(n=>n+1)
    }}/>}
    <header><h2>{draft?(expanding?'Ampliar '+draft.name:editingInitiative?'Editar iniciativa':editingDetails?'Editar plan':draft.id?'Editar borrador':'Nuevo plan'):'Planes de acción'}</h2>
      {!personal&&!draft&&<div className="plan-switch">
        <button aria-pressed={showObjectives} onClick={()=>{setShowObjectives(true);setDashboard(false)}}>Estrategias y métricas</button>
        <button aria-pressed={!dashboard&&!showObjectives} onClick={()=>{setShowObjectives(false);setDashboard(false)}}>Planes</button>
        <button aria-pressed={dashboard} onClick={()=>{setShowObjectives(false);setMonitoredPlan(undefined);setDashboard(true)}}>Seguimiento</button>
        <button disabled={busy} onClick={()=>{setNotice('');setImporting(true)}}>Importar Excel</button>
        <button disabled={busy} onClick={()=>{setShowObjectives(false);setDashboard(false);edit(blank())}}>Nuevo plan</button>
      </div>}
    </header>
    {busy&&<p role="status">Procesando…</p>}
    {notice&&!busy&&!draft&&!dashboard&&<p role="status">{notice} <button onClick={()=>setNotice('')}>Cerrar</button></p>}
    {error&&<p role="alert">{error} {!draft&&<button onClick={()=>{setError('');setBusy(true);reload(n=>n+1)}}>Actualizar</button>}</p>}
    {showObjectives&&!personal?<PlanObjectives/>:dashboard&&!personal?<ActionPlanDashboard key={monitoredPlan??'all'} initialPlanId={monitoredPlan} refresh={refresh+opportunityVersion} open={select} openOpportunity={openOpportunity} openVisit={openVisit}/>:draft?<form className="plan-editor" onSubmit={e=>{
      e.preventDefault()
      const submitter=(e.nativeEvent as SubmitEvent).submitter
      void submit(draft,submitter?.getAttribute('value')==='publish')
    }}>
      <fieldset disabled={busy}>
        {editing&&loadFailed&&<p role="alert">{loadFailed} <button type="button" onClick={()=>{setFailed('');retryLoad(n=>n+1)}}>Reintentar carteras</button></p>}
        <p className="plan-editor-intro">{expanding
          ?'Agrega acciones a una iniciativa existente o crea una nueva dentro de este plan.'
          :editingInitiative?'Actualiza el nombre de la iniciativa y los datos de sus acciones publicadas.'
          :editingDetails?'Actualiza los datos generales. La vigencia debe cubrir los vencimientos de todas las acciones.'
          :'Define qué quieres lograr y cómo medirlo. Después agrupa el trabajo en iniciativas y asigna sus acciones.'}</p>
        {!expanding&&!editingInitiative&&<article>
          <h3>Datos del plan</h3>
          <div className="plan-editor-grid">
          {field('Nombre del plan',draft.name,v=>draft.name=v,'Ej. Plan de Negocios Zona Sur 2027')}
          {field('Zona comercial',draft.zone,v=>draft.zone=v,'Ej. Zona Sur')}
          {field('Objetivo',draft.objective,v=>draft.objective=v,'Ej. Identificar la base instalada ABB','Describe el resultado comercial que quieres lograr.')}
          {field('Indicador de cumplimiento',draft.indicator,v=>draft.indicator=v,'Ej. 10 plantas con inventario validado','Elige una medida que te permita comprobar el objetivo.')}
          <label>Inicio<input type="date" required value={draft.start} onChange={e=>change(()=>{
            draft.start=e.target.value
            draft.deliverables?.forEach(item=>{if(item.days)item.due=addDays(draft.start,item.days)})
          })}/></label>
          <label>Término<input type="date" required min={draft.start} value={draft.end} onChange={e=>edit({...draft,end:e.target.value})}/></label>
          </div>
        </article>}
        {!expanding&&!editingInitiative&&<article>
          <h3>Entregables e hitos</h3>
          <p>Define qué debe entregar el equipo y en qué fecha. Puedes agregar hitos de 30, 60 o 90 días según la vigencia.</p>
          <header>
            {[30,60,90].filter(days=>draft.start&&draft.end&&addDays(draft.start,days)<=draft.end).map(days=>
              <button type="button" key={days} disabled={draft.deliverables?.some(d=>d.days===days)}
                onClick={()=>change(()=>{(draft.deliverables??=[]).push({name:'',days,due:addDays(draft.start,days),comment:''})})}>
                Agregar hito de {days} días
              </button>)}
          </header>
          {(draft.deliverables??[]).map((item,index)=><div className="plan-action" key={index}>
            <div className="plan-editor-grid">
              <label>Nombre del entregable<input required maxLength={300} placeholder="Ej. Inventario de plantas validado" value={item.name}
                onChange={e=>change(()=>{item.name=e.target.value})}/></label>
              <label>Plazo<select value={item.days??''} onChange={e=>change(()=>{
                item.days=e.target.value?Number(e.target.value):null
                if(item.days)item.due=addDays(draft.start,item.days)
              })}>
                <option value="">Personalizado</option>
                {[...new Set([30,60,90,...(item.days?[item.days]:[])])].sort((a,b)=>a-b).map(days=>
                  <option key={days} value={days}>{days} días</option>)}
              </select></label>
              <label>Fecha objetivo<input type="date" required min={draft.start} max={draft.end} value={item.due}
                onChange={e=>change(()=>{item.due=e.target.value;item.days=null})}/></label>
              <fieldset className="deliverable-action-links">
                <legend>Acciones asociadas</legend>
                {draft.initiatives.flatMap((initiative,initiativeIndex)=>initiative.actions.map((action,actionIndex)=>({
                  action, initiative, initiativeIndex, actionIndex
                }))).filter(({action})=>action.id).map(({action,initiative,initiativeIndex,actionIndex})=>{
                  const actionId=action.id!
                  const selected=(item.actionIds??[]).includes(actionId)
                  return <label key={actionId}><input type="checkbox" checked={selected} onChange={()=>change(()=>{
                    const ids=item.actionIds??=[]
                    item.actionIds=selected?ids.filter(id=>id!==actionId):[...ids,actionId]
                  })}/>{initiative.name||'Iniciativa '+(initiativeIndex+1)} · {action.title||'Acción '+(actionIndex+1)}</label>
                })}
              </fieldset>
              <label>Comentarios<textarea maxLength={3000} value={item.comment??''} placeholder="Criterios de entrega"
                onChange={e=>change(()=>{item.comment=e.target.value})}/></label>
            </div>
            <button type="button" onClick={()=>change(()=>draft.deliverables!.splice(index,1))}>Quitar entregable</button>
          </div>)}
          <button type="button" onClick={()=>change(()=>{(draft.deliverables??=[]).push({name:'',days:null,due:draft.end||'',comment:''})})}>Agregar entregable</button>
        </article>}
        {!editingDetails&&!editingInitiative&&!expanding&&draft.hasReferences&&draft.id&&<>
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
        {!editingDetails&&draft.initiatives.map((i,index)=><article key={index}>
          <header><h3>Iniciativa {index+1}</h3>
            {draft.initiatives.length>1&&<button type="button" onClick={()=>change(()=>draft.initiatives.splice(index,1))}>Quitar iniciativa</button>}
          </header>
          {expanding&&<label>Destino de las acciones
            <select value={i.id??''} onChange={e=>change(()=>{
              const destination=expanding.initiatives.find(item=>String(item.id)===e.target.value)
              i.id=destination?.id
              i.name=destination?.name??''
            })}>
              <option value="">Crear iniciativa</option>
              {expanding.initiatives.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {!i.id||!expanding?field('Nombre de la iniciativa',i.name,v=>i.name=v,'Ej. Levantamiento de base instalada','Agrupa acciones que persiguen un mismo resultado.'):null}
          {i.actions.map((a,j)=>{
            const owner=a.sellerIds.length===1?a.sellerIds[0]:0
            const clients=portfolios.get(owner)??[]
            const matches=clients.filter(c=>a.clientId?c.id===a.clientId:
              !!a.client&&[c.name,c.tradeName].some(n=>n?.trim().toLowerCase()===a.client?.trim().toLowerCase()))
            const chosen=matches.length===1?matches[0]:undefined
            return <div className="plan-action" key={j}>
            <header><strong>Acción {j+1}</strong>
              {!editingInitiative&&i.actions.length>1&&<button type="button" onClick={()=>change(()=>i.actions.splice(j,1))}>Quitar acción</button>}
            </header>
            <div className="plan-editor-grid">
              {field('Descripción',a.title,v=>a.title=v,'Ej. Identificar equipos ABB en El Abra','Empieza con un verbo y especifica el trabajo.')}
              {field('Resultado esperado',a.deliverable,v=>a.deliverable=v,'Ej. Listado de equipos, modelos y estado','Indica qué entregará el vendedor para demostrar el avance.')}
              <label>Fecha límite<input required type="date" min={draft.start} max={draft.end} value={a.due} onChange={e=>change(()=>a.due=e.target.value)}/></label>
              <label>Prioridad<select value={a.priority} onChange={e=>change(()=>a.priority=e.target.value)}>
                {['Alta','Media','Baja'].map(v=><option key={v}>{v}</option>)}
              </select></label>
            </div>
            <h4>Responsable y cliente</h4>
            <p className="plan-field-note">{editingInitiative
              ?'En acciones abiertas sin visitas vinculadas, elige el vendedor y un cliente de su cartera si la acción requiere visita.'
              :'Puedes asignar al vendedor después de guardar el borrador. Si la acción requiere visita, elige un cliente de su cartera antes de publicar.'}</p>
            <div className="plan-editor-grid">
              <label>Vendedor responsable
                <select value={owner||''} required={editingInitiative||a.sellerIds.length>1}
                  disabled={editingInitiative&&!!(a.clientId||a.client)&&!accounts} onChange={e=>change(()=>{
                  const id=Number(e.target.value)
                  const compatible=editingInitiative&&portfolios.get(id)?.some(c=>a.clientId?c.id===a.clientId:
                    [c.name,c.tradeName].some(n=>!!a.client&&n?.trim().toLowerCase()===a.client.trim().toLowerCase()))
                  if(a.sellerIds.length&&!compatible){
                    if(editingInitiative&&(a.clientId||a.client))a.updateClient=true
                    a.clientId=null
                    a.client=''
                  }
                  a.sellerIds=id?[id]:[]
                })}>
                  <option value="" disabled={editingInitiative}>Selecciona un vendedor</option>
                  {!!owner&&!sellers.some(s=>s.id===owner)&&<option value={owner}>Vendedor actual (inactivo)</option>}
                  {sellers.map(s=><option key={s.id} value={s.id}>{s.displayName}</option>)}
                </select>
              </label>
              <label>Cliente
                <select aria-label="Cliente" disabled={!owner||!accounts||!!loadFailed} value={chosen?.id??(a.client?'legacy':'')}
                  required={editingInitiative&&a.requiresVisit&&a.updateClient}
                  onChange={e=>change(()=>{
                    const client=clients.find(c=>c.id===Number(e.target.value))
                    a.clientId=client?.id??null
                    a.client=client?.name??''
                    if(editingInitiative)a.updateClient=true
                  })}>
                  <option value="">{!owner?'Elige primero un vendedor':loadFailed?'Cartera no disponible':!accounts?'Cargando cartera…':!clients.length?'Sin clientes en cartera':'Sin cliente'}</option>
                  {a.client&&!chosen&&<option disabled value="legacy">{a.client} · Por verificar</option>}
                  {clients.map(c=><option key={c.id} value={c.id}>{c.name} · {c.taxId}</option>)}
                </select>
              </label>
            </div>
            <div className="plan-editor-grid">
              {field('Planta (opcional)',a.plant,v=>a.plant=v,'Ej. Planta concentradora',undefined,false)}
              {field('Marca (opcional)',a.brand,v=>a.brand=v,'Ej. ABB',undefined,false)}
              {!editingInitiative&&<label><input type="checkbox" checked={a.requiresVisit} onChange={e=>change(()=>a.requiresVisit=e.target.checked)}/> Requiere visita</label>}
            </div>
            {a.sellerIds.length>1&&<p role="alert">Este borrador tiene varios responsables. Elige uno para esta acción.</p>}
            {!editingInitiative&&a.requiresVisit&&!chosen&&<p>Selecciona un cliente de la cartera antes de publicar esta visita.</p>}
            {!editingInitiative&&a.sellerIds.some(id=>!sellers.some(s=>s.id===id))&&
              <button type="button" onClick={()=>change(()=>{
                a.sellerIds=a.sellerIds.filter(id=>sellers.some(s=>s.id===id))
              })}>Quitar vendedores inactivos</button>}
            {!sellers.length&&<p>No hay vendedores activos disponibles.</p>}
          </div>})}
          {!editingInitiative&&<button type="button" onClick={()=>change(()=>i.actions.push(activity()))}>Añadir acción</button>}
        </article>)}
        {!editingDetails&&!editingInitiative&&<p className="plan-field-note">Guardar borrador te permite seguir editando antes de publicar.</p>}
        <header>{!editingDetails&&!editingInitiative&&<button type="button" onClick={()=>change(()=>draft.initiatives.push(initiative()))}>Añadir iniciativa</button>}
          <button type="button" onClick={()=>{edit(null);setExpanding(null);setEditingInitiative(false);setError('')}}>Cancelar</button>
          <button type="submit">{editingDetails||editingInitiative?'Guardar cambios':'Guardar borrador'}</button>
          {expanding&&<button type="submit" value="publish">Publicar acciones nuevas</button>}</header>
      </fieldset>
    </form>:<>
      {!busy&&!plans.length&&!error&&<p>{personal?'Aún no tienes planes asignados.':'Crea un plan para organizar las acciones de tu equipo.'}</p>}
      {plans.map(p=>{
        const ready=p.initiatives.every(i=>i.actions.every(a=>a.sellerIds.length===1&&(!a.requiresVisit||a.client)&&a.sellerIds.every(id=>sellers.some(s=>s.id===id))))
        return <article key={p.id}>
          <header><h3>{p.name}</h3><strong>{p.published?'Publicado':'Borrador'}</strong></header>
          <small>{p.zone} · {date(p.start)} – {date(p.end)}</small>
          <p>{p.objective}</p><p>Indicador · {p.indicator}</p>
          {!personal&&p.published&&<div className="plan-switch plan-card-actions">
            <button type="button" onClick={()=>{setMonitoredPlan(p.id);setDashboard(true)}}>Seguimiento del plan</button>
            <button type="button" disabled={busy} onClick={()=>{setNotice('');setError('');edit(p)}}>Editar plan</button>
            <button type="button" disabled={busy} onClick={()=>{
              setNotice('')
              setExpanding(p)
              edit({...p,initiatives:p.expansion??[initiative()]})
            }}>{p.expansion?'Continuar borrador de ideas':'Agregar ideas'}</button>
          </div>}
          {!personal&&p.hasReferences&&p.id&&<BusinessReferences id={p.id}/>}
          {!!p.deliverables?.length&&<details>
            <summary>Entregables e hitos</summary>
            {p.deliverables.map((item,index)=>{
              const actions=p.initiatives.flatMap(initiative=>initiative.actions)
                .filter(action=>action.id&&item.actionIds?.includes(action.id))
              const assignments=actions.flatMap(action=>action.assignments??[]).filter(assignment=>assignment.state!=='cancelled')
              const progress=assignments.length?Math.round(assignments.reduce((total,assignment)=>total+assignment.progress,0)/assignments.length):null
              const complete=assignments.length>0&&assignments.every(assignment=>assignment.state==='approved')
              const overdue=item.due<businessDate.format(new Date())&&!complete
              const latest=assignments.flatMap(assignment=>assignment.lastComment&&assignment.lastUpdated?
                [{comment:assignment.lastComment,updated:assignment.lastUpdated}]:[]).sort((a,b)=>b.updated.localeCompare(a.updated))[0]
              return <div className="plan-action" key={index}>
                <strong>{item.name}</strong>
                <small>{[item.days?item.days+' días':'Plazo personalizado','Fecha objetivo '+date(item.due),
                  assignments.length?(overdue?'Atrasado':complete?'Terminado':assignments.some(a=>a.state==='review')?'En revisión':progress?'En curso':'Sin iniciar'):'Sin acciones vinculadas',
                  progress===null?null:'Avance '+progress+'%'].filter(Boolean).join(' · ')}</small>
                {progress!==null&&<progress max={100} value={progress} aria-label={'Avance de '+item.name}/>}
                {item.comment&&<p>{item.comment}</p>}
                {!!actions.length&&<ul>{actions.map(action=><li key={action.id}>{action.title}</li>)}</ul>}
                {latest&&<p><small>Último comentario · {latest.comment}</small></p>}
              </div>
            })}
          </details>}
          {p.initiatives.map((i,k)=>{
            const today=businessDate.format(new Date())
            const pending=i.actions.filter(a=>a.assignments?.some(s=>s.state==='open'||s.state==='returned'))
            const overdue=pending.filter(a=>a.due<today).length
            const nextDue=pending.filter(a=>a.due>=today).map(a=>a.due).sort()[0]
            const inReview=i.actions.filter(a=>a.assignments?.some(s=>s.state==='review')).length
            return <details key={i.id??k} open={!p.published}>
            <summary><span className="initiative-summary">
              <strong>{i.name}</strong><span>{i.actions.length} acciones</span>
              {!!overdue&&<span className="initiative-overdue">{overdue} vencidas</span>}
              {!!inReview&&<span className="initiative-review">{inReview} en revisión</span>}
              {nextDue&&<span>Próximo vencimiento {date(nextDue)}</span>}
            </span></summary>
            {!personal&&p.published&&i.id&&<button type="button" disabled={busy} onClick={()=>{
              setNotice('')
              setError('')
              setEditingInitiative(true)
              edit({...p,initiatives:[i]})
            }}>Editar iniciativa</button>}
            {i.actions.map((a,j)=><div className="plan-action" key={j}>
              <strong>{a.title}</strong><p>{a.deliverable}</p>
              <small>{[date(a.due),'Prioridad '+a.priority,a.client,a.plant,a.brand,a.requiresVisit?'Requiere visita':null].filter(Boolean).join(' · ')}</small>
              {!personal&&!p.published&&<p>{a.sellerIds.map(id=>sellers.find(s=>s.id===id)?.displayName??'Vendedor inactivo').join(', ')||'Sin responsable'}</p>}
              {p.published&&a.assignments?.map(s=><div className="plan-assignment" key={s.id}>
                <button onClick={()=>select(s.id)}>
                  {personal?'Mi avance':sellers.find(user=>user.id===s.sellerId)?.displayName??'Vendedor inactivo'}
                  {' · '}{reviewLabels[s.state]}{s.state!=='cancelled'&&' · '+s.progress+' %'} · Ver historial
                </button>
                {!personal&&(()=>{const item=objectiveBySeller.get(s.sellerId); return item&&(item.strategies||item.metrics)?<details className="assignment-objectives">
                  <summary>Estrategias y métricas del vendedor</summary>
                  {item.strategies&&<section><strong>Estrategias claves y objetivos</strong><p>{item.strategies}</p></section>}
                  {item.metrics&&<section><strong>Métricas 2027</strong><p>{item.metrics}</p></section>}
                </details>:null})()}
              </div>)}
            </div>)}
          </details>})}
          {!personal&&!p.published&&<>
            <p>{ready?'Al publicar, los vendedores verán sus acciones. Podrás editar los datos generales y ampliar el plan.':'Elige un vendedor por acción y un cliente de su cartera para cada visita.'}</p>
            <header><button disabled={busy} onClick={()=>edit(structuredClone(p))}>Editar borrador</button>
              <button disabled={!ready||busy} onClick={()=>submit(p,true)}>Publicar plan</button></header>
          </>}
        </article>
      })}
    </>}
  </section>
}
