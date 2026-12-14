import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ClientsPage from '../src/ClientsPage'
import { ApiError, clientApi, opportunityApi } from '../src/api'

beforeEach(() => { vi.spyOn(opportunityApi, 'list').mockResolvedValue([]) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
test('client save failure leaves form open with its values and no invented client', async () => {
  vi.spyOn(clientApi, 'list').mockResolvedValue([])
  vi.spyOn(clientApi, 'create').mockRejectedValue(new ApiError(409, 'Ya existe un cliente con ese RUT.'))
  const user = userEvent.setup()
  render(<ClientsPage onProgramVisit={vi.fn()} />)
  await user.click(screen.getByRole('button', { name:'+ Nuevo cliente' }))
  await user.type(screen.getByLabelText('RUT'), '111-1')
  await user.type(screen.getByLabelText('Razón social'), 'Prueba')
  await user.click(screen.getByRole('button', { name:'Guardar cliente' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe un cliente con ese RUT.')
  expect(screen.getByLabelText('Razón social')).toHaveValue('Prueba')
  expect(screen.getByText('0 clientes activos')).toBeVisible()
})

test('a failed deactivation leaves the existing client active', async () => {
  vi.spyOn(clientApi, 'list').mockResolvedValue([{id:1, taxId:'111-1', businessName:'Empresa', contacts:[], isActive:true}])
  vi.spyOn(clientApi, 'deactivate').mockRejectedValue(new Error())
  vi.stubGlobal('confirm', () => true)
  render(<ClientsPage />)
  await userEvent.click(await screen.findByRole('button', { name:'Desactivar' }))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.getByRole('heading', {name:'Empresa'})).toBeVisible()
  expect(screen.queryByText('Cliente desactivado')).toBeNull()
})

test('a failed contact save keeps the form and never announces success', async () => {
  vi.spyOn(clientApi, 'list').mockResolvedValue([{id:1, taxId:'111-1', businessName:'Empresa', contacts:[], isActive:true}])
  vi.spyOn(clientApi, 'addContact').mockRejectedValue(new Error())
  render(<ClientsPage />)
  await userEvent.click(await screen.findByRole('button', {name:'+ Agregar contacto'}))
  await userEvent.type(screen.getByLabelText('Nombre completo'), 'Alba Ruiz')
  await userEvent.click(screen.getByRole('button', {name:'Agregar contacto'}))
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.getByLabelText('Nombre completo')).toHaveValue('Alba Ruiz')
  expect(screen.queryByRole('status')).toBeNull()
})
