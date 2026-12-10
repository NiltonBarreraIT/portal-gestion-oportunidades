using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitCommentTests
{
    [Fact]
    public async Task Seller_general_comment_without_tasks_starts_preparation_and_is_idempotent()
    {
        await using var factory = new ApiFactory();
        var (visitId, _) = await Seed(factory, withTask:false, DateTimeOffset.UtcNow.AddDays(1));
        var seller = As(factory, "Seller", "general-1");

        var first = await seller.PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text="Avance general" });
        var replay = await seller.PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text="Avance general" });

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Single(db.VisitComments);
        Assert.Equal(VisitStatus.InPreparation, (await db.Visits.SingleAsync(x => x.Id == visitId)).Status);
        Assert.Empty(db.Notifications);
        Assert.Empty(db.EmailOutbox);
    }

    [Fact]
    public async Task Board_task_comment_is_recorded_without_changing_visit_status()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, withTask:true, DateTimeOffset.UtcNow.AddHours(-1));

        var response = await As(factory, "Board", "task-comment-1").PostAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/comentarios", new { text="Validar antecedentes" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Single(db.VisitTaskComments);
        Assert.Equal(VisitStatus.Approved, (await db.Visits.SingleAsync(x => x.Id == visitId)).Status);
    }

    [Fact]
    public async Task Comments_validate_text_permissions_and_idempotency_conflicts()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, withTask:true, DateTimeOffset.UtcNow.AddDays(1));

        Assert.Equal(HttpStatusCode.BadRequest, (await As(factory, "Seller", "empty").PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text="  " })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await As(factory, "Seller", "long").PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text=new string('x', 2001) })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(factory, "CommercialManager", "manager").PostAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/comentarios", new { text="No permitido" })).StatusCode);
        var seller = As(factory, "Seller", "same-key");
        Assert.Equal(HttpStatusCode.OK, (await seller.PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text="Uno" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await seller.PostAsJsonAsync($"/api/visitas/{visitId}/comentarios", new { text="Dos" })).StatusCode);
    }

    [Fact]
    public async Task Seller_gets_not_found_for_comments_on_another_sellers_visit()
    {
        await using var factory=new ApiFactory();var (visitId,taskId)=await Seed(factory,true,DateTimeOffset.UtcNow.AddDays(1));
        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var visit=await db.Visits.SingleAsync(x=>x.Id==visitId);visit.SellerId=2;await db.SaveChangesAsync();}
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"Seller","foreign-general").PostAsJsonAsync($"/api/visitas/{visitId}/comentarios",new{text="avance"})).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"Seller","foreign-task").PostAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/comentarios",new{text="avance"})).StatusCode);
    }

    private static HttpClient As(ApiFactory factory, string role, string key)
    {
        var client=factory.CreateClient(); client.DefaultRequestHeaders.Add("X-Demo-Role", role); client.DefaultRequestHeaders.Add("Idempotency-Key", key); return client;
    }

    internal static async Task<(long VisitId,long TaskId)> Seed(ApiFactory factory, bool withTask, DateTimeOffset starts)
    {
        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit { ClientId=1, SellerId=1, StartsAt=starts, EndsAt=starts.AddHours(2), Location="Cliente", Objective="Objetivo", PlannedActivities="", Status=VisitStatus.Approved };
        if(withTask) visit.Tasks.Add(new VisitTask { Title="Preparar", AssigneeId=1, CreatedById=1 });
        db.Add(visit); await db.SaveChangesAsync(); return (visit.Id, visit.Tasks.FirstOrDefault()?.Id ?? 0);
    }
}
