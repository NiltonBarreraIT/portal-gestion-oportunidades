using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class ConcurrentDecisionTests
{
    // Hold both request contexts after each has observed PendingApproval.
    private sealed class DecisionBarrier : SaveChangesInterceptor
    {
        private int arrivals;
        private readonly TaskCompletionSource both = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (data.Context!.ChangeTracker.Entries<Visit>().Any(x => x.State == EntityState.Modified))
            {
                if (Interlocked.Increment(ref arrivals) == 2) both.TrySetResult();
                await both.Task.WaitAsync(TimeSpan.FromSeconds(10), cancellationToken);
            }
            return result;
        }
    }

    [Fact]
    public async Task Two_submissions_of_a_draft_emit_one_notification()
    {
        using var factory = new ApiFactory(interceptor: new DecisionBarrier());
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId=1, SellerId=1, Location="Oficina", Objective="Visita", PlannedActivities="" };
        db.Add(visit);
        await db.SaveChangesAsync();
        var seller = factory.CreateClient();
        var path = $"/api/visitas/{visit.Id}/enviar";
        var responses = await Task.WhenAll(seller.PostAsync(path, null), seller.PostAsync(path, null));
        Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, responses.Select(x => x.StatusCode).Order());
        Assert.Equal(1, await db.Notifications.CountAsync());
        Assert.Equal(1, await db.AuditLogs.CountAsync());
        Assert.Equal(1, await db.EmailOutbox.CountAsync());
    }

    [Theory]
    [InlineData("aprobar", "aprobar")]
    [InlineData("rechazar", "solicitar-correccion")]
    [InlineData("aprobar", "rechazar")]
    public async Task Only_one_concurrent_decision_commits(string first, string second)
    {
        using var factory = new ApiFactory(interceptor: new DecisionBarrier());
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId=1, SellerId=1, Location="Cliente", Objective="Revisar", PlannedActivities="", Status=VisitStatus.PendingApproval };
        db.Visits.Add(visit);
        await db.SaveChangesAsync();

        var manager = factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");
        var body = new { additionalTasks = new[] { new { title="Tarea única" } }, reason="Motivo" };
        var responses = await Task.WhenAll(new[] { first, second }.Select(d =>
            manager.PostAsJsonAsync($"/api/visitas/{visit.Id}/{d}", body)));
        Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, responses.Select(x => x.StatusCode).Order());
        Assert.Equal("application/problem+json", responses.Single(x => x.StatusCode == HttpStatusCode.Conflict).Content.Headers.ContentType?.MediaType);

        var winner = (await responses.Single(x => x.IsSuccessStatusCode).Content.ReadFromJsonAsync<Visit>())!;
        var approved = winner.Status == VisitStatus.Approved;
        Assert.Equal(winner.Status, (await db.Visits.AsNoTracking().SingleAsync()).Status);
        Assert.Equal(approved ? 2 : 1, await db.Notifications.CountAsync());
        Assert.Equal(approved ? 2 : 1, await db.AuditLogs.CountAsync());
        Assert.Equal(1, await db.EmailOutbox.CountAsync());
        Assert.Equal(approved ? 1 : 0, await db.VisitTasks.CountAsync());
    }
}
