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
    public async Task Create_visit_uses_authenticated_seller()
    {
        await using var factory = new ApiFactory();
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var starts = DateTimeOffset.UtcNow.AddDays(2);

        var response = await seller.PostAsJsonAsync("/api/visitas", new { clientId = 1, contactId = 1, sellerId = 999, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = new[] { new { title = "Preparar" } } });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var visit = await response.Content.ReadFromJsonAsync<Visit>();
        Assert.NotNull(visit);
        Assert.Equal(1, visit.SellerId);
        Assert.All(visit.Tasks, task => { Assert.Equal(1, task.AssigneeId); Assert.Equal(1, task.CreatedById); });
    }

    [Fact]
    public async Task Edit_visit_assigns_seller_tasks_to_authenticated_actor()
    {
        await using var factory = new ApiFactory();
        long visitId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = new Visit { ClientId = 1, SellerId = 99, StartsAt = DateTimeOffset.UtcNow.AddDays(2), EndsAt = DateTimeOffset.UtcNow.AddDays(2).AddHours(1), Location = "Cliente", Objective = "Objetivo", PlannedActivities = "Actividad" };
            db.Visits.Add(visit);
            await db.SaveChangesAsync();
            visitId = visit.Id;
        }
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var starts = DateTimeOffset.UtcNow.AddDays(3);

        var response = await seller.PutAsJsonAsync($"/api/visitas/{visitId}", new { clientId = 1, contactId = 1, sellerId = 999, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = new[] { new { title = "Nueva tarea" } } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var verifyScope = factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var saved = await verifyDb.Visits.Include(x => x.Tasks).SingleAsync(x => x.Id == visitId);
        var sellerTask = Assert.Single(saved.Tasks, task => task.Origin == TaskOrigin.Seller);
        Assert.Equal(1, sellerTask.AssigneeId);
        Assert.Equal(1, sellerTask.CreatedById);
    }

    [Fact]
    public async Task Approve_visit_uses_authenticated_manager_and_assigns_tasks_to_seller()
    {
        await using var factory = new ApiFactory();
        var starts = DateTimeOffset.UtcNow.AddDays(2);
        long visitId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = new Visit { ClientId = 1, SellerId = 1, StartsAt = starts, EndsAt = starts.AddHours(1), Location = "Cliente", Objective = "Objetivo", PlannedActivities = "Actividad", Status = VisitStatus.PendingApproval };
            db.Visits.Add(visit);
            await db.SaveChangesAsync();
            visitId = visit.Id;
        }
        var manager = factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");

        var response = await manager.PostAsJsonAsync($"/api/visitas/{visitId}/aprobar", new { managerId = 999, additionalTasks = new[] { new { title = "Comparativo", assigneeId = 999 } } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var verifyScope = factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var saved = await verifyDb.Visits.Include(x => x.Tasks).SingleAsync(x => x.Id == visitId);
        Assert.Equal(2, saved.ApprovedById);
        var managerTask = Assert.Single(saved.Tasks, task => task.Origin == TaskOrigin.Manager);
        Assert.Equal(2, managerTask.CreatedById);
        Assert.Equal(saved.SellerId, managerTask.AssigneeId);
    }

    [Fact]
    public async Task Entra_oid_actor_can_read_and_mark_personal_notification_and_still_sees_role_notifications()
    {
        await using var factory = new ApiFactory();
        long personalId;
        long roleId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var personal = new Notification { RecipientUserId = 1, Type = "personal", Title = "Personal", Message = "Para el vendedor" };
            var role = new Notification { RecipientRole = "Seller", Type = "role", Title = "Rol", Message = "Para vendedores" };
            db.Notifications.AddRange(personal, role);
            await db.SaveChangesAsync();
            personalId = personal.Id;
            roleId = role.Id;
        }

        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        seller.DefaultRequestHeaders.Add("X-Demo-ObjectId", "10000000-0000-0000-0000-000000000001");
        var response = await seller.GetAsync("/api/notificaciones");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var notifications = await response.Content.ReadFromJsonAsync<List<Notification>>();
        Assert.NotNull(notifications);
        Assert.Contains(notifications, notification => notification.Id == personalId);
        Assert.Contains(notifications, notification => notification.Id == roleId);
        Assert.Equal(HttpStatusCode.NoContent, (await seller.PostAsync($"/api/notificaciones/{personalId}/leer", null)).StatusCode);
        using var verifyScope = factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.NotNull((await verifyDb.Notifications.SingleAsync(notification => notification.Id == personalId)).ReadAt);
    }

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
