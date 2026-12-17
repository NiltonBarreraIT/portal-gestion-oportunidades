import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../src/App'
import { AuthenticationProvider } from '../src/auth'
import type { ReactNode } from 'react'

const session = vi.hoisted(() => {
  vi.stubEnv('VITE_ENTRA_CLIENT_ID', 'client')
  vi.stubEnv('VITE_ENTRA_TENANT_ID', 'tenant')
  vi.stubEnv('VITE_ENTRA_API_SCOPE', 'scope')
  return {
    accounts: [] as Array<{ homeAccountId: string; idTokenClaims: { roles: string[] } }>,
    inProgress: 'none',
    instance: { acquireTokenSilent: vi.fn(async () => ({ accessToken: 'access' })), loginRedirect:vi.fn(), logoutRedirect:vi.fn() },
  }
})
vi.mock('@azure/msal-react', () => ({ useMsal: () => session, MsalProvider: ({children}:{children:ReactNode}) => children }))
vi.mock('@azure/msal-browser', () => ({ PublicClientApplication: class {}, InteractionStatus: {None:'none'} }))
afterEach(() => { vi.unstubAllGlobals(); session.accounts = [] })

test('renewing a manual session preserves the plan form and reloads portfolios', async () => {
  const actor = { id: 5, name: 'Gerente', roles: ['CommercialManager'] }
  let signedIn = false
  let rejectPortfolio!: (response:Response)=>void
  const pendingPortfolio = new Promise<Response>(resolve=>{rejectPortfolio=resolve})
  vi.stubGlobal('fetch', vi.fn(async (url:string) => {
    if (url === '/api/me') return Response.json(actor)
    if (url === '/api/auth/login') {
      signedIn = true
      return Response.json(actor)
    }
    if (url === '/api/planes/vendedores') return Response.json([{id: 7, displayName: 'Cesar'}])
    if (url === '/api/planes/carteras') return signedIn
      ? Response.json([{sellerId: 7, id: 8, name: 'Cliente recuperado', taxId: '123'}])
      : pendingPortfolio
    return Response.json([])
  }))
  const user = userEvent.setup()
  render(<AuthenticationProvider><App/></AuthenticationProvider>)
  await user.click(await screen.findByRole('button', {name:'Planes de acción'}))
  await user.click(await screen.findByRole('button', {name:'Nuevo plan'}))
  const name = screen.getByLabelText('Nombre del plan')
  await user.type(name, 'Plan de Negocios 2027')
  await act(async()=>rejectPortfolio(new Response(null,{status:401})))
  expect(await screen.findByRole('dialog', {name:'Renovar sesión'})).toBeVisible()
  await user.type(screen.getByLabelText('Correo'), 'gerente@example.test')
  await user.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba')
  await user.click(screen.getByRole('button', {name:'Ingresar con correo y contraseña'}))
  const seller = await screen.findByLabelText('Vendedor responsable')
  await user.selectOptions(seller,'7')
  expect(await screen.findByRole('option',{name:/Cliente recuperado/})).toBeVisible()
  expect(screen.getByLabelText('Nombre del plan')).toBe(name)
  expect(name).toHaveValue('Plan de Negocios 2027')
})

test('signed-out users see the dedicated Microsoft login page', async () => {
  render(<App />)
  expect(screen.getByRole('heading',{name:'Ingresa al portal'})).toBeVisible()
  expect(screen.queryByText('Tu jornada comercial')).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:'Ingresar con Microsoft'}))
  expect(session.instance.loginRedirect).toHaveBeenCalledWith({scopes:['scope']})
})

test.each([401, 403])('Entra navigation discards privileges on account loss or an actor lookup returning %i', async status => {
  session.accounts = [{ homeAccountId:'a', idTokenClaims:{ roles:['Administrator'] } }]
  let resolveMe!: (r:Response) => void
  const fetcher = vi.fn((url:string) => url.endsWith('/me')
    ? new Promise<Response>(r => { resolveMe=r })
    : Promise.resolve(Response.json([])))
  vi.stubGlobal('fetch', fetcher)
  const { rerender } = render(<App />)
  expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:'+ Nueva visita' })).toBeNull()
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/me', expect.objectContaining({ headers:expect.objectContaining({ Authorization:'Bearer access' }) })))
  await act(async () => resolveMe(Response.json({ roles:['CommercialManager'] })))
  await userEvent.click(await screen.findByRole('button', { name:'Aprobaciones' }))
  expect(screen.getByRole('button', { name:'+ Nueva visita' })).toBeVisible()
  session.accounts = []
  rerender(<App />)
  expect(screen.queryByRole('heading', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:/notificaciones sin leer/ })).toBeNull()
  session.accounts = [{ homeAccountId:'b', idTokenClaims:{ roles:['Administrator'] } }]
  fetcher.mockImplementation(async () => new Response(null, { status }))
  rerender(<App />)
  await vi.waitFor(() => expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/me'))).toHaveLength(2))
  await act(async () => { await fetcher.mock.results.at(-1)?.value })
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/me'))).toHaveLength(2)
  expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:'+ Nueva visita' })).toBeNull()
})

