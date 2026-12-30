import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { AccountKey } from './accountKey'
import { InteractionStatus } from '@azure/msal-browser'
import { MsalProvider, useMsal } from '@azure/msal-react'
import { apiScope, entraConfigured, msal } from './authConfig'
import { actorApi, authApi, ApiError, apiErrorMessage, configureApiAuth, setDemoRole } from './api'

type Actor={id:number;name:string;roles:string[]}
type Session={actor:Actor|null;loading:boolean;expired:boolean;expire:()=>void;setActor:(actor:Actor|null)=>void}
const SessionContext=createContext<Session>({actor:null,loading:false,expired:false,expire:()=>undefined,setActor:()=>undefined})
export const useManualSession = () => useContext(SessionContext).actor

function SessionProvider({children}:{children:React.ReactNode}){
  const [actor,storeActor]=useState<Actor|null>(null),[loading,setLoading]=useState(entraConfigured)
  const [expired,setExpired]=useState(false)
  const expire=useCallback(()=>setExpired(true),[])
  const setActor=useCallback((value:Actor|null)=>{storeActor(value);setExpired(false)},[])
  const {accounts} = useMsal()
  const hasAccount = Boolean(accounts[0])
  const [attempt, setAttempt] = useState(0)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    if (!entraConfigured || hasAccount) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setFailure('')
    actorApi.me().then(value => {
      if (!Number.isSafeInteger(value?.id) || typeof value.name !== 'string' || !Array.isArray(value.roles))
        throw new Error('Invalid actor response')
      if (active) setActor(value)
    }).catch(error => {
      if (!active) return
      setActor(null)
      if (!(error instanceof ApiError && error.status === 401)) setFailure(apiErrorMessage(error))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt, hasAccount, setActor])
  if (!hasAccount && failure) return <main role="alert">
    No se pudo comprobar tu sesión. {failure} <button onClick={() => {
      setFailure('')
      setLoading(true)
      setAttempt(value => value + 1)
    }}>Reintentar</button>
  </main>
  return <SessionContext.Provider value={{actor,loading,setActor,expired,expire}}>{children}</SessionContext.Provider>
}
export function AuthenticationProvider({children}:{children:React.ReactNode}){if(!entraConfigured)return children;const content=<SessionProvider>{children}</SessionProvider>;return msal?<MsalProvider instance={msal}>{content}</MsalProvider>:content}

