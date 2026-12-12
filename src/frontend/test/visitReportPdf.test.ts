import { expect,test } from 'vitest'
import { buildVisitReportPdf } from '../src/visitReportPdf'
import { closedVisit } from './fixtures/closedVisit'

test('genera un PDF válido con el informe cerrado',async()=>{
 const blob=await buildVisitReportPdf(closedVisit)
 expect(blob.type).toBe('application/pdf')
 expect(blob.size).toBeGreaterThan(1000)
 const header=new TextDecoder('latin1').decode((await blob.arrayBuffer()).slice(0,8))
 expect(header).toContain('%PDF-')
})

test('pagina contenido extenso sin fallar',async()=>{
 const long={...closedVisit,report:{...closedVisit.report!,activitiesPerformed:'Actividad técnica detallada. '.repeat(1000)}}
 const blob=await buildVisitReportPdf(long)
 expect(blob.size).toBeGreaterThan(2000)
})
