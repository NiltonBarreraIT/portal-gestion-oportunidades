import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {apiErrorMessage,taskApi,type AssignmentDetail} from './api'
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
        {detail.progress===100?<p>Acción cumplida</p>:detail.requiresVisit&&
          <p>Esta acción requiere una visita. Puedes registrar avances de hasta 99 %.</p>}
        {personal&&detail.progress<100&&<form onSubmit={e=>{e.preventDefault();void save()}}>
          <label>Nuevo avance (%)<input type="number" required min={0} max={detail.requiresVisit?99:100}
            value={progress} onChange={e=>setProgress(e.target.value)}/></label>
          <label>{progress==='100'?'Resultado obtenido':'Comentario de avance'}
            <textarea required maxLength={3000} value={comment} onChange={e=>setComment(e.target.value)}/>
          </label>
          <button type="submit" disabled={!comment.trim()||busy}>
            {busy?'Guardando…':progress==='100'?'Completar acción':'Guardar avance'}
          </button>
        </form>}
        <h3>Historial</h3>
        {!detail.entries.length&&<p>Sin avances registrados.</p>}
        {detail.entries.map((entry,index)=><article key={index}>
          <small>{new Date(entry.recordedAt).toLocaleString('es-CL',{timeZone:'America/Santiago'})} · {entry.progress} %
            {entry.visitId && ' · Visita #'+entry.visitId}</small>
          <p>{entry.comment}</p>
        </article>)}
      </>}
    </section>
  </div>,document.body)
}
