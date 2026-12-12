using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class OpportunityTests
{
    [Fact]
    public async Task Seller_creates_idempotent_opportunity_from_closed_visit_with_selected_evidence()
    {
        await using var factory=new ApiFactory(); var seeded=await Seed(factory,VisitStatus.Closed);
        var seller=As(factory,"Seller","opportunity-1");
        var payload=new { title="Modernización de bombeo",description="Preparar solución técnica y comercial",estimatedAmount=12500000m,priority=2,estimatedCloseDate="2027-02-15",attachmentIds=new[]{seeded.AttachmentId} };

        var first=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload);
        var replay=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload);

        Assert.True(first.StatusCode==HttpStatusCode.Created,await first.Content.ReadAsStringAsync()); Assert.Equal(HttpStatusCode.OK,replay.StatusCode);
        var created=await first.Content.ReadFromJsonAsync<OpportunityResponse>(); Assert.NotNull(created);
        Assert.Equal("Cambio de impulsión",created.Needs); Assert.Single(created.Attachments);
        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Single(await db.Opportunities.ToListAsync()); Assert.Single(await db.OpportunityAttachments.ToListAsync());
        Assert.Single(await db.AuditLogs.Where(x=>x.Action=="opportunity.created").ToListAsync());
    }

    [Fact]
    public async Task Creation_requires_closed_owned_visit_and_rejects_foreign_evidence()
    {
        await using var factory=new ApiFactory(); var seeded=await Seed(factory,VisitStatus.ReportPending);
        var seller=As(factory,"Seller","opportunity-2");
        var payload=new { title="Oportunidad",description="Detalle",estimatedAmount=(decimal?)null,priority=1,estimatedCloseDate=(string?)null,attachmentIds=Array.Empty<long>() };
        var early=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload); Assert.True(early.StatusCode==HttpStatusCode.Conflict,await early.Content.ReadAsStringAsync());

        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var visit=await db.Visits.FindAsync(seeded.VisitId);visit!.Status=VisitStatus.Closed;await db.SaveChangesAsync();}
        var invalid=payload with { attachmentIds=new[]{9999L} };
        Assert.Equal(HttpStatusCode.BadRequest,(await As(factory,"Seller","opportunity-3").PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",invalid)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,(await As(factory,"Board","opportunity-4").PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload)).StatusCode);
    }

    private static async Task<(long VisitId,long AttachmentId)> Seed(ApiFactory factory,VisitStatus status)
    {
        using var scope=factory.Services.CreateScope();var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit { ClientId=1,ContactId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-2),EndsAt=DateTimeOffset.UtcNow.AddHours(-1),Location="Faena",Objective="Revisar",PlannedActivities="Inspeccionar",Status=status };
        visit.Report=new VisitReport { Summary="Visita realizada",ActivitiesPerformed="Inspección",Needs="Cambio de impulsión",UpdatedById=1 };
        var attachment=new VisitAttachment { UploadedById=1,StoredName=$"{Guid.NewGuid():N}.pdf",OriginalName="levantamiento.pdf",ContentType="application/pdf",SizeBytes=120,Sha256=new string('A',64) };
        visit.Attachments.Add(attachment);db.Visits.Add(visit);await db.SaveChangesAsync();return(visit.Id,attachment.Id);
    }

    private static HttpClient As(ApiFactory factory,string role,string key){var client=factory.CreateClient();client.DefaultRequestHeaders.Add("X-Demo-Role",role);client.DefaultRequestHeaders.Add("Idempotency-Key",key);return client;}
    private sealed record OpportunityResponse(long Id,string Needs,List<AttachmentResponse> Attachments);
    private sealed record AttachmentResponse(long Id,string OriginalName);
}
