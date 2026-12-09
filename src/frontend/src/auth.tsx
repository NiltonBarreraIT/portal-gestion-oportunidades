import { useEffect } from 'react'
import { PublicClientApplication, InteractionStatus } from '@azure/msal-browser'
import { MsalProvider, useMsal } from '@azure/msal-react'
import { configureApiAuth, setDemoRole } from './api'

const clientId=import.meta.env.VITE_ENTRA_CLIENT_ID as string|undefined
const tenantId=import.meta.env.VITE_ENTRA_TENANT_ID as string|undefined
const apiScope=import.meta.env.VITE_ENTRA_API_SCOPE as string|undefined
export const entraConfigured=Boolean(clientId&&tenantId&&apiScope)
export const msal=entraConfigured?new PublicClientApplication({auth:{clientId:clientId!,authority:`https://login.microsoftonline.com/${tenantId}`,redirectUri:window.location.origin},cache:{cacheLocation:'sessionStorage'}}):null
export async function initializeAuthentication(){if(msal){await msal.initialize();await msal.handleRedirectPromise()}}
export function AuthenticationProvider({children}:{children:React.ReactNode}){return msal?<MsalProvider instance={msal}>{children}</MsalProvider>:children}
function EntraStatus({onRole}:{onRole:(role:string)=>void}){const {instance,accounts,inProgress}=useMsal();const account=accounts[0];useEffect(()=>{if(!account){configureApiAuth(null);return}const roles=((account.idTokenClaims?.roles as string[]|undefined)||[]);onRole(roles[0]||'Seller');configureApiAuth(async()=>{const result=await instance.acquireTokenSilent({account,scopes:[apiScope!]});return result.accessToken});return()=>configureApiAuth(null)},[account,instance,onRole]);if(!account)return <button className="profile sign-in" disabled={inProgress!==InteractionStatus.None} onClick={()=>instance.loginRedirect({scopes:[apiScope!]})}><b>↗</b><div><strong>Iniciar sesión</strong><small>Microsoft Entra ID</small></div></button>;return <button className="profile sign-in" onClick={()=>instance.logoutRedirect()}><b>{account.name?.split(' ').map(x=>x[0]).slice(0,2).join('')}</b><div><strong>{account.name}</strong><small>Cerrar sesión</small></div></button>}
function DemoStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return <div className="profile demo-profile"><b>DM</b><div><strong>Modo demostración</strong><select value={role} onChange={e=>{setDemoRole(e.target.value);onRole(e.target.value)}}><option value="Seller">Vendedor</option><option value="CommercialManager">Gerente comercial</option><option value="Administrator">Administrador</option></select></div></div>}
export function AuthStatus({role,onRole}:{role:string;onRole:(role:string)=>void}){return entraConfigured?<EntraStatus onRole={onRole}/>:<DemoStatus role={role} onRole={onRole}/>}

