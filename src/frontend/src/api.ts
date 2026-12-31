export type HomeRow = { id:number; client:string; title:string; date:string|null; seller?:string|null; taskId?:number|null; visitStatus?:number|string|null; planName?:string|null; priority?:string|null; progress?:number|null; overdue?:boolean }
export type PendingTask = {
  contactName?: string | null; contactPosition?: string | null; version?: number | null;
  quotes?: { opportunityId: number; number: string | null; title: string }[];
 id:number; visitId:number|null; title:string; original?:string|null; client:string; assignee:string|null; dueAt:string|null; overdue:boolean; inProgress:boolean;planName?:string|null;priority?:string|null;progress?:number|null }
export const reviewLabels={open:'Pendiente',review:'En revisión',returned:'Devuelta',approved:'Cumplida',cancelled:'Anulada'}
export type ReviewState=keyof typeof reviewLabels
export type Decision='approve'|'return'|'cancel'
export type PlanOpportunity={
  id:number;title:string;estimatedAmount:number|null;quoteRequestId:number|null;quoteStatus:string|null;quoteNumber?:string|null
}
export type DashboardRow={
  client?:string|null; clientId?:number|null; publishedAt?:string|null; relatedVisits?:number[]
  opportunities?:PlanOpportunity[]
  id:number;planId:number;plan:string;zone:string;initiativeId:number;initiative:string;horizonDays?:30|60|90
  sellerId:number;seller:string;title:string;due:string;progress:number;state:ReviewState;overdue:boolean;visits:number[]
}
export type AssignmentDetail = {
  state?:ReviewState;revision?:number;canReview?:boolean
  title:string; planName:string; initiative:string; deliverable:string; requiresVisit:boolean; progress:number
  client?:string; plant?:string; brand?:string; due?:string; priority?:string; assignee?:string
  entries:{progress:number;comment:string;recordedAt:string;visitId?:number|null;actor?:string;state?:ReviewState;previousState?:ReviewState}[]
}
export type TaskList = { total:number; page:number; size:number; rows:PendingTask[] }
export const taskApi = {
  schedule: (visitId: number, taskId: number, input: { result: string; nextAction: string; dueAt: string; version: number }) =>
    request<{ id: number; version: number; dueAt: string }>(`/visitas/${visitId}/tareas/${taskId}/seguimiento`, {
      method: "POST", body: JSON.stringify(input)
    }),
  decide:(id:number,decision:Decision,revision:number,comment:string)=>request<void>('/tareas/planes/'+id+'/revision',{
    method:'POST',body:JSON.stringify({decision,revision,comment})
  }),
  detail:(id:number)=>request<AssignmentDetail>('/tareas/planes/'+id),
  update:(id:number,progress:number,comment:string)=>request<void>('/tareas/planes/'+id,{method:'POST',body:JSON.stringify({progress,comment})}),
  list: (filter:'all'|'overdue'|'progress'|'followup'|'plans', page:number, signal:AbortSignal) =>
    request<TaskList>(`/tareas?filter=${filter}&page=${page}`,{signal})
}
export type HomeGroup = { key:'correct'|'review'|'reports'|'tasks'|'plans'|'agenda'|'errors'|'done'|'created'; total:number; previous?:number|null; page:number; size?:number; rows:HomeRow[] }
export type HomeData = { groups:HomeGroup[]; sellers?:EligibleSeller[]; directory?:string|null; quotes?:string|null }
export const homeApi = {
  load: (query:string, signal:AbortSignal) => request<HomeData>('/inicio?'+query,{signal})
}
export type Contact = { id:number; fullName:string; position?:string; email?:string; phone?:string; isActive:boolean }
export type Client = { id:number; taxId:string; businessName:string; tradeName?:string; industry?:string; address?:string; isActive:boolean; contacts:Contact[] }
export type ClientInput = Omit<Client, 'id'|'isActive'|'contacts'> & { ownerSellerId?:number }
export type VisitTaskInput = { title:string; dueAt?:string|null }
export type DirectoryUser = { id:number; externalId:number; displayName:string; email:string; phone?:string|null; role?:string|null }
export type PlanVisitItem = {
  state?:ReviewState
  assignmentId:number;planId:number;planName:string;title:string;deliverable:string;progress:number
  resultProgress?:number|null;comment?:string|null;attachmentId?:number|null;clientMatch?:boolean
}
export type VisitInput = { assignmentIds?:number[]; sellerId?:number; clientId:number; contactId?:number|null; startsAt:string; endsAt:string; location:string; objective:string; plannedActivities:string; tasks:VisitTaskInput[]; attendeeIds:number[] }
export type Visit = { sellerName?:string; isAttendee?:boolean } & Omit<VisitInput, 'tasks'> & { planLinks?:{assignmentId:number}[];planActions?:PlanVisitItem[]; id:number; sellerId:number; status:number|string; client?:Client; contact?:Contact; tasks?:Array<VisitTaskInput & {id:number}>; attendees?:Array<{directoryUserId:number}> }
export type PortfolioClient={sellerId:number;id:number;name:string;tradeName?:string|null;taxId:string}
export type PlanActivity = {
  horizonDays?:30|60|90
  zoneLeaderId?:number|null
  zoneLeaderName?:string|null
  updateClient?:boolean
  id?:number
  clientId?:number|null
  assignments?:PlanAssignmentSummary[]
  title:string; deliverable:string; comment?:string; priority:string; due:string; requiresVisit:boolean
  brand:string|null; client:string|null; plant:string|null; sellerIds:number[]
}
export type PlanInitiative = {id?:number; name:string; actions:PlanActivity[]}
export type PlanDeliverable = {name:string; days:number|null; due:string; comment:string; actionIds?:number[]}
export type PlanAssignmentSummary = {id:number;sellerId:number;sellerName?:string;progress:number;state:ReviewState;lastComment:string|null;lastUpdated:string|null}
export type CommercialPlan = {
  deliverables?:PlanDeliverable[]
  hasReferences?:boolean
  id?:number; version:number; name:string; zone:string; objective:string; indicator:string
  start:string; end:string; published:boolean; initiatives:PlanInitiative[]; expansion?:PlanInitiative[] | null
}
export type ImportPreview={
  references?:{name:string;count:number}[]|null
  name:string;code:string;zone:string;objective:string;indicator:string;start:string;end:string
  errors:string[];warnings:string[];token:string|null;existingId?:number|null
  rows:{line:number;code:string;initiative:string;title:string;deliverable:string;due:string;priority:string;
    visit:boolean;client:string;plant:string;brand:string;sellers:string[]}[]
}
export type ImportResult={id:number;repeated:boolean}
export type ObjectiveExpectation = { objective: string; indicator: string; target: string; due: string | null };
export type UserPlanObjectives = {
  expectations?: ObjectiveExpectation[];
  id:number; appUserId?:number|null; displayName:string; role?:string|null; strategies:string; metrics:string; version:number
}
export const planApi = {
  myObjectives:(year:number)=>request<Pick<UserPlanObjectives,'strategies'|'metrics'|'expectations'>>(`/planes/mis-objetivos/${year}`),
  objectives:(year:number)=>request<UserPlanObjectives[]>(`/planes/objetivos/${year}`),
  saveObjectives:(year:number,{id,strategies,metrics,version,expectations}:UserPlanObjectives)=>
    request<{version:number}>(`/planes/objetivos/${year}/${id}`,{method:'PUT',body:JSON.stringify({strategies,metrics,version,expectations})}),
  portfolios:()=>request<PortfolioClient[]>('/planes/carteras'),
  businessTemplate:()=>requestBlob('/planes/importar/negocios'),
  references:(id:number)=>request<{name:string;headers:string[];rows:string[][];notes:string[]}[]>('/planes/'+id+'/referencias'),
  workbook:(pilot:boolean)=>requestBlob('/planes/importar/'+(pilot?'piloto':'plantilla')),
  importFile:(file:File,token?:string)=>{
    const data=new FormData()
    data.append('file',file)
    if(token)data.append('token',token)
    return request<ImportPreview|ImportResult>('/planes/importar',{method:'POST',body:data})
  },
  dashboard:()=>request<DashboardRow[]>('/planes/seguimiento'),
  list:()=>request<CommercialPlan[]>('/planes'),
  sellers:()=>request<EligibleSeller[]>('/planes/vendedores'),
  leaders:()=>request<EligibleSeller[]>('/planes/lideres'),
  save:(p:CommercialPlan)=>request<{id:number}>(p.id ? '/planes/'+p.id : '/planes',
    {method:p.id?'PUT':'POST',body:JSON.stringify(p)}),
  updateDetails:({id,version,name,zone,objective,indicator,start,end,deliverables}:CommercialPlan)=>request<{id:number}>('/planes/'+id+'/datos',
    {method:'PUT',body:JSON.stringify({version,name,zone,objective,indicator,start,end,deliverables})}),
  updateInitiative:(plan:CommercialPlan,initiative:PlanInitiative)=>request<{id:number}>(
    `/planes/${plan.id}/iniciativas/${initiative.id}`, {
      method:'PUT',body:JSON.stringify({version:plan.version,name:initiative.name,
        actions:initiative.actions.map(({id,title,deliverable,comment,priority,due,horizonDays,zoneLeaderId,plant,brand,sellerIds,updateClient,clientId})=>
          ({id,title,deliverable,comment,priority,due,horizonDays,zoneLeaderId,plant,brand,sellerId:sellerIds.length===1?sellerIds[0]:undefined,updateClient,clientId}))})
    }),
  expand:(p:CommercialPlan,publish:boolean)=>request<{id:number}>(`/planes/${p.id}/ampliacion${publish?'/publicar':''}`,
    {method:publish?'POST':'PUT',body:JSON.stringify({version:p.version,initiatives:p.initiatives})}),
  publish:(id:number)=>request<{id:number}>('/planes/'+id+'/publicar',{method:'POST'})
}
export type EligibleSeller = { id:number; displayName:string }
export type VisitActor = { id:number; displayName:string }
export type VisitComment = { id:number; text:string; author:VisitActor; createdAt:string }
export type VisitTaskReference = { id:number; title:string; status:number|string; dueAt?:string|null }
export type VisitTaskDetail = { id:number; title:string; assignee?:VisitActor|null; origin:number|string; status:number|string; isRequired:boolean; dueAt?:string|null; version:number; resolutionNote?:string|null; evidenceId?:number|null; evidenceNotApplicable?:boolean; resolvedAt?:string|null; resolvedBy?:VisitActor|null; followUpTask?:VisitTaskReference|null; comments:VisitComment[] }
export type VisitReport = { id:number; summary:string; activitiesPerformed:string; needs:string; agreements:string; nextSteps:string; observations:string; updatedAt:string }
export type VisitReportInput = Omit<VisitReport,'id'|'updatedAt'>
export type TaskResolutionInput = { evidenceId?:number|null; evidenceNotApplicable?:boolean; taskId:number; version:number; status:'Completed'|'Rescheduled'|'Replaced'|'ClosedUnfulfilled'; justification?:string|null; followUpTitle?:string|null; followUpDueAt?:string|null }
export type VisitClosureInput = VisitReportInput & { actionResults?:{assignmentId:number;progress:number;comment:string;attachmentId?:number}[]; resolutions:TaskResolutionInput[]; newTasks:Array<{title:string;dueAt?:string|null}> }
export type VisitClosureResult = { visitId:number; status:string; closedAt:string }
export type VisitAttachment = { id:number; originalName:string; contentType:string; sizeBytes:number; description?:string|null; uploadedBy:VisitActor; createdAt:string }
export type VisitAttendee = { id:number; displayName:string; email:string; phone?:string|null; role?:string|null }
export type VisitCapabilities = { canEditPlanning:boolean; canDecide:boolean; canUpdateTasks:boolean; canAddBoardTask:boolean; canComment:boolean; canEditReport:boolean; canUploadAttachment:boolean; canClose:boolean; canDownloadReport:boolean; canManageAttendees:boolean; canCreateOpportunity:boolean; canStartVisit:boolean; canFinishVisit:boolean; canCancelVisit:boolean; canRescheduleVisit?:boolean }
export type VisitHistoryItem = { id:number; action:string; entityType:string; entityId:string; actorName:string; details?:string|null; metadataJson?:string|null; createdAt:string }
export type VisitDetail = { planActions?:PlanVisitItem[]; id:number; status:number|string; client:Pick<Client,'id'|'businessName'|'tradeName'>; contact?:Contact|null; seller:VisitActor; creator?:VisitActor|null; approver?:VisitActor|null; startsAt:string; endsAt:string; location:string; objective:string; plannedActivities:string; decisionNote?:string|null; tasks:VisitTaskDetail[]; comments:VisitComment[]; report?:VisitReport|null; attachments:VisitAttachment[]; attendees:VisitAttendee[]; history:VisitHistoryItem[]; capabilities:VisitCapabilities }
export type TaskMutationPayload = { id:number; status:string; version:number; visitStatus:string }
export type InteractionPayload = { id:number; text:string; authorUserId:number; createdAt:string; visitStatus:string; version?:number|null; origin?:string|null; isRequired?:boolean|null; assigneeId?:number|null }
export type Notification = { id:number; type:string; title:string; message:string; link?:string; readAt?:string|null; createdAt:string }
export type OpportunityAttachment = { id:number; originalName:string; contentType:string; sizeBytes:number; description?:string|null }
export type OpportunityStageChange = { id:number; fromStage:number|string; toStage:number|string; nextAction:string; followUpAt:string; reason?:string|null; changedByName:string; createdAt:string }
export type QuoteStatusHistory = { id:number; previousStatus?:string|null; newStatus:string; sourceStatus:string; reason?:string|null; remoteChangedAt:string; source:string; result:string; receivedAt:string }
export type OpportunityAction={assignmentId:number;title:string;initiative:string;planName:string;linked:boolean}
export type Opportunity = { planActions?:OpportunityAction[]|null; id:number; visitId:number; visitStartsAt?:string|null; clientId:number; clientName:string; contactId?:number|null; contactName?:string|null; contactPosition?:string|null; contactEmail?:string|null; contactPhone?:string|null; sellerId:number; sellerName:string; title:string; description:string; needs:string; estimatedAmount?:number|null; priority:number|string; estimatedCloseDate?:string|null; stage:number|string; nextAction:string; followUpAt:string; outcomeReason?:string|null; quoteRequestId?:number|null; quoteNumber?:string|null; quoteStatus?:string|null; quoteRequestedAt?:string|null; quoteLastError?:string|null; quoteRemoteVersion?:number|null; quoteRemoteChangedAt?:string|null; quoteStatusReason?:string|null; quoteUrl?:string|null; version:number; createdAt:string; updatedAt:string; attachments:OpportunityAttachment[]; stageHistory:OpportunityStageChange[]; quoteStatusHistory?:QuoteStatusHistory[] }
export type OpportunityInput = { assignmentIds?:number[]; title:string; description:string; estimatedAmount?:number|null; priority:number; estimatedCloseDate?:string|null; nextAction:string; followUpAt:string; attachmentIds:number[] }
export type OpportunityTrackingInput = { stage:number; nextAction:string; followUpAt?:string|null; reason?:string|null; version:number }
export type QuoteRequestInput = { quoteType:string; dueDate?:string|null; description:string; contactName:string; contactPosition:string; contactEmail:string; contactPhone?:string|null; version:number }
export type QuoteRequestResult = { internalId:number|null; number:string|null; status:string; receivedAt:string|null; correlationId:string; replayed:boolean; lastError?:string|null }

