import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {apiErrorMessage,taskApi,reviewLabels,type AssignmentDetail,type Decision} from './api'
import {useDialogFocus} from './useDialogFocus'
import './PlanTask.css'

type Props={id:number;personal:boolean;close:(saved:boolean)=>void}

export default function PlanTask({id,personal,close}:Props){
  const ref=useDialogFocus()
  const [detail,setDetail]=useState<AssignmentDetail>()
  const [progress,setProgress]=useState('')
  const [comment,setComment]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [decision,decide]=useState<Decision|''>('')
  async function review(){
    if(!decision||detail?.revision==null||busy)return
    setBusy(true);setError('')
    try{await taskApi.decide(id,decision,detail.revision,comment.trim());close(true)}
    catch(e){setError(apiErrorMessage(e));setBusy(false)}
  }
  useEffect(()=>{
    let current=true
    taskApi.detail(id).then(data=>{if(current){setDetail(data);setProgress(String(data.progress))}}).catch(e=>{if(current)setError(apiErrorMessage(e))})
    return ()=>{current=false}
  },[id])
  async function save(){
    setBusy(true);setError('')
    try{await taskApi.update(id,Number(progress),comment.trim());close(true)}
    catch(e){setError(apiErrorMessage(e));setBusy(false)}
  }
  const state=detail?.state??'open'
  const canSellerUpdate=personal&&detail!==undefined&&detail.progress<100&&(state==='open'||state==='returned')
  const needsReview=state==='review'
  const due=detail?.due?.split('-').reverse().join('/')
  return createPortal(<div className="assignment-backdrop">
    <section className="assignment-panel" role="dialog" aria-modal="true" aria-label="Detalle de acción del plan" ref={ref} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close(false)}}>
      <header><div><span>Acción del plan</span><strong>{detail?.planName||'Cargando…'}</strong></div><button disabled={busy} onClick={()=>close(false)}>Cerrar</button></header>
      {error&&<p role="alert">{error}</p>}
      {!detail&&!error&&<p role="status">Cargando acción…</p>}
      {detail&&<>
        <div className="assignment-heading">
          <small>{detail.initiative}{detail.priority?' · Prioridad '+detail.priority:''}</small>
          <h2>{detail.title}</h2>
          <p>{[detail.client,detail.plant,detail.brand].filter(Boolean).join(' · ')||'Sin cliente asociado'}</p>
          <div className="assignment-facts"><span><small>Responsable</small><strong>{detail.assignee||'Sin asignar'}</strong></span><span><small>Fecha límite</small><strong>{due||'Sin fecha'}</strong></span></div>
        </div>
        <section className="assignment-result"><strong>Resultado esperado</strong><p>{detail.deliverable||'Sin resultado esperado definido.'}</p></section>
        <section className="assignment-progress">
          <div className="assignment-progress-label"><strong>Avance informado</strong><strong>{detail.progress}%</strong></div>
          <progress value={detail.progress} max={100}/>
          <span className={`assignment-state state-${state}`}>{reviewLabels[state]}</span>
          {needsReview&&<p>El vendedor envió el resultado. Un gerente debe revisarlo para marcar la acción como cumplida.</p>}
          {state==='returned'&&<p>La acción fue devuelta para continuar el trabajo. Revisa el motivo y registra el nuevo avance.</p>}
          {state==='approved'&&<p>El resultado fue revisado y aprobado.</p>}
          {state==='cancelled'&&<p>Esta asignación fue anulada y ya no admite avances.</p>}
        </section>
        {detail.requiresVisit&&state!=='approved'&&state!=='cancelled'&&<aside className="assignment-guidance"><strong>Siguiente paso</strong><p>Esta acción requiere una visita. Puedes registrar avances hasta el 99 %. Al completar la visita, su resultado se enviará a revisión.</p></aside>}
        {canSellerUpdate&&<form onSubmit={e=>{e.preventDefault();void save()}}>
          <h3>{state==='returned'?'Actualizar avance':'Registrar avance'}</h3>
          <label>Avance (%)<input type="number" required min={0} max={detail.requiresVisit?99:100} value={progress} onChange={e=>setProgress(e.target.value)}/></label>
          <label>{progress==='100'?'Resultado obtenido':'Comentario del avance'}<textarea required maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Describe qué se logró o qué falta para completar la acción."/></label>
          <button type="submit" disabled={!comment.trim()||busy}>{busy?'Guardando…':progress==='100'?'Enviar resultado a revisión':'Guardar avance'}</button>
        </form>}
        {detail.canReview&&state!=='approved'&&state!=='cancelled'&&<section className="assignment-review">
          {needsReview&&<div className="assignment-submitted"><strong>Resultado enviado por el vendedor</strong><p>{detail.entries[0]?.comment}</p></div>}
          <form onSubmit={e=>{e.preventDefault();void review()}}>
            <h3>{needsReview?'Revisar resultado':'Administrar asignación'}</h3>
            <label>Decisión del gerente<select required value={decision} onChange={e=>decide(e.target.value as Decision|'')}><option value="">Selecciona una decisión</option>{needsReview&&<option value="approve">Aprobar resultado</option>}{needsReview&&<option value="return">Devolver al vendedor</option>}<option value="cancel">Anular asignación</option></select></label>
            {decision&&<><label>{decision==='approve'?'Observación opcional':'Motivo obligatorio'}<textarea required={decision!=='approve'} maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)}/></label><button type="submit" disabled={busy||(decision!=='approve'&&!comment.trim())}>{decision==='approve'?'Aprobar resultado':decision==='return'?'Devolver al vendedor':'Anular asignación'}</button></>}
          </form>
        </section>}
        <section className="assignment-history"><h3>Historial de avances</h3>
          {!detail.entries.length&&<p>Aún no se han registrado avances.</p>}
          {detail.entries.map((entry,index)=><article key={index}><div><strong>{entry.actor||'Usuario'}</strong><small>{new Date(entry.recordedAt).toLocaleString('es-CL',{timeZone:'America/Santiago'})}</small></div>{entry.state&&<p className="history-state">{entry.previousState&&entry.previousState!==entry.state&&reviewLabels[entry.previousState]+' → '}{reviewLabels[entry.state]} · {entry.progress}%</p>}<p>{entry.comment}</p>{entry.visitId&&<small>Visita #{entry.visitId}</small>}</article>)}
        </section>
      </>}
    </section>
  </div>,document.body)
}
