import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {expect,test,vi} from 'vitest'
import ActionImportPage from '../src/ActionImportPage'
import {planApi} from '../src/api'

test('exige una vista previa antes de crear el borrador y la invalida al cambiar el archivo',async()=>{
  const preview={name:'Zona Sur',code:'SUR',zone:'Sur',start:'2027-01-04',end:'2027-04-04',
    rows:[{line:2,code:'A1',title:'Revisar planta',initiative:'Base',due:'2027-02-03',sellers:[],visit:false}],
    errors:[],warnings:[],token:'prueba'}
  const send=vi.spyOn(planApi,'importFile').mockResolvedValueOnce(preview).mockResolvedValueOnce(preview).mockResolvedValue({...preview,id:7})
  const done=vi.fn()
  render(<ActionImportPage done={done} cancel={vi.fn()}/>)
  const input=screen.getByLabelText('Archivo Excel')
  const file=new File(['hoja'],'plan.xlsx')
  fireEvent.change(input,{target:{files:[file]}})
  expect(screen.queryByText('Crear borrador')).toBeNull()
  fireEvent.click(screen.getByText('Validar y previsualizar'))
  expect(await screen.findByText('Revisar planta')).toBeTruthy()
  fireEvent.change(input,{target:{files:[file]}})
  expect(screen.queryByText('Crear borrador')).toBeNull()
  fireEvent.click(screen.getByText('Validar y previsualizar'))
  fireEvent.click(await screen.findByText('Crear borrador'))
  await waitFor(()=>expect(done).toHaveBeenCalled())
  expect(send.mock.calls[2][1]).toBe('prueba')
})
