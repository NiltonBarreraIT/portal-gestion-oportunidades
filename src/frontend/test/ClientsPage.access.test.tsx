import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ClientsPage from '../src/ClientsPage'
import userEvent from '@testing-library/user-event'
import { clientApi, visitApi } from '../src/api'

afterEach(()=>vi.restoreAllMocks())
test('read-only clients hides master mutations but keeps visit planning',async()=>{
 vi.spyOn(clientApi,'list').mockResolvedValue([{id:1,taxId:'1-9',businessName:'Cliente',isActive:true,contacts:[]}])
 render(<ClientsPage readOnly onProgramVisit={vi.fn()}/>)
 expect(await screen.findByRole('heading',{name:'Cliente'})).toBeVisible()
 expect(screen.getByRole('button',{name:'Programar visita'})).toBeVisible()
 expect(screen.queryByRole('button',{name:'+ Nuevo cliente'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Editar'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Desactivar'})).toBeNull()
 expect(screen.queryByRole('button',{name:'+ Agregar contacto'})).toBeNull()
})

test('el historial consulta al cliente seleccionado y abre la visita más reciente', async () => {
  const user = userEvent.setup()
  const onOpenVisit = vi.fn()
  vi.spyOn(clientApi, 'list').mockResolvedValue([{id: 1, taxId: '1-9', businessName: 'Cliente', isActive: true, contacts: []}])
  const visit = {
    clientId: 1, sellerId: 1, sellerName: 'Ariel', status: 'Closed', location: 'Oficina',
    objective: 'Revisar cotización', plannedActivities: '', attendeeIds: [], endsAt: '2026-12-20T18:00:00Z'
  }
  const list = vi.spyOn(visitApi, 'list').mockResolvedValue([
    {...visit, id: 3, startsAt: '2026-12-10T15:00:00Z'},
    {...visit, id: 4, startsAt: '2026-12-20T15:00:00Z', status: 'ReportPending'}
  ])
  render(<ClientsPage seller onOpenVisit={onOpenVisit} />)
  await user.click(await screen.findByRole('button', {name: 'Ver historial'}))
  expect(await screen.findByText('Informe pendiente')).toBeVisible()
  expect(screen.getByRole('button', {name: 'Completar informe de visita #4'})).toBeVisible()
  expect(screen.getByText('Ariel')).toBeVisible()
  expect(list).toHaveBeenCalledWith(undefined, true, 1)
  await user.click(screen.getAllByRole('button', {name: /de visita #/})[0])
  expect(onOpenVisit).toHaveBeenCalledWith(4, true)
  list.mockResolvedValue([
    {...visit, id: 3, startsAt: '2026-12-10T15:00:00Z'},
    {...visit, id: 4, startsAt: '2026-12-20T15:00:00Z', sellerId: 2, sellerName: 'María'}
  ])
  await user.click(screen.getByRole('button', {name: 'Ver historial'}))
  expect(await screen.findByText(/· María/)).toBeVisible()
  expect(screen.getByText(/· Ariel/)).toBeVisible()
  await user.click(await screen.findByRole('button', {name: 'Ver detalle de visita #3'}))
  expect(onOpenVisit).toHaveBeenCalledWith(3, false)
  expect(screen.queryByRole('dialog')).toBeNull()
})
