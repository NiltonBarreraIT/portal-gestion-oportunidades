using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitTaskStateTests
{
    private sealed class TaskBarrier : SaveChangesInterceptor
    {
        private int arrivals;
        private readonly TaskCompletionSource both = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (data.Context!.ChangeTracker.Entries<VisitTask>().Any(x => x.State == EntityState.Modified))
            {
                if (Interlocked.Increment(ref arrivals) == 2) both.TrySetResult();
                await both.Task.WaitAsync(TimeSpan.FromSeconds(10), cancellationToken);
            }
            return result;
        }
    }

    [Fact]
    public async Task Seller_cannot_change_task_before_visit_closure()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, DateTimeOffset.UtcNow.AddDays(1));

        var response = await As(factory, "Seller").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="InProgress", version=0 });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(0, (await db.VisitTasks.SingleAsync(x => x.Id == taskId)).Version);
        Assert.Equal(VisitStatus.Approved, (await db.Visits.SingleAsync(x => x.Id == visitId)).Status);
    }

    [Fact]
    public async Task Board_can_update_after_start_and_seller_must_use_closure()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, DateTimeOffset.UtcNow.AddHours(-1));

        var board = await As(factory, "Board").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="InProgress", version=0 });
        Assert.Equal("Approved", (await board.Content.ReadFromJsonAsync<TaskResult>())!.VisitStatus);
        var seller = await As(factory, "Seller").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="Completed", version=1 });

        Assert.Equal(HttpStatusCode.Forbidden, seller.StatusCode);
    }

    [Fact]
    public async Task Invalid_transition_permissions_and_stale_version_are_rejected()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, DateTimeOffset.UtcNow.AddDays(1));

        Assert.Equal(HttpStatusCode.Forbidden, (await As(factory, "CommercialManager").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="InProgress", version=0 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await As(factory, "Seller").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="Cancelled", version=0 })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await As(factory, "Board").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="InProgress", version=9 })).StatusCode);
    }

    [Fact]
    public async Task Board_can_reopen_completed_task_as_in_progress_or_pending()
    {
        await using var factory = new ApiFactory();
        var (visitId, taskId) = await Seed(factory, DateTimeOffset.UtcNow.AddHours(-1));
        var board = As(factory, "Board");

        var completed = await board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="Completed", version=0 });
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);

        var inProgress = await board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="InProgress", version=1 });
        Assert.Equal(HttpStatusCode.OK, inProgress.StatusCode);

        await board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="Completed", version=2 });
        var pending = await board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado", new { status="Pending", version=3 });

        Assert.Equal(HttpStatusCode.OK, pending.StatusCode);
        Assert.Equal("Pending", (await pending.Content.ReadFromJsonAsync<TaskResult>())!.Status);
    }

    [Fact]
    public async Task Seller_gets_not_found_when_mutating_another_sellers_task()
    {
        await using var factory=new ApiFactory();
        var (visitId,taskId)=await Seed(factory,DateTimeOffset.UtcNow.AddDays(1));
        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var visit=await db.Visits.SingleAsync(x=>x.Id==visitId);visit.SellerId=2;await db.SaveChangesAsync();}
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"Seller").PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{taskId}/estado",new{status="InProgress",version=0})).StatusCode);
    }

    [Fact]
    public async Task Concurrent_updates_to_different_tasks_are_both_preserved_without_starting_visit()
    {
        await using var factory = new ApiFactory(interceptor: new TaskBarrier());
        var starts = DateTimeOffset.UtcNow.AddDays(1);
        long visitId; long firstId; long secondId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = new Visit { ClientId=1, SellerId=1, StartsAt=starts, EndsAt=starts.AddHours(1), Location="Cliente", Objective="Objetivo", PlannedActivities="", Status=VisitStatus.Approved };
            visit.Tasks.AddRange([new VisitTask { Title="Uno", AssigneeId=1, CreatedById=1 }, new VisitTask { Title="Dos", AssigneeId=1, CreatedById=1 }]);
            db.Add(visit); await db.SaveChangesAsync();
            visitId=visit.Id; firstId=visit.Tasks[0].Id; secondId=visit.Tasks[1].Id;
        }
        var board = As(factory, "Board");

        var responses = await Task.WhenAll(
            board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{firstId}/estado", new { status="InProgress", version=0 }),
            board.PatchAsJsonAsync($"/api/visitas/{visitId}/tareas/{secondId}/estado", new { status="InProgress", version=0 }));

        Assert.All(responses, x => Assert.Equal(HttpStatusCode.OK, x.StatusCode));
        using var verifyScope = factory.Services.CreateScope();
        var verify = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, await verify.VisitTasks.CountAsync(x => x.Status == PortalOportunidades.Api.Domain.TaskStatus.InProgress));
        Assert.Equal(0, await verify.AuditLogs.CountAsync(x => x.Action == "visit.preparation_started"));
    }

    private static HttpClient As(ApiFactory factory, string role)
    {
        var client = factory.CreateClient(); client.DefaultRequestHeaders.Add("X-Demo-Role", role); return client;
    }

    private static async Task<(long VisitId, long TaskId)> Seed(ApiFactory factory, DateTimeOffset starts)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId=1, SellerId=1, StartsAt=starts, EndsAt=starts.AddHours(2), Location="Cliente", Objective="Objetivo", PlannedActivities="", Status=VisitStatus.Approved };
        var task = new VisitTask { Title="Preparar", AssigneeId=1, CreatedById=1 };
        visit.Tasks.Add(task); db.Visits.Add(visit); await db.SaveChangesAsync(); return (visit.Id, task.Id);
    }

    private sealed record TaskResult(long Id, string Status, long Version, string VisitStatus);
}
