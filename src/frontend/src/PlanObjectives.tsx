import { useEffect, useState } from "react";
import { apiErrorMessage, planApi, type UserPlanObjectives } from "./api";

const year = 2027;

function AnnualList({text, ordered, empty}: {text:string; ordered?:boolean; empty:string}) {
  const items = text.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")).filter(Boolean);
  const List = ordered ? "ol" : "ul";
  return items.length ? <List>{items.map((item,index)=><li key={index}>{item}</li>)}</List> : <p>{empty}</p>;
}

export function PersonalObjectives() {
  const [data,setData] = useState<Pick<UserPlanObjectives,"strategies"|"metrics">>();
  const [error,setError] = useState("");
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    let active = true;
    planApi.myObjectives(year).then(result=>{if(active)setData(result)})
      .catch(failure=>{if(active)setError(apiErrorMessage(failure))});
    return ()=>{active=false};
  },[retry]);
  return <article className="annual-objectives" aria-label="Mis objetivos 2027">
    <h2>Mis objetivos 2027</h2>
    {error ? <p role="alert">{error} <button onClick={()=>{setError("");setRetry(n=>n+1)}}>Reintentar</button></p>
      : data ? <div className="personal-objectives-grid">
        <section><h3>Estrategias clave y objetivos</h3><AnnualList ordered text={data.strategies} empty="Aún no tienes estrategias u objetivos registrados."/></section>
        <section><h3>Cómo se medirá mi desempeño</h3><AnnualList text={data.metrics} empty="Aún no tienes métricas registradas."/></section>
      </div> : <p role="status">Cargando objetivos…</p>}
  </article>;
}

function ObjectivesRow({ user, visible }: { user: UserPlanObjectives; visible: boolean }) {
  const [saved, setSaved] = useState(user);
  const [strategies, setStrategies] = useState(user.strategies);
  const [metrics, setMetrics] = useState(user.metrics);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const dirty = strategies !== saved.strategies || metrics !== saved.metrics;

  async function save() {
    if (busy || !dirty) return;
    setBusy(true);
    setStatus("");
    setError("");
    const updated = { ...saved, strategies, metrics };
    try {
      const result = await planApi.saveObjectives(year, updated);
      setSaved({ ...updated, version: result.version });
      setStatus("Guardado.");
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <tr hidden={!visible}>
    <th scope="row">{user.displayName}{user.role && <small>{user.role}</small>}</th>
    <td>
      <textarea aria-label={`Estrategias claves y objetivos de ${user.displayName}`} rows={4}
        maxLength={8000} value={strategies} onChange={event=>setStrategies(event.target.value)}/>
    </td>
    <td>
      <textarea aria-label={`Métricas ${year} de ${user.displayName}`} rows={4}
        maxLength={8000} value={metrics} onChange={event=>setMetrics(event.target.value)}/>
    </td>
    <td>
      <button type="button" disabled={busy || !dirty} onClick={()=>void save()}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {error && <small role="alert">{error}</small>}
      {dirty && !error && !busy && <small>Cambios pendientes</small>}
      {!dirty && status && <small role="status">{status}</small>}
    </td>
  </tr>;
}

export default function PlanObjectives() {
  const [rows, setRows] = useState<UserPlanObjectives[]>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  useEffect(()=>{
    let current = true;
    planApi.objectives(year).then(users=>{if(current)setRows(users)})
      .catch(failure=>{if(current)setError(apiErrorMessage(failure))});
    return ()=>{current=false};
  },[retry]);

  if (error) return <p role="alert">{error} <button type="button" onClick={()=>{
    setError("");setRetry(value=>value+1);
  }}>Reintentar</button></p>;
  if (!rows) return <p role="status">Cargando usuarios…</p>;
  if (!rows.length) return <p>No hay usuarios activos en el directorio.</p>;
  const query = search.trim().toLocaleLowerCase("es-CL");
  const matches = (user:UserPlanObjectives) => user.displayName.toLocaleLowerCase("es-CL").includes(query);

  return <article className="plan-objectives">
    <header>
      <h3>Estrategias y métricas {year}</h3>
      <label>Buscar usuario<input value={search} onChange={event=>setSearch(event.target.value)}/></label>
    </header>
    <p>Escribe los objetivos y métricas de cada usuario. Puedes usar una línea por objetivo o métrica.</p>
    {!rows.some(matches) && <p role="status">No se encontraron usuarios.</p>}
    <div className="plan-objectives-scroll">
      <table>
        <thead><tr><th scope="col">Usuario</th><th scope="col">Estrategias claves y objetivos</th>
          <th scope="col">Métricas {year}</th><th scope="col">Guardar cambios</th></tr></thead>
        <tbody>{rows.map(user=><ObjectivesRow key={user.id} user={user} visible={matches(user)}/>)}</tbody>
      </table>
    </div>
  </article>;
}
