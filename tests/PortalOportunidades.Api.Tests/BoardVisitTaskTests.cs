using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class BoardVisitTaskTests
{
    [Fact]
    public async Task Board_adds_an_idempotent_required_task_assigned_by_server()
    {
        await using var factory=new ApiFactory();
        var (visitId, _)=await VisitCommentTests.Seed(factory, false, DateTimeOffset.UtcNow.AddDays(1));
        var board=As(factory,"Board","board-task-1");

        var first=await board.PostAsJsonAsync($"/api/visitas/{visitId}/tareas",new { description="Confirmar condiciones", dueAt=(DateTimeOffset?)null, assigneeId=99, isRequired=false });
        var replay=await board.PostAsJsonAsync($"/api/visitas/{visitId}/tareas",new { description="Confirmar condiciones", dueAt=(DateTimeOffset?)null, assigneeId=99, isRequired=false });

        Assert.Equal(HttpStatusCode.OK,first.StatusCode); Assert.Equal(HttpStatusCode.OK,replay.StatusCode);
        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var task=await db.VisitTasks.SingleAsync();
        Assert.Equal(1,task.AssigneeId); Assert.Equal(3,task.CreatedById); Assert.Equal(TaskOrigin.Board,task.Origin); Assert.True(task.IsRequired);
        Assert.Equal(VisitStatus.Approved,(await db.Visits.SingleAsync(x=>x.Id==visitId)).Status);
    }

    [Fact]
    public async Task Only_board_adds_post_approval_tasks_and_payload_conflict_is_detected()
    {
        await using var factory=new ApiFactory();
        var (visitId,_)=await VisitCommentTests.Seed(factory,false,DateTimeOffset.UtcNow.AddDays(1));
        Assert.Equal(HttpStatusCode.Forbidden,(await As(factory,"Seller","seller-task").PostAsJsonAsync($"/api/visitas/{visitId}/tareas",new { description="No" })).StatusCode);
        var board=As(factory,"Board","conflict-task");
        Assert.Equal(HttpStatusCode.OK,(await board.PostAsJsonAsync($"/api/visitas/{visitId}/tareas",new { description="Uno" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,(await board.PostAsJsonAsync($"/api/visitas/{visitId}/tareas",new { description="Dos" })).StatusCode);
    }

    private static HttpClient As(ApiFactory factory,string role,string key){var c=factory.CreateClient();c.DefaultRequestHeaders.Add("X-Demo-Role",role);c.DefaultRequestHeaders.Add("Idempotency-Key",key);return c;}
}
