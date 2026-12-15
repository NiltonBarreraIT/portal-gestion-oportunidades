import {expect,test} from 'vitest'
import {commercialSummary} from '../src/planSummary'

test('no duplica montos ni oportunidades y distingue solicitudes de emisiones',()=>{
  const a={id:1,title:'A',estimatedAmount:2000,quoteRequestId:3,quoteStatus:'issued'}
  const b={id:2,title:'B',estimatedAmount:null,quoteRequestId:4,quoteStatus:'received'}
  const result=commercialSummary([{state:'approved',opportunities:[a,b]},{state:'open',opportunities:[a]},{state:'cancelled',opportunities:[{...a,id:5}]}])
  expect(result).toMatchObject({estimated:2000,missing:1,requests:2,issued:1})
  expect(result.items).toHaveLength(2)
  expect(commercialSummary([]).estimated).toBeNull()
})
