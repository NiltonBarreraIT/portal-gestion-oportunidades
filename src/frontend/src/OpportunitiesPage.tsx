import { useEffect, useState } from 'react'
import { apiErrorMessage, opportunityApi, type Opportunity } from './api'

const priority:Record<string,string>={0:'Baja',1:'Normal',2:'Alta',Low:'Baja',Normal:'Normal',High:'Alta'}
const money=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0})

export default function OpportunitiesPage(){
 const [items,setItems]=useState<Opportunity[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{opportunityApi.list().then(setItems).catch(e=>setError(apiErrorMessage(e))).finally(()=>setLoading(false))},[])
 return <section className="opportunities-page"><div className="opportunities-heading"><div><p>Gestión comercial</p><h2>Oportunidades detectadas</h2><span>Necesidades comerciales originadas en visitas cerradas.</span></div><strong>{items.length}</strong></div>
  {loading&&<p role="status">Cargando oportunidades…</p>}{error&&<div className="form-error" role="alert">{error}</div>}
  {!loading&&!error&&!items.length&&<div className="opportunities-empty"><h3>Aún no hay oportunidades</h3><p>Abre una visita cerrada y selecciona “Nueva oportunidad” para registrar la primera.</p></div>}
  <div className="opportunity-list">{items.map(item=><article key={item.id}><div className="opportunity-card-head"><span>Detectada</span><small>Prioridad {priority[String(item.priority)]||item.priority}</small></div><h3>{item.title}</h3><p>{item.clientName}{item.contactName?` · ${item.contactName}`:''}</p><p className="opportunity-description">{item.description}</p><div><span>{item.estimatedAmount==null?'Monto por definir':money.format(item.estimatedAmount)}</span><span>{item.estimatedCloseDate?`Cierre estimado ${new Date(`${item.estimatedCloseDate}T12:00:00`).toLocaleDateString('es-CL')}`:'Sin fecha estimada'}</span><span>{item.attachments.length} evidencia{item.attachments.length===1?'':'s'}</span></div></article>)}</div>
 </section>
}
