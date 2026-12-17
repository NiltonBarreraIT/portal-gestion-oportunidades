using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitDetailTests
{
    [Fact]
    public async Task Report_pending_detail_allows_only_assigned_seller_to_close()
    {
        await using var factory = new ApiFactory();
        long visitId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = new Visit { ClientId=1, SellerId=1, StartsAt=DateTimeOffset.UtcNow.AddHours(-2), EndsAt=DateTimeOffset.UtcNow.AddHours(-1), Location="Cliente", Objective="Objetivo", PlannedActivities="Actividad", Status=VisitStatus.ReportPending };
            db.Visits.Add(visit); await db.SaveChangesAsync(); visitId=visit.Id;
        }

        var seller = factory.CreateClient(); seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var manager = factory.CreateClient(); manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");
        using var sellerJson = JsonDocument.Parse(await seller.GetStringAsync($"/api/visitas/{visitId}"));
        using var managerJson = JsonDocument.Parse(await manager.GetStringAsync($"/api/visitas/{visitId}"));

        Assert.True(sellerJson.RootElement.GetProperty("capabilities").GetProperty("canClose").GetBoolean());
        Assert.False(managerJson.RootElement.GetProperty("capabilities").GetProperty("canClose").GetBoolean());
        Assert.False(sellerJson.RootElement.GetProperty("capabilities").GetProperty("canDownloadReport").GetBoolean());
    }

    [Fact]
    public async Task Closed_detail_exposes_task_resolution_follow_up_and_download_capability()
    {
        await using var factory = new ApiFactory();
        long visitId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var resolvedAt=DateTimeOffset.UtcNow.AddMinutes(-10);
            var visit = new Visit { ClientId=1, SellerId=1, StartsAt=resolvedAt.AddHours(-2), EndsAt=resolvedAt.AddHours(-1), Location="Cliente", Objective="Objetivo", PlannedActivities="Actividad", Status=VisitStatus.Closed };
            var followUp=new VisitTask { Title="Enviar propuesta", AssigneeId=1, CreatedById=1, Origin=TaskOrigin.Field, Status=PortalOportunidades.Api.Domain.TaskStatus.Pending, DueAt=resolvedAt.AddDays(1) };
            var original=new VisitTask { Title="Levantar datos", AssigneeId=1, CreatedById=1, Status=PortalOportunidades.Api.Domain.TaskStatus.Rescheduled, ResolutionNote="Cliente pidió nueva fecha", ResolvedAt=resolvedAt, ResolvedById=1, FollowUpTask=followUp };
            visit.Tasks.AddRange([original,followUp]); db.Visits.Add(visit); await db.SaveChangesAsync(); visitId=visit.Id;
        }
        var seller=factory.CreateClient(); seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");

        using var json=JsonDocument.Parse(await seller.GetStringAsync($"/api/visitas/{visitId}"));
        var task=json.RootElement.GetProperty("tasks").EnumerateArray().Single(x=>x.GetProperty("title").GetString()=="Levantar datos");
        Assert.Equal("Cliente pidió nueva fecha",task.GetProperty("resolutionNote").GetString());
        Assert.Equal("Vendedor Prueba",task.GetProperty("resolvedBy").GetProperty("displayName").GetString());
        Assert.Equal("Enviar propuesta",task.GetProperty("followUpTask").GetProperty("title").GetString());
        Assert.True(json.RootElement.GetProperty("capabilities").GetProperty("canDownloadReport").GetBoolean());
        Assert.False(json.RootElement.GetProperty("capabilities").GetProperty("canClose").GetBoolean());
        Assert.False(json.RootElement.GetProperty("capabilities").GetProperty("canUpdateTasks").GetBoolean());
    }

    [Fact]
    public async Task Detail_contains_actors_tasks_comments_history_and_capabilities()
    {
        await using var factory = new ApiFactory();
        var visitId = await SeedDetail(factory);
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");

        var response = await seller.GetAsync($"/api/visitas/{visitId}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Cliente Prueba", json.GetProperty("client").GetProperty("businessName").GetString());
        Assert.Equal("Vendedor Prueba", json.GetProperty("seller").GetProperty("displayName").GetString());
        Assert.Equal("Gerente Prueba", json.GetProperty("creator").GetProperty("displayName").GetString());
        Assert.Equal("Gerente Prueba", json.GetProperty("approver").GetProperty("displayName").GetString());
        Assert.Equal(3, json.GetProperty("tasks")[0].GetProperty("version").GetInt64());
        Assert.Equal("Avance de tarea", json.GetProperty("tasks")[0].GetProperty("comments")[0].GetProperty("text").GetString());
        Assert.Equal("Comentario general", json.GetProperty("comments")[0].GetProperty("text").GetString());
        Assert.Equal(["primero", "segundo"], json.GetProperty("history").EnumerateArray().Select(x => x.GetProperty("action").GetString()));
        Assert.False(json.GetProperty("capabilities").GetProperty("canUpdateTasks").GetBoolean());
        Assert.True(json.GetProperty("capabilities").GetProperty("canComment").GetBoolean());
        Assert.False(json.GetProperty("capabilities").GetProperty("canAddBoardTask").GetBoolean());
        Assert.False(json.GetProperty("capabilities").GetProperty("canClose").GetBoolean());
    }

    private static async Task<long> SeedDetail(ApiFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var starts = DateTimeOffset.UtcNow.AddDays(1);
        var visit = new Visit { ClientId=1, ContactId=1, SellerId=1, CreatedById=2, ApprovedById=2, StartsAt=starts, EndsAt=starts.AddHours(1), Location="Cliente", Objective="Objetivo", PlannedActivities="Actividad", Status=VisitStatus.Approved, ApprovedAt=DateTimeOffset.UtcNow };
        var task = new VisitTask { Title="Preparar", AssigneeId=1, CreatedById=1, Version=3, Comments=[new VisitTaskComment { AuthorUserId=1, Text="Avance de tarea" }] };
        visit.Tasks.Add(task);
        visit.Comments.Add(new VisitComment { AuthorUserId=1, Text="Comentario general" });
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        db.AuditLogs.AddRange(
            new AuditLog { ActorId="1", ActorName="Vendedor", Action="segundo", EntityType="Visit", EntityId=visit.Id.ToString(), VisitId=visit.Id, CreatedAt=starts.AddMinutes(2) },
            new AuditLog { ActorId="2", ActorName="Gerente", Action="primero", EntityType="Visit", EntityId=visit.Id.ToString(), VisitId=visit.Id, CreatedAt=starts.AddMinutes(1) });
        await db.SaveChangesAsync();
        return visit.Id;
    }
}
