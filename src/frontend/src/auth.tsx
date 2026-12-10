import { Fragment, useEffect } from 'react'
import { InteractionStatus } from '@azure/msal-browser'
import { MsalProvider, useMsal } from '@azure/msal-react'
import { apiScope, entraConfigured, msal } from './authConfig'
import { actorApi, configureApiAuth, setDemoRole } from './api'

export function AuthenticationProvider({children}:{children:React.ReactNode}){return msal?<MsalProvider instance={msal}>{children}</MsalProvider>:children}
function EntraAccountBoundary({children}:{children:React.ReactNode}) {
  const {accounts}=useMsal()
  const account=accounts[0]
  // A new account starts at Inicio with no permissions or previous account data.
  return <Fragment key={account ? JSON.stringify([account.homeAccountId, account.tenantId, account.localAccountId]) : 'signed-out'}>{children}</Fragment>
}
export function AccountBoundary({children}:{children:React.ReactNode}) {
  return entraConfigured ? <EntraAccountBoundary>{children}</EntraAccountBoundary> : children
}
function EntraStatus({onRole}:{onRole:(role:string)=>void}) {
  const {instance,accounts,inProgress}=useMsal()
  const account=accounts[0]
  useEffect(()=>{
    onRole('')
    if(!account){configureApiAuth(null);return}
    let roleLookup:Promise<string>|null=null
    const refreshRole=async()=>{
      if(roleLookup)return
      const pending=actorApi.me().then(actor=>actor.roles[0]??'').catch(()=>'')
      roleLookup=pending
      const role=await pending
      if(roleLookup!==pending)return
      roleLookup=null
      onRole(role)
    }
    configureApiAuth(async()=>{
      const result=await instance.acquireTokenSilent({account,scopes:[apiScope!]})
      return result.accessToken
    },()=>{
      roleLookup=null
      onRole('')
    },refreshRole)
    void refreshRole()
    return ()=>{roleLookup=null;configureApiAuth(null)}
  },[account,instance,onRole])
  if(!account)return <button className="profile sign-in" disabled={inProgress!==InteractionStatus.None} onClick={()=>instance.loginRedirect({scopes:[apiScope!]})}><b>↗</b><div><strong>Iniciar sesión</strong><small>Microsoft Entra ID</small></div></button>
  return <button className="profile sign-in" onClick={()=>instance.logoutRedirect()}><b>{account.name?.split(' ').map(x=>x[0]).slice(0,2).join('')}</b><div><strong>{account.name}</strong><small>Cerrar sesión</small></div></button>
}
function DemoStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return <div className="profile demo-profile"><b>DM</b><div><strong>Modo demostración</strong><select value={role} onChange={e=>{setDemoRole(e.target.value);onRole(e.target.value)}}><option value="Seller">Vendedor</option><option value="CommercialManager">Gerente comercial</option><option value="Board">Directorio</option><option value="Administrator">Administrador</option></select></div></div>}
export function AuthStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return entraConfigured?<EntraStatus onRole={onRole}/>:<DemoStatus role={role} onRole={onRole}/>}