function LoginScreen() {
  const [showPassword, setShowPassword] = useState(false)
  const {instance,accounts,inProgress}=useMsal(),{setActor,expired}=useContext(SessionContext)
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[newPassword,setNewPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[changeRequired,setChangeRequired]=useState(false),[error,setError]=useState(''),[manualBusy,setManualBusy]=useState(false)
  if(accounts[0])return null
  const submit=async(event:React.FormEvent)=>{event.preventDefault();setError('');setManualBusy(true);try{setActor(changeRequired?await authApi.changeInitialPassword(email,password,newPassword,confirmation):await authApi.login(email,password))}catch(reason){if(reason instanceof ApiError&&reason.code==='password_change_required'){setChangeRequired(true);setError('Define una contraseña definitiva para continuar.')}else setError(apiErrorMessage(reason))}finally{setManualBusy(false)}}
  return <main className="login-page">
    <section className="login-brand-panel" aria-label="Portal de Oportunidades">
      <img src="/its-solutions-logo.png" alt="IT Solutions" />
      <h1>Portal de Oportunidades</h1>
      <p>Planifica visitas, registra oportunidades y sigue el avance de cada negocio.</p>
    </section>
    <section className="login-access-panel"><div className="login-card">
      <h2>{expired?'Tu sesión venció':'Ingresa al portal'}</h2>
      <p>{expired?'Vuelve a ingresar con la misma cuenta para continuar donde quedaste.':'Usa tu cuenta corporativa o las credenciales del Portal de Cotizaciones.'}</p>
      <form className="manual-login" onSubmit={submit}>
        <label>Correo<input type="email" autoFocus={expired} autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <label>{changeRequired?'Contraseña temporal':'Contraseña'}<span className="password-field">
          <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/>
          <button type="button" onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </span></label>
        {changeRequired&&<><label>Nueva contraseña<input type="password" minLength={12} autoComplete="new-password" required value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><label>Confirmar nueva contraseña<input type="password" minLength={12} autoComplete="new-password" required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label></>}
        {error&&<div className="login-error" role="alert">{error}</div>}
        <button type="submit" disabled={manualBusy}>{manualBusy?'Validando…':changeRequired?'Cambiar contraseña e ingresar':'Ingresar con correo y contraseña'}</button>
      </form>
      <div className="login-divider"><span>o</span></div>
      <button className="microsoft-login" disabled={inProgress!==InteractionStatus.None} onClick={()=>instance.loginRedirect({scopes:[apiScope!]})}><span className="microsoft-mark" aria-hidden="true"><i/><i/><i/><i/></span>{inProgress!==InteractionStatus.None?'Iniciando sesión…':'Ingresar con Microsoft'}</button>
      <small>Acceso exclusivo para usuarios autorizados.</small>
    </div></section>
  </main>
}
export function AuthenticationGate({children}:{children:React.ReactNode}){if(!entraConfigured)return children;return <Gate>{children}</Gate>}
function Gate({children}:{children:React.ReactNode}){
  const {accounts}=useMsal(),{actor,loading,expired}=useContext(SessionContext)
  if(loading)return <p role="status">Comprobando tu sesión…</p>
  if(!accounts[0]&&!actor)return <LoginScreen/>
  const reauthenticate=expired&&!accounts[0]
  return <>
    <div inert={reauthenticate||undefined}>{children}</div>
    {reauthenticate&&<div className="session-renewal" role="dialog" aria-modal="true" aria-label="Renovar sesión"><LoginScreen/></div>}
  </>
}
function EntraAccountBoundary({children}:{children:React.ReactNode}){const {accounts}=useMsal(),{actor}=useContext(SessionContext),account=accounts[0];const key=account?JSON.stringify([account.homeAccountId,account.tenantId,account.localAccountId]):actor?`manual-${actor.id}`:'signed-out';return <AccountKey.Provider key={key} value={key}>{children}</AccountKey.Provider>}
export function AccountBoundary({children}:{children:React.ReactNode}){return entraConfigured?<EntraAccountBoundary>{children}</EntraAccountBoundary>:children}

function EntraStatus({onRole}:{onRole:(role:string)=>void}) {
  const {instance,accounts}=useMsal(),{actor,setActor,expire}=useContext(SessionContext),account=accounts[0]
  const [roleError, setRoleError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(()=>{
    if(!account){
      configureApiAuth(null,actor?()=>expire():null)
      onRole(actor?.roles[0]??'')
      return ()=>configureApiAuth(null)
    }
    onRole('')
    let current = true
    let revision = 0
    let busy = false
    setRoleError('')
    const refresh = async () => {
      if (busy) return
      busy = true
      const requested = ++revision
      try {
        const value = await actorApi.me()
        if (!Array.isArray(value?.roles) || typeof value.roles[0] !== 'string') throw new Error('Invalid role')
        if (current && requested === revision) {
          onRole(value.roles[0])
          setRoleError('')
        }
      } catch (error) {
        if (current && requested === revision) {
          onRole('')
          setRoleError(apiErrorMessage(error))
        }
      } finally { busy = false }
    }
    configureApiAuth(async()=>{const result=await instance.acquireTokenSilent({account,scopes:[apiScope!]});return result.accessToken},()=>{
      revision++
      onRole('')
      setRoleError('Tu sesión ha expirado. Vuelve a ingresar.')
    },refresh)
    void refresh()
    return()=>{current=false;configureApiAuth(null)}
  },[account,actor,expire,instance,onRole,attempt])
  if(!account&&actor){const initials=actor.name.split(' ').map(x=>x[0]).slice(0,2).join('');return <button className="profile sign-in" onClick={async()=>{await authApi.logout();setActor(null);onRole('')}}><b>{initials}</b><div><strong>{actor.name}</strong><small>Cerrar sesión</small></div></button>}
  return <>{roleError && <span role="alert">{roleError} <button onClick={() => setAttempt(n => n + 1)}>Reintentar</button></span>}
    <button className="profile sign-in" onClick={()=>instance.logoutRedirect()}><b>{account?.name?.split(' ').map(x=>x[0]).slice(0,2).join('')}</b><div><strong>{account?.name}</strong><small>Cerrar sesión</small></div></button></>
}
function DemoStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return <div className="profile demo-profile"><b>DM</b><div><strong>Modo demostración</strong><select value={role} onChange={e=>{setDemoRole(e.target.value);onRole(e.target.value)}}><option value="Seller">Vendedor</option><option value="CommercialManager">Gerente comercial</option><option value="Board">Directorio</option><option value="Administrator">Administrador</option></select></div></div>}
export function AuthStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return entraConfigured?<EntraStatus onRole={onRole}/>:<DemoStatus role={role} onRole={onRole}/>}
