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
        Assert.True(json.GetProperty("capabilities").GetProperty("canUpdateTasks").GetBoolean());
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
