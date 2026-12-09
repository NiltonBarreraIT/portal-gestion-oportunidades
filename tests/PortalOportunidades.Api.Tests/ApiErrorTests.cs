using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Tests;

public sealed class ApiErrorTests
{
    [Fact]
    public async Task Seller_approval_denial_uses_forbidden_problem()
    {
        await using var factory = new ApiFactory();
        var visitId = await CreateVisit(factory, VisitStatus.PendingApproval);
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");

        var response = await seller.PostAsJsonAsync($"/api/visitas/{visitId}/aprobar", new { additionalTasks = Array.Empty<object>() });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var problem = await ReadProblem(response);
        Assert.Equal("forbidden", problem.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Editing_approved_visit_uses_visit_not_editable_problem()
    {
        await using var factory = new ApiFactory();
        var visitId = await CreateVisit(factory, VisitStatus.Approved);
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var starts = DateTimeOffset.UtcNow.AddDays(3);

        var response = await seller.PutAsJsonAsync($"/api/visitas/{visitId}", new { clientId = 1, contactId = 1, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = Array.Empty<object>() });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        using var problem = await ReadProblem(response);
        Assert.Equal("visit_not_editable", problem.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Missing_api_route_returns_not_found_problem()
    {
        await using var factory = new ApiFactory();
        var response = await factory.CreateClient().GetAsync("/api/route-that-does-not-exist");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.StartsWith("application/problem+json", response.Content.Headers.ContentType?.ToString());
        using var problem = await ReadProblem(response);
        Assert.Equal(404, problem.RootElement.GetProperty("status").GetInt32());
        Assert.Equal("not_found", problem.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Unexpected_api_exception_returns_safe_server_problem()
    {
        await using var factory = new ApiFactory(throwFromActorAccessor: true);
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");

        var response = await seller.GetAsync("/api/notificaciones");

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Synthetic Npgsql failure", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Exception", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("stack trace", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(" at ", body, StringComparison.Ordinal);
        using var problem = JsonDocument.Parse(body);
        Assert.Equal(500, problem.RootElement.GetProperty("status").GetInt32());
        Assert.Equal("internal_error", problem.RootElement.GetProperty("code").GetString());
    }

    private static async Task<long> CreateVisit(ApiFactory factory, VisitStatus status)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId = 1, SellerId = 1, StartsAt = DateTimeOffset.UtcNow.AddDays(2), EndsAt = DateTimeOffset.UtcNow.AddDays(2).AddHours(1), Location = "Cliente", Objective = "Objetivo", PlannedActivities = "Actividad", Status = status };
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        return visit.Id;
    }

    private static async Task<JsonDocument> ReadProblem(HttpResponseMessage response)
    {
        Assert.StartsWith("application/problem+json", response.Content.Headers.ContentType?.ToString());
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }

    public sealed class ThrowingActorAccessor : ICurrentActorAccessor
    {
        public Task<CurrentActor?> GetAsync(ClaimsPrincipal principal, CancellationToken cancellationToken = default) =>
            throw new InvalidOperationException("Synthetic Npgsql failure with stack trace marker");
    }
}