const base = import.meta.env.VITE_API_URL || '/api'
let accessTokenProvider:(()=>Promise<string|null>)|null=null
let sessionLost:(()=>void)|null=null
let refreshRole:(()=>void)|null=null
let demoRole='Seller'
export const configureApiAuth=(provider:(()=>Promise<string|null>)|null, onUnauthorized:(()=>void)|null=null, onForbidden:(()=>void)|null=null)=>{
  accessTokenProvider=provider
  sessionLost=onUnauthorized
  refreshRole=onForbidden
}
export const setDemoRole=(role:string)=>{demoRole=role}

export class ApiError extends Error {
  readonly status:number
  readonly errors?:Record<string,string[]>
  readonly code?:string
  constructor(status:number, message:string, errors?:Record<string,string[]>,code?:string) {
    super(message)
    this.name='ApiError'
    this.status=status
    this.errors=errors
    this.code=code
  }
}

const unavailable='El servicio no está disponible. Inténtalo nuevamente.'
const genericError='No fue posible completar la operación. Inténtalo nuevamente.'
const invalidRequest='La solicitud no es válida. Revisa los datos ingresados.'
const conflict='La solicitud entra en conflicto con el estado actual.'
const isRecord=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value)

// Only human-readable ProblemDetails fields are eligible. Raw bodies, traces,
// markup, file paths and diagnostic metadata never become user messages.
function safeMessage(value:unknown):string|undefined {
  if(typeof value!=='string')return
  const message=value.trim()
  if(!message||message.length>500||/[\r\n\t<>\\{}]/.test(message))return
  // Anonymous frames omit function names/parentheses. Reject their source
  // locations as well as file URIs and absolute/relative filesystem paths.
  if(/\bfile:\/|(?:^|[\s("'=:])(?:[A-Za-z]:\/|\.{0,2}\/)\S+|\bat\s+(?:async\s+)?\S+:\d+(?::\d+)?\b/i.test(message))return
  if(/exception|stack\s*trace|traceback|\b\w*error\s*:|\bat\s+\S+\s*\(|\bSystem\.|\bMicrosoft\.|\bNpgsql\b|\bSQL\b|password|connection\s*string|https?:\/\/|\/(?:home|usr|var|src|app)\/|:\s*line\s*\d/i.test(message))return
  return message
}

export async function parseApiError(response:Response):Promise<ApiError> {
  const status=response.status
  if(status===401) {
    try {
      const body:unknown=await response.json()
      if(isRecord(body)&&body.code==='invalid_credentials')return new ApiError(status,'Correo o contraseña incorrectos.',undefined,'invalid_credentials')
    } catch { /* Use the expired-session fallback. */ }
    return new ApiError(status,'Tu sesión ha expirado. Inicia sesión nuevamente.')
  }
  if(status===403||status===429) {
    try {
      const body:unknown=await response.json()
      if(isRecord(body)&&body.code==='password_change_required')return new ApiError(status,'Debes definir una contraseña definitiva para continuar.',undefined,'password_change_required')
    } catch { /* Use the safe status fallback below. */ }
    return new ApiError(status,status===429?'Demasiados intentos. Inténtalo más tarde.':'No tienes permiso para realizar esta acción.')
  }
  if(status===404)return new ApiError(status,'No se encontró el recurso solicitado.')
  if(status===413)return new ApiError(status,'El archivo supera el máximo permitido de 10 MB.')
  let problem:Record<string,unknown>={}
  try {
    const body:unknown=await response.json()
    if(isRecord(body))problem=body
  } catch { /* Empty or non-JSON responses use the status-specific fallback. */ }
  if(status>=500) {
    const incidentId=problem.incidentId
    const incident=typeof incidentId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(incidentId)?` Incidente: ${incidentId}.`:''
    return new ApiError(status,genericError+incident)
  }
  if(status===400||status===422) {
    const errors:Record<string,string[]>={}
    if(isRecord(problem.errors)) {
      for(const [field,values] of Object.entries(problem.errors)) {
        if(!/^[\w.[\]$-]{1,100}$/.test(field)||!Array.isArray(values))continue
        const messages=values.map(safeMessage).filter((value):value is string=>!!value)
        if(messages.length)Object.defineProperty(errors,field,{value:messages,enumerable:true})
      }
    }
    const messages=[...new Set(Object.values(errors).flat())]
    const code=typeof problem.code==='string'?problem.code:undefined
    const detail=safeMessage(problem.detail)
    if(detail&&['weak_password','password_mismatch','password_reused'].includes(code??''))return new ApiError(status,detail,undefined,code)
    return new ApiError(status,messages.length?messages.join(' '):invalidRequest,messages.length?errors:undefined)
  }
  if(status===409)return new ApiError(status,safeMessage(problem.detail)||safeMessage(problem.title)||conflict)
  return new ApiError(status,genericError)
}

export const apiErrorMessage=(error:unknown):string=>error instanceof ApiError?error.message:unavailable

async function request<T>(path:string, init?:RequestInit):Promise<T> {
  try {
    const provider=accessTokenProvider
    const unauthorized=sessionLost
    const token=provider?await provider():null
    const response = await fetch(`${base}${path}`, { ...init, credentials:'same-origin', headers:{...(init?.body instanceof FormData?{}:{'Content-Type':'application/json'}), ...(token?{Authorization:`Bearer ${token}`}:{'X-Demo-Role':demoRole}), ...(init?.method&&init.method!=='GET'?{'X-Requested-With':'PortalOportunidades'}:{}), ...init?.headers} })
    if(provider && provider===accessTokenProvider) {
      if(response.status===403 && path!=='/me')refreshRole?.()
    }
    if(response.status===401 && unauthorized===sessionLost && !path.startsWith('/auth/')) unauthorized?.()
    if (!response.ok) throw await parseApiError(response)
    return response.status === 204 ? undefined as T : await response.json()
  } catch(error) {
    if(error instanceof ApiError)throw error
    throw new ApiError(0,unavailable)
  }
}

async function requestBlob(path:string):Promise<Blob> {
  const provider=accessTokenProvider,token=provider?await provider():null
  try {
    const response=await fetch(`${base}${path}`,{headers:token?{Authorization:`Bearer ${token}`}:{'X-Demo-Role':demoRole}})
    if(provider&&provider===accessTokenProvider&&response.status===401)sessionLost?.()
    if(!response.ok)throw await parseApiError(response)
    return await response.blob()
  } catch(error) { if(error instanceof ApiError)throw error;throw new ApiError(0,unavailable) }
}

const taskPayload=({title,dueAt}:VisitTaskInput):VisitTaskInput=>({title,dueAt})
const visitPayload = ({ assignmentIds, sellerId, clientId, contactId, startsAt, endsAt, location, objective, plannedActivities, tasks, attendeeIds }: VisitInput): VisitInput => ({
  assignmentIds,
  sellerId,
  clientId,
  contactId,
  startsAt,
  endsAt,
  location,
  objective,
  plannedActivities,
  tasks: tasks.map(taskPayload),
  attendeeIds,
})
export const actorApi = { me:() => request<{id:number; name:string; roles:string[]}>("/me"), eligibleSellers:()=>request<EligibleSeller[]>('/actores/vendedores') }
export const authApi={
  login:(email:string,password:string)=>request<{id:number;name:string;roles:string[]}>('/auth/login',{method:'POST',body:JSON.stringify({email,password})}),
  changeInitialPassword:(email:string,currentPassword:string,newPassword:string,confirmation:string)=>request<{id:number;name:string;roles:string[]}>('/auth/change-initial-password',{method:'POST',body:JSON.stringify({email,currentPassword,newPassword,confirmation})}),
  logout:()=>request<void>('/auth/logout',{method:'POST'})
}
export const directoryApi={list:()=>request<DirectoryUser[]>('/directorio/usuarios')}
export const clientApi = {
  list: (search='', responsibleId?:number) => request<Client[]>(`/clientes?search=${encodeURIComponent(search)}${responsibleId?`&responsibleId=${responsibleId}`:''}`),
  create: (data:ClientInput) => request<Client>('/clientes', {method:'POST', body:JSON.stringify(data)}),
  update: (id:number,data:ClientInput) => request<Client>(`/clientes/${id}`, {method:'PUT',body:JSON.stringify(data)}),
  deactivate: (id:number) => request<void>(`/clientes/${id}`, {method:'DELETE'}),
  addContact: (id:number,data:Omit<Contact,'id'|'isActive'>) => request<Contact>(`/clientes/${id}/contactos`,{method:'POST',body:JSON.stringify(data)}),
}
export const visitApi = {
  actions:(clientId:number,sellerId?:number)=>request<PlanVisitItem[]>('/visitas/acciones?clientId='+clientId+(sellerId?'&sellerId='+sellerId:'')),
  list: (status?: number, calendar = false, clientId?: number) => {
    const params = new URLSearchParams()
    if (status !== undefined) params.set("status", String(status))
    if (calendar) params.set("calendar", "true")
    if (clientId !== undefined) params.set("clientId", String(clientId))
    return request<Visit[]>(params.size ? "/visitas?" + params : "/visitas")
  },
  get: (id:number, signal:AbortSignal) => request<Visit>(`/visitas/${id}`, { signal }),
  getDetail: (id:number, signal?:AbortSignal) => request<VisitDetail>(`/visitas/${id}`, { signal }),
  start: (id:number) => request<VisitDetail>(`/visitas/${id}/iniciar`,{method:'POST'}),
  finish: (id:number) => request<VisitDetail>(`/visitas/${id}/finalizar`,{method:'POST'}),
  cancel: (id:number,reason:string) => request<VisitDetail>(`/visitas/${id}/anular`,{method:'POST',body:JSON.stringify({reason})}),
  reschedule: (id:number,startsAt:string,endsAt:string) => request<VisitDetail>(
    `/visitas/${id}/reagendar`,{method:'POST',body:JSON.stringify({startsAt,endsAt})}),
  create: (data:VisitInput, key?:string) => request<Visit>('/visitas',{method:'POST',headers:key?{'Idempotency-Key':key}:undefined,body:JSON.stringify(visitPayload(data))}),
  update: (id:number,data:VisitInput) => request<Visit>(`/visitas/${id}`,{method:'PUT',body:JSON.stringify(visitPayload(data))}),
  send: (id:number) => request<Visit>(`/visitas/${id}/enviar`,{method:'POST'}),
  remove: (id:number) => request<void>(`/visitas/${id}`,{method:'DELETE'}),
  approve: (id:number,tasks:VisitTaskInput[],additionalAssignmentIds?:number[]) => request<Visit>(`/visitas/${id}/aprobar`,{
    method:'POST',body:JSON.stringify({additionalTasks:tasks.map(taskPayload),additionalAssignmentIds})
  }),
  requestChanges: (id:number,reason:string) => request<Visit>(`/visitas/${id}/solicitar-correccion`,{method:'POST',body:JSON.stringify({reason})}),
  reject: (id:number,reason:string) => request<Visit>(`/visitas/${id}/rechazar`,{method:'POST',body:JSON.stringify({reason})}),
  updateTaskStatus: (visitId:number,taskId:number,status:string,version:number) => request<TaskMutationPayload>(`/visitas/${visitId}/tareas/${taskId}/estado`,{method:'PATCH',body:JSON.stringify({status,version})}),
  addTaskComment: (visitId:number,taskId:number,text:string,key:string) => request<InteractionPayload>(`/visitas/${visitId}/tareas/${taskId}/comentarios`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({text})}),
  addVisitComment: (visitId:number,text:string,key:string) => request<InteractionPayload>(`/visitas/${visitId}/comentarios`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({text})}),
  addBoardTask: (visitId:number,description:string,dueAt:string|null,key:string) => request<InteractionPayload>(`/visitas/${visitId}/tareas`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({description,dueAt})}),
  addFieldTask: (visitId:number,description:string,key:string) => request<InteractionPayload>(`/visitas/${visitId}/tareas-terreno`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({description,dueAt:null})}),
  saveReport: (visitId:number,data:VisitReportInput) => request<{report:VisitReport;status:string}>(`/visitas/${visitId}/informe`,{method:'PUT',body:JSON.stringify(data)}),
  close: (visitId:number,data:VisitClosureInput,key:string) => request<VisitClosureResult>(`/visitas/${visitId}/cerrar`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(data)}),
  uploadAttachment: (visitId:number,file:File,description:string) => {const data=new FormData();data.append('file',file);if(description.trim())data.append('description',description.trim());return request<VisitAttachment>(`/visitas/${visitId}/adjuntos`,{method:'POST',body:data})},
  downloadAttachment: (visitId:number,attachmentId:number) => requestBlob(`/visitas/${visitId}/adjuntos/${attachmentId}`),
  deleteAttachment: (visitId:number,attachmentId:number) => request<void>(`/visitas/${visitId}/adjuntos/${attachmentId}`,{method:'DELETE'}),
  addAttendee:(visitId:number,directoryUserId:number)=>request<VisitAttendee>(`/visitas/${visitId}/asistentes`,{method:'POST',body:JSON.stringify({directoryUserId})}),
  removeAttendee:(visitId:number,directoryUserId:number)=>request<void>(`/visitas/${visitId}/asistentes/${directoryUserId}`,{method:'DELETE'}),
}
export const notificationApi = { list:()=>request<Notification[]>('/notificaciones'), markRead:(id:number)=>request<void>(`/notificaciones/${id}/leer`,{method:'POST'}) }
export const opportunityApi = {
  linkActions:(id:number,version:number,assignmentIds:number[])=>request<Pick<Opportunity,'version'|'updatedAt'|'planActions'>>(
    '/oportunidades/'+id+'/acciones',{method:'PUT',body:JSON.stringify({version,assignmentIds})}),
  list:(filters:{visitId?:number;clientId?:number}={})=>{const query=new URLSearchParams();if(filters.visitId)query.set('visitId',String(filters.visitId));if(filters.clientId)query.set('clientId',String(filters.clientId));return request<Opportunity[]>(`/oportunidades${query.size?`?${query}`:''}`)},
  get:(id:number)=>request<Opportunity>(`/oportunidades/${id}`),
  createFromVisit:(visitId:number,data:OpportunityInput,key:string)=>request<Opportunity>(`/oportunidades/desde-visita/${visitId}`,{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify(data)}),
  updateTracking:(id:number,data:OpportunityTrackingInput)=>request<Opportunity>(`/oportunidades/${id}/seguimiento`,{method:'PATCH',body:JSON.stringify(data)}),
  reviewQuote:(id:number)=>request<{recovered?:boolean; draft?:Omit<QuoteRequestInput,"version">; reason?:string|null}>(`/oportunidades/${id}/revisar-envio`,{method:"POST"}),
  requestQuote:(id:number,data:QuoteRequestInput)=>request<QuoteRequestResult>(`/oportunidades/${id}/solicitar-cotizacion`,{method:'POST',body:JSON.stringify(data)}),
}
