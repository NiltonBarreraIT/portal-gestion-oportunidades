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
    setBusy(true)
    setError('')
    try{
      await taskApi.decide(id,decision,detail.revision,comment.trim())
      close(true)
    }catch(e){setError(apiErrorMessage(e));setBusy(false)}
  }
  useEffect(()=>{
    let current=true
    taskApi.detail(id).then(data=>{
      if(current){
        setDetail(data)
        setProgress(String(data.progress))
      }
    }).catch(e=>{if(current)setError(apiErrorMessage(e))})
    return ()=>{current=false}
  },[id])
  async function save(){
    setBusy(true)
    setError('')
    try{
      await taskApi.update(id,Number(progress),comment.trim())
      close(true)
    }catch(e){setError(apiErrorMessage(e));setBusy(false)}
  }
  return createPortal(<div className="assignment-backdrop">
    <section className="assignment-panel" role="dialog" aria-modal="true" aria-label="Acción del plan"
      ref={ref} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close(false)}}>
      <header><strong>Plan de acción</strong><button disabled={busy} onClick={()=>close(false)}>Cerrar</button></header>
      {error&&<p role="alert">{error}</p>}
      {!detail&&!error&&<p role="status">Cargando acción…</p>}
      {detail&&<>
        <small>{detail.planName} · {detail.initiative}</small>
        <h2>{detail.title}</h2>
        <p>{[detail.client,detail.plant,detail.brand].filter(Boolean).join(' · ')}</p>
        <p>{[detail.assignee,detail.priority&&'Prioridad '+detail.priority,detail.due?.split('-').reverse().join('/')].filter(Boolean).join(' · ')}</p>
        <strong>Resultado esperado</strong>
        <p>{detail.deliverable}</p>
        <label>Avance actual · {detail.progress} %<progress value={detail.progress} max={100}/></label>
        {detail.state&&<p><strong>{reviewLabels[detail.state]}</strong></p>}
        {detail.state==='review'&&<p>El resultado espera la validación del gerente comercial.</p>}
        {detail.state==='returned'&&<p>Motivo de devolución · {detail.entries.find(e=>e.state==='returned'&&e.previousState==='review')?.comment}</p>}
        {detail.progress<100&&detail.state!=='cancelled'&&detail.requiresVisit&&
          <p>Esta acción requiere una visita. Puedes registrar avances de hasta 99 %.</p>}
        {personal&&detail.progress<100&&detail.state!=='cancelled'&&<form onSubmit={e=>{e.preventDefault();void save()}}>
          <label>Nuevo avance (%)<input type="number" required min={0} max={detail.requiresVisit?99:100}
            value={progress} onChange={e=>setProgress(e.target.value)}/></label>
          <label>{progress==='100'?'Resultado obtenido':'Comentario de avance'}
            <textarea required maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)}/>
          </label>
          <button type="submit" disabled={!comment.trim()||busy}>
            {busy?'Guardando…':progress==='100'?'Enviar a revisión':'Guardar avance'}
          </button>
        </form>}
        {detail.canReview&&detail.state!=='approved'&&detail.state!=='cancelled'&&<>
          {detail.state==='review'&&<><strong>Resultado enviado</strong><p>{detail.entries[0]?.comment}</p></>}
          <form onSubmit={e=>{e.preventDefault();void review()}}>
            <label>Decisión del gerente
              <select required value={decision} onChange={e=>decide(e.target.value as Decision|'')}>
                <option value="">Selecciona una decisión</option>
                {detail.state==='review'&&<option value="approve">Aprobar resultado</option>}
                {detail.state==='review'&&<option value="return">Devolver al vendedor</option>}
                <option value="cancel">Anular asignación</option>
              </select>
            </label>
            {decision&&<>
              {decision==='cancel'&&<p>Esta asignación dejará de contar en el cumplimiento y saldrá de las tareas del vendedor.</p>}
              <label>{decision==='approve'?'Observación opcional':'Motivo obligatorio'}
                <textarea required={decision!=='approve'} maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)}/>
              </label>
              <button type="submit" disabled={busy||(decision!=='approve'&&!comment.trim())}>
                {decision==='approve'?'Confirmar aprobación':decision==='return'?'Confirmar devolución':'Confirmar anulación'}
              </button>
            </>}
          </form>
        </>}
        <h3>Historial</h3>
        {!detail.entries.length&&<p>Sin avances registrados.</p>}
        {detail.entries.map((entry,index)=><article key={index}>
          <strong>{entry.actor}</strong>
          {entry.state&&<p>{entry.previousState&&entry.previousState!==entry.state&&reviewLabels[entry.previousState]+' → '}{reviewLabels[entry.state]}</p>}
          <small>{new Date(entry.recordedAt).toLocaleString('es-CL',{timeZone:'America/Santiago'})} · {entry.progress} %
            {entry.visitId && ' · Visita #'+entry.visitId}</small>
          <p>{entry.comment}</p>
        </article>)}
      </>}
    </section>
  </div>,document.body)
}
