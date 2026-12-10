import { render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ClientsPage from '../src/ClientsPage'
import { clientApi } from '../src/api'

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
