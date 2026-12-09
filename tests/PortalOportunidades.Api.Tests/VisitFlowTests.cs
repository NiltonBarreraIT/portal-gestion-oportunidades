using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitFlowTests
{
    [Fact]
    public async Task Complete_flow_creates_notifications_audit_and_email_outbox()
    {
        await using var factory=new ApiFactory();
        var seller=factory.CreateClient(); seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");
        var starts=DateTimeOffset.UtcNow.AddDays(2); var ends=starts.AddHours(1);
        var create=await seller.PostAsJsonAsync("/api/visitas",new { clientId=1, contactId=1, sellerId=1, startsAt=starts, endsAt=ends, location="Oficina cliente", objective="Levantar necesidad", plannedActivities="Reunión técnica", tasks=new[]{new{title="Preparar presentación",dueAt=starts.AddDays(-1)}} });
        Assert.True(create.StatusCode==HttpStatusCode.Created,await create.Content.ReadAsStringAsync());
        var visit=await create.Content.ReadFromJsonAsync<Visit>(); Assert.NotNull(visit);
        Assert.Equal(HttpStatusCode.OK,(await seller.PostAsync($"/api/visitas/{visit.Id}/enviar",null)).StatusCode);

        var manager=factory.CreateClient(); manager.DefaultRequestHeaders.Add("X-Demo-Role","CommercialManager");
        var approve=await manager.PostAsJsonAsync($"/api/visitas/{visit.Id}/aprobar",new { managerId=2, additionalTasks=new[]{new{title="Incluir comparativo",assigneeId=1,dueAt=starts.AddDays(-1)}} });
        Assert.Equal(HttpStatusCode.OK,approve.StatusCode);

        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var saved=await db.Visits.Include(x=>x.Tasks).SingleAsync(x=>x.Id==visit.Id);
        Assert.Equal(VisitStatus.Approved,saved.Status); Assert.Contains(saved.Tasks,x=>x.Origin==TaskOrigin.Manager&&x.IsRequired);
        Assert.True(await db.Notifications.CountAsync()>=3); Assert.True(await db.AuditLogs.CountAsync()>=3); Assert.True(await db.EmailOutbox.CountAsync()>=2);
    }

    [Fact]
    public async Task Seller_cannot_approve_visits()
    {
        await using var factory=new ApiFactory(); long visitId;
        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var visit=new Visit{ClientId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddDays(1),EndsAt=DateTimeOffset.UtcNow.AddDays(1).AddHours(1),Location="Cliente",Objective="Objetivo",PlannedActivities="Actividad",Status=VisitStatus.PendingApproval};db.Visits.Add(visit);await db.SaveChangesAsync();visitId=visit.Id;}
        var seller=factory.CreateClient(); seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");
        var response=await seller.PostAsJsonAsync($"/api/visitas/{visitId}/aprobar",new{managerId=2,additionalTasks=Array.Empty<object>()});
        Assert.Equal(HttpStatusCode.Forbidden,response.StatusCode);
    }

    [Fact]
    public async Task Visit_rejects_invalid_time_range()
    {
        await using var factory=new ApiFactory(); var client=factory.CreateClient(); client.DefaultRequestHeaders.Add("X-Demo-Role","Seller"); var time=DateTimeOffset.UtcNow.AddDays(1);
        var response=await client.PostAsJsonAsync("/api/visitas",new{clientId=1,contactId=1,sellerId=1,startsAt=time,endsAt=time.AddMinutes(-30),location="Cliente",objective="Objetivo",plannedActivities="Actividad",tasks=Array.Empty<object>()});
        Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode);
    }

    [Fact]
    public async Task Visit_accepts_chile_offset_and_persists_dates_as_utc()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var starts = new DateTimeOffset(2026, 12, 10, 9, 30, 0, TimeSpan.FromHours(-3));
        var ends = starts.AddHours(1);

        var response = await client.PostAsJsonAsync("/api/visitas", new
        {
            clientId = 1,
            contactId = 1,
            sellerId = 1,
            startsAt = starts,
            endsAt = ends,
            location = "Cliente",
            objective = "Objetivo",
            plannedActivities = "Actividad",
            tasks = new[] { new { title = "Preparar visita", dueAt = starts.AddDays(-1) } }
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var visit = await response.Content.ReadFromJsonAsync<Visit>();
        Assert.NotNull(visit);
        Assert.Equal(TimeSpan.Zero, visit.StartsAt.Offset);
        Assert.Equal(starts.UtcDateTime, visit.StartsAt.UtcDateTime);
        Assert.All(visit.Tasks, task => Assert.Equal(TimeSpan.Zero, task.DueAt?.Offset));
    }
}
