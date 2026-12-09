export type Contact = { id:number; fullName:string; position?:string; email?:string; phone?:string; isActive:boolean }
export type Client = { id:number; taxId:string; businessName:string; tradeName?:string; industry?:string; address?:string; isActive:boolean; contacts:Contact[] }
export type ClientInput = Omit<Client, 'id'|'isActive'|'contacts'> & { ownerSellerId?:number }
export type VisitTaskInput = { title:string; dueAt?:string|null }
export type VisitInput = { clientId:number; contactId?:number|null; sellerId:number; startsAt:string; endsAt:string; location:string; objective:string; plannedActivities:string; tasks:VisitTaskInput[] }
export type Visit = VisitInput & { id:number; status:number|string; client?:Client; contact?:Contact; tasks?:Array<VisitTaskInput & {id:number}> }
export type Notification = { id:number; type:string; title:string; message:string; link?:string; readAt?:string|null; createdAt:string }

const base = import.meta.env.VITE_API_URL || '/api'
let accessTokenProvider:(()=>Promise<string|null>)|null=null
let demoRole='Seller'
export const configureApiAuth=(provider:(()=>Promise<string|null>)|null)=>{accessTokenProvider=provider}
export const setDemoRole=(role:string)=>{demoRole=role}
async function request<T>(path:string, init?:RequestInit):Promise<T> {
  const token=accessTokenProvider?await accessTokenProvider():null
  const response = await fetch(`${base}${path}`, { ...init, headers:{'Content-Type':'application/json', ...(token?{Authorization:`Bearer ${token}`}:{'X-Demo-Role':demoRole}), ...init?.headers} })
  if (!response.ok) throw new Error(await response.text() || 'No fue posible completar la operación.')
  return response.status === 204 ? undefined as T : response.json()
}
export const clientApi = {
  list: (search='') => request<Client[]>(`/clientes?search=${encodeURIComponent(search)}`),
  create: (data:ClientInput) => request<Client>('/clientes', {method:'POST', body:JSON.stringify(data)}),
  update: (id:number,data:ClientInput) => request<Client>(`/clientes/${id}`, {method:'PUT',body:JSON.stringify(data)}),
  deactivate: (id:number) => request<void>(`/clientes/${id}`, {method:'DELETE'}),
  addContact: (id:number,data:Omit<Contact,'id'|'isActive'>) => request<Contact>(`/clientes/${id}/contactos`,{method:'POST',body:JSON.stringify(data)}),
}
export const visitApi = {
  list: (status?:number) => request<Visit[]>(`/visitas${status===undefined?'':`?status=${status}`}`),
  create: (data:VisitInput) => request<Visit>('/visitas',{method:'POST',body:JSON.stringify(data)}),
  update: (id:number,data:VisitInput) => request<Visit>(`/visitas/${id}`,{method:'PUT',body:JSON.stringify(data)}),
  send: (id:number) => request<Visit>(`/visitas/${id}/enviar`,{method:'POST'}),
  remove: (id:number) => request<void>(`/visitas/${id}`,{method:'DELETE'}),
  approve: (id:number,tasks:Array<{title:string;assigneeId:number;dueAt?:string|null}>) => request<Visit>(`/visitas/${id}/aprobar`,{method:'POST',body:JSON.stringify({managerId:2,additionalTasks:tasks})}),
  requestChanges: (id:number,reason:string) => request<Visit>(`/visitas/${id}/solicitar-correccion`,{method:'POST',body:JSON.stringify({managerId:2,reason})}),
  reject: (id:number,reason:string) => request<Visit>(`/visitas/${id}/rechazar`,{method:'POST',body:JSON.stringify({managerId:2,reason})}),
}
export const notificationApi = { list:()=>request<Notification[]>('/notificaciones'), markRead:(id:number)=>request<void>(`/notificaciones/${id}/leer`,{method:'POST'}) }
