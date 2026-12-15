using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitLifecycleTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Missed_visit_can_be_cancelled_with_comment_or_rescheduled_for_approval(bool reschedule)
    {
        await using var factory = new ApiFactory();
        var now = DateTimeOffset.UtcNow;
        var id = await Seed(factory, now.AddHours(-2), now.AddHours(-1));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = (await db.Visits.FindAsync(id))!;
            visit.Status = VisitStatus.ReportPending;
            db.AuditLogs.Add(new AuditLog {
                VisitId = id, EntityId = id.ToString(), EntityType = "Visit",
                Action = "visit.report_pending", ActorId = "system", ActorName = "Sistema"
            });
            await db.SaveChangesAsync();
        }
        using var seller = As(factory,"Seller");
        var path = $"/api/visitas/{id}";
        var detail = await seller.GetFromJsonAsync<System.Text.Json.JsonElement>(path);
        Assert.True(detail.GetProperty("capabilities").GetProperty("canRescheduleVisit").GetBoolean());
        var response = reschedule
            ? await seller.PostAsJsonAsync(path + "/reagendar", new { startsAt = now.AddDays(1), endsAt = now.AddDays(1).AddHours(1) })
            : await seller.PostAsJsonAsync(path + "/anular", new { reason = "El cliente no pudo asistir." });
        response.EnsureSuccessStatusCode();
        var result = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal(id, result.GetProperty("id").GetInt64());
        Assert.Equal((int)(reschedule ? VisitStatus.PendingApproval : VisitStatus.Cancelled), result.GetProperty("status").GetInt32());
        if (!reschedule)
            Assert.Equal("El cliente no pudo asistir.", result.GetProperty("comments")[0].GetProperty("text").GetString());
    }

    [Fact]
    public async Task Assigned_seller_can_start_and_finish_visit_explicitly()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory,DateTimeOffset.UtcNow.AddMinutes(-10),DateTimeOffset.UtcNow.AddHours(1));
        var seller=As(factory,"Seller");

        var started=await seller.PostAsync($"/api/visitas/{visitId}/iniciar",null);
        Assert.Equal(HttpStatusCode.OK,started.StatusCode);
        Assert.Equal((int)VisitStatus.InExecution,(await started.Content.ReadFromJsonAsync<LifecycleResult>())!.Status);

        var finished=await seller.PostAsync($"/api/visitas/{visitId}/finalizar",null);
        Assert.Equal(HttpStatusCode.OK,finished.StatusCode);
        Assert.Equal((int)VisitStatus.ReportPending,(await finished.Content.ReadFromJsonAsync<LifecycleResult>())!.Status);

        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(VisitStatus.ReportPending,(await db.Visits.FindAsync(visitId))!.Status);
        Assert.Equal(1,await db.AuditLogs.CountAsync(x=>x.Action=="visit.execution_started"));
        Assert.Equal(1,await db.AuditLogs.CountAsync(x=>x.Action=="visit.execution_finished"));
    }

    [Fact]
    public async Task Visit_cannot_start_early_and_supervisor_cannot_control_seller_execution()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory,DateTimeOffset.UtcNow.AddHours(1),DateTimeOffset.UtcNow.AddHours(2));

        Assert.Equal(HttpStatusCode.Conflict,(await As(factory,"Seller").PostAsync($"/api/visitas/{visitId}/iniciar",null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"CommercialManager").PostAsync($"/api/visitas/{visitId}/iniciar",null)).StatusCode);
    }

    [Fact]
    public async Task Assigned_seller_can_cancel_visit_with_a_required_reason_and_it_is_audited()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory,DateTimeOffset.UtcNow.AddMinutes(-10),DateTimeOffset.UtcNow.AddHours(1));
        var response=await As(factory,"Seller").PostAsJsonAsync($"/api/visitas/{visitId}/anular",new { reason="El cliente solicitó suspender la visita." });

        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        Assert.Equal((int)VisitStatus.Cancelled,(await response.Content.ReadFromJsonAsync<LifecycleResult>())!.Status);

        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=await db.Visits.FindAsync(visitId);
        Assert.Equal(VisitStatus.Cancelled,visit!.Status);
        Assert.Equal("El cliente solicitó suspender la visita.",visit.DecisionNote);
        var audit=await db.AuditLogs.SingleAsync(x=>x.VisitId==visitId&&x.Action=="Visita anulada");
        Assert.Contains("El cliente solicitó suspender la visita.",audit.Details);
    }

    [Fact]
    public async Task Cancelling_requires_a_reason_and_only_the_assigned_seller_can_do_it()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory,DateTimeOffset.UtcNow.AddMinutes(-10),DateTimeOffset.UtcNow.AddHours(1));

        Assert.Equal(HttpStatusCode.BadRequest,(await As(factory,"Seller").PostAsJsonAsync($"/api/visitas/{visitId}/anular",new { reason=" " })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"CommercialManager").PostAsJsonAsync($"/api/visitas/{visitId}/anular",new { reason="Suspensión" })).StatusCode);
    }

    private static async Task<long> Seed(ApiFactory factory,DateTimeOffset startsAt,DateTimeOffset endsAt)
    {
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit { ClientId=1,SellerId=1,CreatedById=1,StartsAt=startsAt,EndsAt=endsAt,Location="Cliente",Objective="Revisión",PlannedActivities="Levantamiento",Status=VisitStatus.InPreparation };
        db.Visits.Add(visit);await db.SaveChangesAsync();return visit.Id;
    }
    private static HttpClient As(ApiFactory factory,string role){var client=factory.CreateClient();client.DefaultRequestHeaders.Add("X-Demo-Role",role);return client;}
    private sealed record LifecycleResult(int Status);
}
