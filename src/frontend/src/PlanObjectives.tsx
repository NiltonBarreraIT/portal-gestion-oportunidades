import { useEffect, useState } from "react";
import { apiErrorMessage, planApi, type ObjectiveExpectation, type UserPlanObjectives } from "./api";

const year = 2027;

const lines = (text: string) => text.split(/\r?\n/)
  .map(line => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")).filter(Boolean);
const blankObjective = (): ObjectiveExpectation => ({ objective: "", indicator: "", target: "", due: null });
const deadline = new Intl.DateTimeFormat("es-CL", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

function ObjectivePanels({ data }: { data: Pick<UserPlanObjectives, "strategies" | "metrics" | "expectations"> }) {
  const defined = data.expectations ?? [];
  const strategies = lines(data.strategies);
  const metrics = lines(data.metrics);
  const objectives = defined.length ? defined.map(row => row.objective) : strategies;
  const measured = defined.filter(row => row.indicator || row.target || row.due);

  return <>
    <div className="personal-objectives-grid">
      <section>
        <h3>Estrategias clave y objetivos</h3>
        {objectives.length
          ? <ol>{objectives.map((objective, index) => <li key={index}>{objective}</li>)}</ol>
          : <p>Aún no tienes objetivos registrados.</p>}
      </section>
      <section>
        <h3>Cómo se medirá mi desempeño</h3>
        {defined.length ? (
          measured.length ? <ul>{measured.map((row, index) => (
            <li key={index}>
              <strong>{row.objective}</strong>
              {row.indicator && <div>{row.indicator}</div>}
              {(row.target || row.due) && <small>
                {row.target && <span>Meta: {row.target}</span>}
                {row.due && <span>Plazo: <time dateTime={row.due}>{deadline.format(new Date(row.due + "T00:00:00Z"))}</time></span>}
              </small>}
            </li>
          ))}</ul> : <p>Aún no se han definido indicadores, metas ni plazos.</p>
        ) : metrics.length
          ? <ul>{metrics.map((metric, index) => <li key={index}>{metric}</li>)}</ul>
          : <p>Aún no tienes métricas registradas.</p>}
      </section>
    </div>
    {defined.length > 0 && (strategies.length > 0 || metrics.length > 0) && (
      <details className="objective-reference">
        <summary>Estrategias y métricas de referencia</summary>
        {strategies.length > 0 && <ul>{strategies.map((item, index) => <li key={index}>{item}</li>)}</ul>}
        {metrics.length > 0 && <ul>{metrics.map((item, index) => <li key={index}>{item}</li>)}</ul>}
      </details>
    )}
  </>;
}

export function PersonalObjectives() {
  const [data,setData] = useState<Pick<UserPlanObjectives,"strategies"|"metrics"|"expectations">>();
  const [error,setError] = useState("");
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    let active = true;
    planApi.myObjectives(year).then(result=>{if(active)setData(result)})
      .catch(failure=>{if(active)setError(apiErrorMessage(failure))});
    return ()=>{active=false};
  },[retry]);
  return <article className="annual-objectives" aria-label={`Mis objetivos ${year}`}>
    <h2>Mis objetivos {year}</h2>
    {error ? <p role="alert">{error} <button onClick={()=>{setError("");setRetry(n=>n+1)}}>Reintentar</button></p>
      : data ? <ObjectivePanels data={data}/> : <p role="status">Cargando objetivos…</p>}
  </article>;
}

function ObjectivesRow({ user, visible }: { user: UserPlanObjectives; visible: boolean }) {
  const [saved, setSaved] = useState(() => ({ ...user, expectations: user.expectations ?? [] }));
  const [strategies, setStrategies] = useState(user.strategies);
  const [metrics, setMetrics] = useState(user.metrics);
  const [expectations, setExpectations] = useState(saved.expectations);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const dirty = strategies !== saved.strategies || metrics !== saved.metrics || expectations !== saved.expectations;

  const canSave = !busy && dirty && expectations.every(row => row.objective.trim());

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setStatus("");
    setError("");
    const updated = { ...saved, strategies, metrics, expectations };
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

  function updateObjective(index: number, values: Partial<ObjectiveExpectation>) {
    setExpectations(current => current.map((row, i) => i === index ? { ...row, ...values } : row));
  }

  return <><tr hidden={!visible}>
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
      <button type="button" disabled={!canSave} onClick={()=>void save()}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {error && <small role="alert">{error}</small>}
      {dirty && !error && !busy && <small>Cambios pendientes</small>}
      {!dirty && status && <small role="status">{status}</small>}
    </td>
  </tr>
  <tr hidden={!visible}>
    <td colSpan={4}>
      <details className="objective-editor">
        <summary>Objetivos, medición y plazos de {user.displayName}</summary>
        {expectations.map((row, index) => (
          <fieldset key={index} disabled={busy}>
            <legend>Objetivo {index + 1}</legend>
            <label>Objetivo<input value={row.objective} maxLength={1000}
              onChange={event => updateObjective(index, { objective: event.target.value })}/></label>
            <label>Cómo se mide<input value={row.indicator} maxLength={1000}
              onChange={event => updateObjective(index, { indicator: event.target.value })}/></label>
            <label>Meta<input value={row.target} maxLength={500}
              onChange={event => updateObjective(index, { target: event.target.value })}/></label>
            <label>Plazo<input type="date" value={row.due ?? ""}
              onChange={event => updateObjective(index, { due: event.target.value || null })}/></label>
            <button type="button" onClick={() => setExpectations(current => current.filter((_, i) => i !== index))}>Quitar objetivo</button>
          </fieldset>
        ))}
        {expectations.length < 50 && <button type="button" disabled={busy}
          onClick={() => setExpectations(current => [...current, blankObjective()])}>Agregar objetivo</button>}
        {!expectations.length && lines(strategies).length > 0 && <button type="button" disabled={busy}
          onClick={() => setExpectations(lines(strategies).slice(0, 50).map(objective => ({ ...blankObjective(), objective })))}>
          Copiar objetivos registrados
        </button>}
        <button type="button" disabled={!canSave} onClick={() => void save()}>Guardar objetivos</button>
      </details>
    </td>
  </tr></>;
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