test('a pending role lookup cannot restore access after switching accounts', async () => {
  session.accounts = [{ homeAccountId:'old', idTokenClaims:{ roles:[] } }]
  let finishOld!: (value:Response) => void
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(r => {finishOld=r}))
    .mockResolvedValueOnce(Response.json({roles:['Board']}))
    .mockResolvedValue(Response.json([]))
  vi.stubGlobal('fetch', fetcher)
  const { rerender } = render(<App />)
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
  session.accounts = [{ homeAccountId:'new', idTokenClaims:{ roles:[] } }]
  rerender(<App />)
  await screen.findByRole('button', { name:/notificaciones sin leer/ })
  await act(async () => finishOld(Response.json({roles:['Administrator']})))
  expect(screen.getByRole('button', { name:'Aprobaciones' })).toBeVisible()
  expect(screen.getByRole('button', { name:'+ Nueva visita' })).toBeVisible()
})

const pendingVisit = {
  id:15, clientId:8, sellerId:7, status:1,
  client:{ id:8, businessName:'Cliente con revisión pendiente' },
  startsAt:'2026-12-09T09:30:00-03:00', endsAt:'2026-12-09T10:30:00-03:00',
  location:'Santiago', objective:'Planificación de otro vendedor',
}

test.each([
  { persistedRole:'Seller', leavesApprovals:true },
  { persistedRole:'CommercialManager', leavesApprovals:false },
])('a forbidden approval reloads the persisted $persistedRole role', async ({ persistedRole, leavesApprovals }) => {
  session.accounts = [{ homeAccountId:'manager', idTokenClaims:{ roles:['CommercialManager'] } }]
  let role = 'CommercialManager'
  const decisionUrl = '/api/visitas/15/rechazar'
  const fetcher = vi.fn(async (url:string) => {
    if (url === '/api/me') return Response.json({ roles:[role] })
    if (url === '/api/visitas?status=1') return Response.json([pendingVisit])
    if (url === '/api/visitas/15') return Response.json({
      ...pendingVisit, plannedActivities:'', tasks:[], planActions:[], seller:{ id:pendingVisit.sellerId },
      capabilities:{ canDecide:true },
    })
    if (url === decisionUrl) return new Response(null, { status:403 })
    return Response.json([])
  })
  vi.stubGlobal('fetch', fetcher)
  const user = userEvent.setup()
  render(<App />)
  await user.click(await screen.findByRole('button', { name:'Aprobaciones' }))
  expect(await screen.findByText(pendingVisit.objective)).toBeVisible()
  await user.click(screen.getByRole('button', { name:'Rechazar' }))
  await user.type(screen.getByLabelText('Motivo del rechazo'), 'Motivo de prueba')

  role = persistedRole
  await user.click(screen.getByRole('button', { name:'Confirmar' }))

  if (leavesApprovals) {
    expect(await screen.findByRole('heading', { name:'Tu jornada comercial' })).toBeVisible()
    expect(screen.getByRole('button', { name:'+ Nueva visita' })).toBeVisible()
    expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
    expect(screen.queryByRole('button', { name:'Aprobar visita' })).toBeNull()
    expect(screen.queryByLabelText('Motivo del rechazo')).toBeNull()
    expect(screen.queryByText(pendingVisit.objective)).toBeNull()
  } else {
    expect(await screen.findByText('No tienes permiso para realizar esta acción.')).toBeVisible()
    expect(screen.getByRole('heading', { name:'Aprobaciones' })).toBeVisible()
    expect(screen.getByLabelText('Motivo del rechazo')).toHaveValue('Motivo de prueba')
    expect(screen.queryByRole('button', { name:'Aprobar visita' })).toBeNull()
    await user.click(screen.getByRole('button', {name:'Cancelar'}))
    expect(screen.getByRole('button', { name:'Aprobar visita' })).toBeVisible()
    expect(screen.getByText(pendingVisit.objective)).toBeVisible()
  }
  expect(fetcher.mock.calls.filter(([url]) => url === '/api/me')).toHaveLength(2)
  expect(fetcher.mock.calls.filter(([url]) => url === decisionUrl)).toHaveLength(1)
})

test.each(['network', 'invalid actor'])('recovers from a failed initial session lookup (%s)', async failure => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(new Response(null, {status:401}))
  if (failure === 'network') fetcher.mockReset().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response(null, {status:401}))
  vi.stubGlobal('fetch', fetcher)
  render(<AuthenticationProvider><App/></AuthenticationProvider>)
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo comprobar')
  await userEvent.click(screen.getByRole('button', {name:'Reintentar'}))
  expect(await screen.findByRole('heading', {name:'Ingresa al portal'})).toBeVisible()
  expect(fetcher).toHaveBeenCalledTimes(2)
})
