import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import CalendarPage from '../src/CalendarPage'
import ApprovalsPage from '../src/ApprovalsPage'
import VisitModal from '../src/VisitModal'
import { clientApi, visitApi } from '../src/api'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

const pages = [
  { name: 'calendar', render: () => <CalendarPage onNewVisit={vi.fn()} onOpenVisit={vi.fn()} /> },
  { name: 'approvals', render: () => <ApprovalsPage onDone={vi.fn()} /> },
]

test.each(pages)('$name has no sample business data while loading', page => {
  vi.spyOn(visitApi, 'list').mockReturnValue(new Promise(() => {}))
  render(page.render())
  expect(screen.queryByText(/Puerto Norte|Andes Industrial|Los Robles|Nicolás Castro/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Aprobar visita' })).not.toBeInTheDocument()
})

for (const page of pages) {
  test.each([
    [401, 'Tu sesión ha expirado. Inicia sesión nuevamente.'],
    [403, 'No tienes permiso para realizar esta acción.'],
    [0, 'El servicio no está disponible. Inténtalo nuevamente.'],
  ])(`${page.name} shows safe failure %i with no sample data`, async (status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => status
      ? Promise.resolve(new Response(JSON.stringify({ detail: 'internal trace' }), { status }))
      : Promise.reject(new TypeError('Failed to fetch'))))
    render(page.render())
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByText(/Puerto Norte|Andes Industrial|Los Robles|Nicolás Castro/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprobar visita' })).not.toBeInTheDocument()
    expect(screen.queryByText(/demostrativ/)).not.toBeInTheDocument()
  })
}

test('visit modal does not substitute sample clients when the API fails', async () => {
  vi.spyOn(clientApi, 'list').mockRejectedValue(new TypeError('Failed to fetch'))
  render(<VisitModal onClose={vi.fn()} onSaved={vi.fn()} initialClient="Andes Industrial" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('El servicio no está disponible.')
  expect(screen.queryByRole('option', { name: 'Andes Industrial' })).not.toBeInTheDocument()
})
