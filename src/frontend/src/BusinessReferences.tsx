import {useState} from 'react'
import {planApi,apiErrorMessage} from './api'

export default function BusinessReferences({id}:{id:number}){
  const [data,setData]=useState<Awaited<ReturnType<typeof planApi.references>>>()
  const [error,setError]=useState('')
  const [index,setIndex]=useState(0)
  const [query,search]=useState('')
  async function load(){
    setError('')
    try{setData(await planApi.references(id))}
    catch(e){setError(apiErrorMessage(e))}
  }
  const sheet=data?.[index]
  const rows=sheet?.rows.filter(row=>row.join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  return <details onToggle={e=>{if(e.currentTarget.open&&!data)void load()}}>
    <summary>Consultar plantas, contactos y aplicaciones</summary>
    {error&&<p role="alert">{error} <button type="button" onClick={load}>Reintentar</button></p>}
    {!data&&!error&&<p role="status">Cargando referencias…</p>}
    {data&&sheet&&<div>
      <div className="plan-switch">{data.map((tab,i)=><button type="button" key={tab.name}
        aria-pressed={index===i} onClick={()=>{setIndex(i);search('')}}>{tab.name} ({tab.rows.length})</button>)}</div>
      <label>Buscar en {sheet.name}<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
      <div className="import-preview" tabIndex={0}>
        <table><thead><tr>{sheet.headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows?.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>
          {/^https?:\/\/\S+$/i.test(v)?<a href={v} target="_blank" rel="noopener noreferrer">Abrir fuente</a>:v}
        </td>)}</tr>)}</tbody></table>
        {!rows?.length&&<p>Sin resultados.</p>}
      </div>
      {sheet.notes.map((text,i)=><p key={i}>{text}</p>)}
    </div>}
  </details>
}
