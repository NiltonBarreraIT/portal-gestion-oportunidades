import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import NotificationsPanel from '../src/NotificationsPanel'
import { ApiError, notificationApi } from '../src/api'

afterEach(() => { vi.useRealTimers();vi.restoreAllMocks() })

test('the menu closes outside and Escape returns focus to the bell', async () => {
  vi.spyOn(notificationApi, 'list').mockResolvedValue([])
  const user = userEvent.setup()
  render(<><NotificationsPanel /><button>Fuera del menú</button></>)
  const bell = screen.getByRole('button', { name: /notificaciones sin leer/ })
  await user.click(bell)
  await user.click(screen.getByRole('button', { name: 'Fuera del menú' }))
  expect(bell).toHaveAttribute('aria-expanded', 'false')

  await user.click(bell)
  await user.tab()
  expect(screen.getByRole('button', { name: 'Cerrar notificaciones' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(bell).toHaveAttribute('aria-expanded', 'false')
  expect(bell).toHaveFocus()
})
test('an inaccessible inbox never substitutes another role’s sample messages', async () => {
  vi.spyOn(notificationApi, 'list').mockRejectedValue(new ApiError(401, 'Inicia sesión nuevamente.'))
  render(<NotificationsPanel />)
  await userEvent.click(screen.getByRole('button', { name:/notificaciones sin leer/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Inicia sesión nuevamente.')
  expect(screen.queryByText(/Andes Industrial/)).toBeNull()
})
test('a failed mark-as-read leaves the original unread state visible', async () => {
  vi.spyOn(notificationApi, 'list').mockResolvedValue([{id:1, type:'demo', title:'Revisar', message:'Mensaje', createdAt:'2026-12-09T12:00:00Z'}])
  vi.spyOn(notificationApi, 'markRead').mockRejectedValue(new Error())
  render(<NotificationsPanel />)
  await userEvent.click(await screen.findByRole('button', { name:'1 notificaciones sin leer' }))
  await userEvent.click(screen.getByRole('button', { name:/Revisar/ }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.getByRole('button', { name:'1 notificaciones sin leer' })).toBeVisible()
})
test('opening the menu refreshes notifications created after the page loaded', async () => {
  const list = vi.spyOn(notificationApi, 'list')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{id:2,type:'visit_report_pending',title:'Informe de visita pendiente',message:'Completa el informe',link:'/visitas/1',createdAt:'2026-12-11T19:00:00Z'}])
  render(<NotificationsPanel />)
  const bell = await screen.findByRole('button', {name:'0 notificaciones sin leer'})
  await waitFor(() => expect(list).toHaveBeenCalledTimes(1))

  await userEvent.click(bell)

  expect(await screen.findByText('Informe de visita pendiente')).toBeVisible()
  expect(list).toHaveBeenCalledTimes(2)
})
test('refreshes the unread counter automatically while the tab is visible', async () => {
  const list=vi.spyOn(notificationApi,'list')
    .mockResolvedValueOnce([])
    .mockResolvedValue([{id:3,type:'opportunity_follow_up_overdue',title:'Seguimiento de oportunidad vencido',message:'Llamar al cliente',link:'/oportunidades/7',createdAt:'2026-12-12T19:00:00Z'}])
  vi.useFakeTimers()
  render(<NotificationsPanel />)
  await act(async()=>{await Promise.resolve()})
  expect(screen.getByRole('button',{name:'0 notificaciones sin leer'})).toBeVisible()
  expect(list).toHaveBeenCalledTimes(1)
  await act(async()=>{await vi.advanceTimersByTimeAsync(30_000)})
  expect(screen.getByRole('button',{name:'1 notificaciones sin leer'})).toBeVisible()
})
