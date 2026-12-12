import type { VisitDetail } from './api'

const resolutionLabel:Record<string,string>={Completed:'Completada',Rescheduled:'Reprogramada',Replaced:'Reemplazada',ClosedUnfulfilled:'Cerrada sin cumplir',2:'Completada',3:'Reprogramada',4:'Reemplazada',5:'Cerrada sin cumplir'}
const chileDate=new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeStyle:'short',timeZone:'America/Santiago'})

export async function buildVisitReportPdf(detail:VisitDetail):Promise<Blob>{
 const { jsPDF }=await import('jspdf')
 const doc=new jsPDF({unit:'mm',format:'a4',compress:true}),left=15,right=195,bottom=277,line=5
 let y=18
 const ensure=(height=8)=>{if(y+height>bottom){doc.addPage();y=18}}
 const write=(text:string,size=10,bold=false,indent=0)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);const lines=doc.splitTextToSize(text||'Sin información.',right-left-indent);ensure(lines.length*line+2);doc.text(lines,left+indent,y);y+=lines.length*line+2}
 const section=(title:string)=>{ensure(13);y+=3;doc.setDrawColor(28,112,91);doc.line(left,y-2,right,y-2);write(title,12,true)}
 doc.setTextColor(17,54,47);write('IT SOLUTIONS',9,true);write('INFORME DE VISITA',18,true);write(detail.client.tradeName||detail.client.businessName,15,true);doc.setTextColor(40,55,51)
 write(`Visita #${detail.id} · ${chileDate.format(new Date(detail.startsAt))} – ${chileDate.format(new Date(detail.endsAt))}`)
 write(`Lugar: ${detail.location}`);write(`Contacto cliente: ${detail.contact?.fullName||'Sin contacto específico'}`);write(`Vendedor asignado: ${detail.seller.displayName}`)
 write(`Asistentes: ${detail.attendees.length?detail.attendees.map(item=>item.displayName).join(', '):'Sin asistentes registrados'}`)
 section('Planificación');write(`Objetivo: ${detail.objective}`);write(`Actividades planificadas: ${detail.plannedActivities||'Sin actividades adicionales.'}`)
 section('Informe de visita');write(`Resumen: ${detail.report?.summary||'Sin información.'}`);write(`Actividades realizadas: ${detail.report?.activitiesPerformed||'Sin información.'}`);write(`Necesidades detectadas: ${detail.report?.needs||'Sin información.'}`);write(`Acuerdos: ${detail.report?.agreements||'Sin información.'}`);write(`Próximos pasos: ${detail.report?.nextSteps||'Sin información.'}`);write(`Observaciones: ${detail.report?.observations||'Sin información.'}`)
 section('Resolución de tareas');
 if(!detail.tasks.length)write('No se registraron tareas.');
 for(const task of detail.tasks){ensure(18);write(task.title,11,true);write(`Resultado: ${resolutionLabel[String(task.status)]||String(task.status)}`,10,false,3);if(task.resolutionNote)write(`Justificación: ${task.resolutionNote}`,10,false,3);if(task.followUpTask)write(`Seguimiento: ${task.followUpTask.title}${task.followUpTask.dueAt?` · ${chileDate.format(new Date(task.followUpTask.dueAt))}`:''}`,10,false,3)}
 section('Evidencias y documentos');
 if(!detail.attachments.length)write('No se adjuntaron evidencias.');
 for(const item of detail.attachments)write(`${item.originalName} · ${item.contentType} · ${item.uploadedBy.displayName}${item.description?` · ${item.description}`:''}`)
 const pages=doc.getNumberOfPages();for(let page=1;page<=pages;page++){doc.setPage(page);doc.setFontSize(8);doc.setTextColor(100);doc.text(`Informe de visita #${detail.id}`,left,288);doc.text(`Página ${page} de ${pages}`,right,288,{align:'right'})}
 return doc.output('blob')
}

export function downloadVisitReport(blob:Blob,visitId:number){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`informe-visita-${visitId}.pdf`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
