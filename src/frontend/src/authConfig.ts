import { PublicClientApplication } from '@azure/msal-browser'

const clientId=import.meta.env.VITE_ENTRA_CLIENT_ID as string|undefined
const tenantId=import.meta.env.VITE_ENTRA_TENANT_ID as string|undefined
export const apiScope=import.meta.env.VITE_ENTRA_API_SCOPE as string|undefined
export const entraConfigured=Boolean(clientId&&tenantId&&apiScope)
export const msal=entraConfigured?new PublicClientApplication({auth:{clientId:clientId!,authority:`https://login.microsoftonline.com/${tenantId}`,redirectUri:window.location.origin},cache:{cacheLocation:'sessionStorage'}}):null
export async function initializeAuthentication(){if(msal){await msal.initialize();await msal.handleRedirectPromise()}}
