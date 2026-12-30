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

test("incrusta la foto de la tarea en el PDF sin descargarla dos veces", async () => {
 const { readFile } = await import("node:fs/promises");
 const bytes = await readFile("public/its-solutions-logo.png");
 const photo = new Blob([new Uint8Array(bytes)], { type: "image/png" });
 const detail = {
   ...closedVisit,
   tasks: [{ ...closedVisit.tasks[0], evidenceId: closedVisit.attachments[0].id }],
 };
 const requested: number[] = [];
 const blob = await buildVisitReportPdf(detail, async id => {
   requested.push(id);
   return photo;
 });
 const pdf = new TextDecoder("latin1").decode(await blob.arrayBuffer());
 expect(requested).toEqual([detail.tasks[0].evidenceId]);
 expect(pdf).toContain("/Subtype /Image");
});
