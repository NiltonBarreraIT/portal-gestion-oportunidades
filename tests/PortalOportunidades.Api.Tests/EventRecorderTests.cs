using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;
public sealed class EventRecorderTests
{
 [Fact] public async Task Visit_events_are_linked_to_visit_history(){await using var db=NewDb();var recorder=new EventRecorder(db);recorder.Record(new CurrentActor(2,"entra","Gerente",UserRole.CommercialManager),"visit.approved","Visit",42,"Aprobada","Detalle");await db.SaveChangesAsync();Assert.Equal(42,(await db.AuditLogs.SingleAsync()).VisitId);}
 private static AppDbContext NewDb()=>new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"event-{Guid.NewGuid()}").Options);
}
