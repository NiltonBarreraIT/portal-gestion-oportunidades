using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using DomainTaskStatus = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitClosureTests
{
    private sealed class ClosureBarrier : SaveChangesInterceptor
    {
        private int arrivals;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<Visit>().Any(x => x.State == EntityState.Modified && x.Entity.Status == VisitStatus.Closed))
            {
                if (Interlocked.Increment(ref arrivals) == 1)
                    await Task.Delay(TimeSpan.FromMilliseconds(250), cancellationToken);
            }
            return result;
        }
    }

    [Fact]
    public async Task Assigned_seller_closes_visit_with_resolutions_followups_and_manager_notification()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var seller = As(factory, "Seller", "close-1");

        var response = await seller.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = await db.Visits.Include(x => x.Report).Include(x => x.Tasks).SingleAsync(x => x.Id == seeded.VisitId);
        Assert.Equal(VisitStatus.Closed, visit.Status);
        Assert.Equal("Resultado confirmado", visit.Report!.Summary);
        var rescheduled = visit.Tasks.Single(x => x.Id == seeded.RescheduledTaskId);
        Assert.Equal(DomainTaskStatus.Rescheduled, rescheduled.Status);
        Assert.Equal("Cliente solicitó nueva fecha", rescheduled.ResolutionNote);
        Assert.True(rescheduled.EvidenceNotApplicable);
        Assert.Equal(seeded.EvidenceId, visit.Tasks.Single(x => x.Id == seeded.CompletedTaskId).EvidenceId);
        Assert.NotNull(rescheduled.ResolvedAt);
        Assert.Equal(1, rescheduled.ResolvedById);
        Assert.NotNull(rescheduled.FollowUpTaskId);
        var followups = await seller.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/tareas?filter=followup");
        var row = followups.GetProperty("rows").EnumerateArray().Single(x =>
            x.GetProperty("id").GetInt64() == rescheduled.FollowUpTaskId);
        Assert.Equal(rescheduled.Title, row.GetProperty("original").GetString());
        Assert.Equal(visit.Id, row.GetProperty("visitId").GetInt64());
        Assert.Contains("Enviar minuta", followups.ToString());
        Assert.Contains(visit.Tasks, x => x.Id == rescheduled.FollowUpTaskId && x.Title == "Retomar levantamiento" && x.Origin == TaskOrigin.Field && x.Status == DomainTaskStatus.Pending);
        Assert.Contains(visit.Tasks, x => x.Title == "Enviar minuta" && x.Origin == TaskOrigin.Field && x.Status == DomainTaskStatus.Pending);
        Assert.Single(db.AuditLogs.Where(x => x.VisitId == seeded.VisitId && x.Action == "visit.closed"));
        Assert.Single(db.Notifications.Where(x => x.RecipientRole == "CommercialManager" && x.Type == "visit.closed"));
        Assert.Single(db.EmailOutbox.Where(x => x.RecipientRole == "CommercialManager" && x.Subject == "Visita cerrada"));
    }

    [Fact]
    public async Task Closure_requires_evidence_or_explicit_exemption_and_rejects_foreign_evidence()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var other = await Seed(factory);
        var request = Request(seeded);
        foreach (var evidenceId in new long?[] { null, other.EvidenceId })
        {
            var invalid = request with { Resolutions = [request.Resolutions[0] with { EvidenceId = evidenceId }, request.Resolutions[1]] };
            var response = await As(factory, "Seller", $"evidence-{evidenceId}")
                .PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", invalid);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains("evidenceId", await response.Content.ReadAsStringAsync());
        }
    }

    [Fact]
    public async Task Closure_is_idempotent_and_changed_payload_conflicts()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var seller = As(factory, "Seller", "same-key");
        var request = Request(seeded);

        var first = await seller.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", request);
        var replay = await seller.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", request);
        var conflict = await seller.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", request with { Summary = "Otro resultado" });

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, await db.VisitTasks.CountAsync(x => x.VisitId == seeded.VisitId && x.Origin == TaskOrigin.Field));
        Assert.Single(db.Notifications.Where(x => x.Type == "visit.closed"));
        Assert.Single(db.AuditLogs.Where(x => x.Action == "visit.closed"));
    }

    [Fact]
    public async Task Same_idempotency_key_can_close_two_different_visits_independently()
    {
        await using var factory = new ApiFactory();
        var firstVisit = await Seed(factory);
        var secondVisit = await Seed(factory);
        var seller = As(factory, "Seller", "shared-across-visits");

        var first = await seller.PostAsJsonAsync($"/api/visitas/{firstVisit.VisitId}/cerrar", Request(firstVisit));
        var second = await seller.PostAsJsonAsync($"/api/visitas/{secondVisit.VisitId}/cerrar", Request(secondVisit));

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(firstVisit.VisitId, (await first.Content.ReadFromJsonAsync<CloseResponse>())!.VisitId);
        Assert.Equal(secondVisit.VisitId, (await second.Content.ReadFromJsonAsync<CloseResponse>())!.VisitId);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, await db.Visits.CountAsync(x => x.Status == VisitStatus.Closed));
        Assert.Equal(2, await db.AuditLogs.CountAsync(x => x.Action == "visit.closed"));
    }

    [Theory]
    [InlineData("CommercialManager")]
    [InlineData("Board")]
    [InlineData("Administrator")]
    public async Task Non_sellers_cannot_close(string role)
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var response = await As(factory, role, $"deny-{role}").PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Foreign_seller_gets_not_found_and_invalid_state_conflicts()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new AppUser { Id=4, EntraObjectId="10000000-0000-0000-0000-000000000004", Email="other@example.test", DisplayName="Otro", Role=UserRole.Seller });
            await db.SaveChangesAsync();
        }
        var foreign = factory.CreateClient();
        foreign.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        foreign.DefaultRequestHeaders.Add("X-Demo-ObjectId", "10000000-0000-0000-0000-000000000004");
        foreign.DefaultRequestHeaders.Add("Idempotency-Key", "foreign");
        Assert.Equal(HttpStatusCode.NotFound, (await foreign.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded))).StatusCode);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Visits.FindAsync(seeded.VisitId))!.Status = VisitStatus.InExecution;
            await db.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Conflict, (await As(factory,"Seller","wrong-state").PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded))).StatusCode);
    }

    [Fact]
    public async Task Stale_version_or_invalid_resolution_does_not_partially_close()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var stale = Request(seeded) with { Resolutions = Request(seeded).Resolutions.Select(x => x.TaskId == seeded.RescheduledTaskId ? x with { Version = 99 } : x).ToArray() };
        Assert.Equal(HttpStatusCode.Conflict, (await As(factory,"Seller","stale").PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", stale)).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = await db.Visits.Include(x => x.Tasks).SingleAsync(x => x.Id == seeded.VisitId);
        Assert.Equal(VisitStatus.ReportPending, visit.Status);
        Assert.DoesNotContain(visit.Tasks, x => x.Origin == TaskOrigin.Field);
        Assert.Empty(db.Notifications.Where(x => x.Type == "visit.closed"));
    }

    [Fact]
    public async Task Idempotency_key_is_required()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");

        var response = await seller.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Explicitly_finished_visit_can_be_closed_before_the_original_scheduled_end()
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Visits.FindAsync(seeded.VisitId))!.EndsAt = DateTimeOffset.UtcNow.AddMinutes(5);
            await db.SaveChangesAsync();
        }

        var response = await As(factory, "Seller", "future-end").PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("Rescheduled", " ", true, "Retomar")]
    [InlineData("Rescheduled", "Motivo", false, "Retomar")]
    [InlineData("Replaced", "Motivo", true, " ")]
    [InlineData("ClosedUnfulfilled", " ", true, null)]
    public async Task Invalid_resolution_semantics_do_not_mutate_the_visit(string status, string justification, bool futureDueAt, string? title)
    {
        await using var factory = new ApiFactory();
        var seeded = await Seed(factory);
        var original = Request(seeded);
        var invalid = original with
        {
            Resolutions =
            [
                original.Resolutions[0],
                original.Resolutions[1] with
                {
                    Status = status,
                    Justification = justification,
                    FollowUpTitle = title,
                    FollowUpDueAt = futureDueAt ? DateTimeOffset.UtcNow.AddDays(1) : DateTimeOffset.UtcNow.AddMinutes(-1)
                }
            ]
        };

        var response = await As(factory, "Seller", $"invalid-{status}-{futureDueAt}")
            .PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", invalid);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = await db.Visits.Include(x => x.Tasks).SingleAsync(x => x.Id == seeded.VisitId);
        Assert.Equal(VisitStatus.ReportPending, visit.Status);
        Assert.DoesNotContain(visit.Tasks, x => x.Origin == TaskOrigin.Field);
        Assert.Empty(db.AuditLogs.Where(x => x.Action == "visit.closed"));
    }

    [Fact]
    public async Task Two_concurrent_closures_commit_once_without_duplicate_side_effects()
    {
        await using var factory = new ApiFactory(interceptor: new ClosureBarrier());
        var seeded = await Seed(factory);
        var first = As(factory, "Seller", "concurrent-one");
        var second = As(factory, "Seller", "concurrent-two");

        var responses = await Task.WhenAll(
            first.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded)),
            second.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", Request(seeded)));

        Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, responses.Select(x => x.StatusCode).Order());
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(2, await db.VisitTasks.CountAsync(x => x.VisitId == seeded.VisitId && x.Origin == TaskOrigin.Field));
        Assert.Single(db.Notifications.Where(x => x.Type == "visit.closed"));
        Assert.Single(db.AuditLogs.Where(x => x.Action == "visit.closed"));
        Assert.Single(db.EmailOutbox.Where(x => x.Subject == "Visita cerrada"));
    }

    [Fact]
    public async Task Concurrent_retries_with_same_key_and_payload_replay_one_closure()
    {
        await using var factory = new ApiFactory(interceptor: new ClosureBarrier());
        var seeded = await Seed(factory);
        var request = Request(seeded);
        var first = As(factory, "Seller", "concurrent-replay");
        var retry = As(factory, "Seller", "concurrent-replay");

        var responses = await Task.WhenAll(
            first.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", request),
            retry.PostAsJsonAsync($"/api/visitas/{seeded.VisitId}/cerrar", request));

        // SQLite can surface the losing optimistic-concurrency write as 409 before that
        // request observes the winner's idempotency row. A provider that exposes the row
        // immediately returns two 200 responses (original + replay). Neither path may be 500.
        Assert.Contains(responses, response => response.StatusCode == HttpStatusCode.OK);
        Assert.All(responses, response => Assert.Contains(response.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
        var successful = await Task.WhenAll(responses.Where(x => x.IsSuccessStatusCode).Select(x => x.Content.ReadFromJsonAsync<CloseResponse>()));
        Assert.All(successful, result => Assert.Equal(seeded.VisitId, result!.VisitId));
        Assert.Single(successful.Select(x => x!.ClosedAt).Distinct());

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(VisitStatus.Closed, (await db.Visits.FindAsync(seeded.VisitId))!.Status);
        Assert.Equal(2, await db.VisitTasks.CountAsync(x => x.VisitId == seeded.VisitId && x.Origin == TaskOrigin.Field));
        Assert.Single(db.IdempotencyRecords.Where(x => x.Operation == $"visit.close:{seeded.VisitId}" && x.Key == "concurrent-replay"));
        Assert.Single(db.AuditLogs.Where(x => x.VisitId == seeded.VisitId && x.Action == "visit.closed"));
        Assert.Single(db.Notifications.Where(x => x.Type == "visit.closed"));
        Assert.Single(db.EmailOutbox.Where(x => x.Subject == "Visita cerrada"));
    }

    private static HttpClient As(ApiFactory factory, string role, string key)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", role);
        client.DefaultRequestHeaders.Add("Idempotency-Key", key);
        return client;
    }

    private static ClosePayload Request(Seeded seeded) => new(
        "Resultado confirmado", "Reunión y levantamiento", "Renovar equipo", "Enviar propuesta", "Cotizar", "Sin novedades",
        [
            new(seeded.CompletedTaskId, 0, "Completed", "Resultado confirmado", null, null, EvidenceId: seeded.EvidenceId),
            new(seeded.RescheduledTaskId, 0, "Rescheduled", "Cliente solicitó nueva fecha", "Retomar levantamiento", DateTimeOffset.UtcNow.AddDays(2), EvidenceNotApplicable: true)
        ],
        [new("Enviar minuta", DateTimeOffset.UtcNow.AddDays(1))]);

    private static async Task<Seeded> Seed(ApiFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId=1, SellerId=1, StartsAt=DateTimeOffset.UtcNow.AddHours(-2), EndsAt=DateTimeOffset.UtcNow.AddHours(-1), Location="Cliente", Objective="Revisión", PlannedActivities="Levantamiento", Status=VisitStatus.ReportPending };
        visit.Tasks.Add(new VisitTask { Title="Cumplida", AssigneeId=1, CreatedById=1, Status=DomainTaskStatus.Completed });
        visit.Tasks.Add(new VisitTask { Title="Reprogramar", AssigneeId=1, CreatedById=1, Status=DomainTaskStatus.InProgress });
        var evidence = new VisitAttachment { Visit = visit, UploadedById = 1, OriginalName = "Minuta.pdf",
            StoredName = Guid.NewGuid() + ".pdf", ContentType = "application/pdf", Sha256 = new string('0', 64), SizeBytes = 10 };
        db.VisitAttachments.Add(evidence);
        await db.SaveChangesAsync();
        return new(visit.Id, visit.Tasks[0].Id, visit.Tasks[1].Id, evidence.Id);
    }

    private sealed record Seeded(long VisitId, long CompletedTaskId, long RescheduledTaskId, long EvidenceId);
    private sealed record ResolutionPayload(long TaskId, long Version, string Status, string? Justification, string? FollowUpTitle, DateTimeOffset? FollowUpDueAt, long? EvidenceId = null, bool EvidenceNotApplicable = false);
    private sealed record NewTaskPayload(string Title, DateTimeOffset? DueAt);
    private sealed record ClosePayload(string Summary, string ActivitiesPerformed, string Needs, string Agreements, string NextSteps, string Observations, ResolutionPayload[] Resolutions, NewTaskPayload[] NewTasks);
    private sealed record CloseResponse(long VisitId, string Status, DateTimeOffset ClosedAt);
}
