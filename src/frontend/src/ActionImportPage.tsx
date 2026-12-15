import {useState} from 'react'
import {apiErrorMessage,planApi,type ImportPreview,type ImportResult} from './api'
import './ActionImportPage.css'

type Props={done:(result:ImportResult)=>void;cancel:()=>void}
const date=(value:string)=>value?.split('-').reverse().join('/')

export default function ActionImportPage({done,cancel}:Props){
  const [file,choose]=useState<File>()
  const [preview,show]=useState<ImportPreview>()
  const [busy,setBusy]=useState(false)
  const [error,report]=useState('')
  async function download(pilot?:boolean){
    setBusy(true)
    report('')
    try{
      const blob=await (pilot===undefined?planApi.businessTemplate():planApi.workbook(pilot))
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob)
      link.download=pilot===undefined?'Plan de Negocios Zona Sur.xlsx':pilot?'Zona-Sur-2027.xlsx':'Plantilla-plan.xlsx'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    }catch(e){report(apiErrorMessage(e))}
    finally{setBusy(false)}
  }
  async function submit(token?:string,source=file){
    if(!source||busy)return
    setBusy(true)
    report('')
    try{
      const result=await planApi.importFile(source,token)
      if('id' in result)done(result)
      else show(result)
    }catch(e){show(undefined);report(apiErrorMessage(e))}
    finally{setBusy(false)}
  }
  return <section className="commercial-plans action-import">
    <header><h2>Importar plan de acción</h2>
      <button disabled={busy} onClick={cancel}>Volver a planes</button></header>
    <article>
      <h3>1. Plan de negocios</h3>
      <p>Adjunta directamente tu archivo Plan de Negocios Zona Sur.xlsx. Escribe una idea por fila desde A1 en Ideas. Conserva las hojas Plantas, Contactos y Aplicaciones por marca.</p>
      <div className="plan-switch">
        <button disabled={busy} onClick={()=>download()}>Descargar plantilla de negocios</button>
        <button disabled={busy} onClick={()=>download(false)}>Plantilla con plazos y vendedores</button>
        <button disabled={busy} onClick={()=>download(true)}>Piloto SMART de 28 acciones</button>
      </div>
    </article>
    <article>
      <h3>2. Revisa la carga</h3>
      <p>Selecciona un archivo .xlsx de hasta 2 MB con un máximo de 500 acciones. La validación no guarda cambios.</p>
      <label>Archivo Excel<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{
        const selected=e.target.files?.[0]
        choose(selected);show(undefined);report('')
        if(selected)void submit(undefined,selected)
      }}/></label>
      <button disabled={busy||!file} onClick={()=>submit()}>Validar y previsualizar</button>
      {busy&&<p role="status">Procesando…</p>}
      {error&&<p role="alert">{error}</p>}
    </article>
    {preview&&<article>
      <header><h3>3. {preview.name}</h3><strong>{preview.code} · {preview.zone}</strong></header>
      <p>{preview.objective}</p>
      {preview.references&&<p>{preview.references.map(r=>r.name+' ('+r.count+')').join(' · ')}</p>}
      <p>Indicador · {preview.indicator}</p>
      <p>{date(preview.start)} – {date(preview.end)} · {new Set(preview.rows.map(r=>r.initiative.toLowerCase())).size} iniciativas · {preview.rows.length} acciones</p>
      {preview.errors.length>0&&<div role="alert"><strong>Corrige el Excel y vuelve a cargarlo</strong>
        <ul>{preview.errors.map((text,i)=><li key={i}>{text}</li>)}</ul></div>}
      {preview.warnings.map(text=><p className="import-warning" key={text}>{text}</p>)}
      {preview.existingId&&<p role="status">Este archivo ya se importó como plan #{preview.existingId}. Se conserva la versión del portal.</p>}
      <div className="import-preview" tabIndex={0}>
        <table><thead><tr><th>Fila</th><th>Iniciativa y acción</th><th>Resultado esperado</th>
          <th>Vencimiento</th><th>Responsables</th><th>Cliente, planta y marca</th></tr></thead>
          <tbody>{preview.rows.map(r=><tr key={r.line}>
            <td>{preview.references?Number(r.code.split('-')[1]):r.line}<small>{r.code}</small></td>
            <td><small>{r.initiative}</small><strong>{r.title}</strong><small>{r.visit?'Requiere visita':'Oficina'}</small></td>
            <td>{r.deliverable}</td><td>{date(r.due)}<small>{r.priority}</small></td>
            <td>{r.sellers.join(', ')||'Sin asignar'}</td>
            <td>{[r.client,r.plant,r.brand].filter(Boolean).join(' · ')||'General'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {preview.token&&!preview.existingId&&!preview.errors.length&&<header>
        <p>El borrador será privado hasta que lo publiques.</p>
        <button disabled={busy} onClick={()=>submit(preview.token!)}>Crear borrador</button>
      </header>}
    </article>}
  </section>
}
