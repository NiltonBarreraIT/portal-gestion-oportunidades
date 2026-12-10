import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../src/App'

const session = vi.hoisted(() => {
  vi.stubEnv('VITE_ENTRA_CLIENT_ID', 'client')
  vi.stubEnv('VITE_ENTRA_TENANT_ID', 'tenant')
  vi.stubEnv('VITE_ENTRA_API_SCOPE', 'scope')
  return {
    accounts: [] as Array<{ homeAccountId: string; idTokenClaims: { roles: string[] } }>,
    instance: { acquireTokenSilent: vi.fn(async () => ({ accessToken: 'access' })) },
  }
})
vi.mock('@azure/msal-react', () => ({ useMsal: () => session, MsalProvider: vi.fn() }))
vi.mock('@azure/msal-browser', () => ({ PublicClientApplication: class {}, InteractionStatus: {None:'none'} }))
afterEach(() => { vi.unstubAllGlobals(); session.accounts = [] })

test('Entra navigation waits for the API role and discards privileges on account loss or inactive actor', async () => {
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
  expect(screen.queryByRole('button', { name:'+ Nueva visita' })).toBeNull()
  session.accounts = []
  rerender(<App />)
  expect(screen.queryByRole('heading', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:/notificaciones sin leer/ })).toBeNull()
  session.accounts = [{ homeAccountId:'b', idTokenClaims:{ roles:['Administrator'] } }]
  fetcher.mockImplementation(async () => new Response(null, { status:401 }))
  rerender(<App />)
  await vi.waitFor(() => expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/me'))).toHaveLength(2))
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
  expect(screen.queryByRole('button', { name:'Aprobaciones' })).toBeNull()
  expect(screen.queryByRole('button', { name:'+ Nueva visita' })).toBeNull()
})
