using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class DelegatedVisitPlanningTests
{
    [Fact]
    public async Task Retrying_creation_after_a_lost_response_returns_the_same_draft()
    {
        await using var factory = new ApiFactory();
        var client = As(factory, "CommercialManager");
        client.DefaultRequestHeaders.Add("Idempotency-Key", "planning-retry");
        var request = Request(1);
        var first = await client.PostAsJsonAsync("/api/visitas", request);
        var retry = await client.PostAsJsonAsync("/api/visitas", request);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        Assert.Equal((await first.Content.ReadFromJsonAsync<Visit>())!.Id,
            (await retry.Content.ReadFromJsonAsync<Visit>())!.Id);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/visitas", Request(2))).StatusCode);
    }

    [Theory]
    [InlineData("CommercialManager", 2)]
    [InlineData("Administrator", 99)]
    [InlineData("Board", 3)]
    public async Task Supervisor_creates_a_draft_assigned_to_an_active_seller(string role, long creatorId)
    {
        await using var factory = new ApiFactory();
        var response = await As(factory, role).PostAsJsonAsync("/api/visitas", Request(1));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var visit = (await response.Content.ReadFromJsonAsync<Visit>())!;
        Assert.Equal(1, visit.SellerId);
        Assert.Equal(creatorId, visit.CreatedById);
        Assert.All(visit.Tasks, task => Assert.Equal(1, task.AssigneeId));
        Assert.Equal(HttpStatusCode.OK, (await As(factory, role).PostAsync($"/api/visitas/{visit.Id}/enviar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await As(factory, role).PostAsJsonAsync($"/api/visitas/{visit.Id}/aprobar", new { additionalTasks = Array.Empty<object>() })).StatusCode);
    }

    [Theory]
    [InlineData("CommercialManager", 2)]
    [InlineData("Administrator", 99)]
    [InlineData("Board", 3)]
    public async Task Supervisor_can_create_a_visit_assigned_to_self(string role, long userId)
    {
        await using var factory = new ApiFactory();

        var response = await As(factory, role).PostAsJsonAsync("/api/visitas", Request(userId));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var visit = (await response.Content.ReadFromJsonAsync<Visit>())!;
        Assert.Equal(userId, visit.SellerId);
        Assert.Equal(userId, visit.CreatedById);
    }

    [Fact]
    public async Task Seller_cannot_assign_a_visit_to_someone_else()
    {
        await using var factory = new ApiFactory();
        await AddSeller(factory, 7, true);

        var response = await As(factory, "Seller").PostAsJsonAsync("/api/visitas", Request(7));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var visit = (await response.Content.ReadFromJsonAsync<Visit>())!;
        Assert.Equal(1, visit.SellerId);
        Assert.Equal(1, visit.CreatedById);
    }

    [Theory]
    [InlineData(404)]
    [InlineData(8)]
    public async Task Delegated_creation_rejects_an_ineligible_seller(long sellerId)
    {
        await using var factory = new ApiFactory();
        await AddSeller(factory, 8, false);

        var response = await As(factory, "CommercialManager").PostAsJsonAsync("/api/visitas", Request(sellerId));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Only_creator_can_mutate_and_submit_a_delegated_draft()
    {
        await using var factory = new ApiFactory();
        var manager = As(factory, "CommercialManager");
        var created = await manager.PostAsJsonAsync("/api/visitas", Request(1));
        var visit = (await created.Content.ReadFromJsonAsync<Visit>())!;

        Assert.Equal(HttpStatusCode.NotFound, (await As(factory, "Seller").PutAsJsonAsync($"/api/visitas/{visit.Id}", Request(1))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As(factory, "Administrator").DeleteAsync($"/api/visitas/{visit.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsync($"/api/visitas/{visit.Id}/enviar", null)).StatusCode);
    }

    [Fact]
    public async Task Only_creator_can_correct_and_resubmit_a_delegated_visit()
    {
        await using var factory = new ApiFactory();
        var manager = As(factory, "CommercialManager");
        var created = await manager.PostAsJsonAsync("/api/visitas", Request(1));
        var visit = (await created.Content.ReadFromJsonAsync<Visit>())!;
        await manager.PostAsync($"/api/visitas/{visit.Id}/enviar", null);
        await As(factory, "Administrator").PostAsJsonAsync($"/api/visitas/{visit.Id}/solicitar-correccion", new { reason = "Ajustar objetivo" });

        Assert.Equal(HttpStatusCode.NotFound, (await As(factory, "Seller").PutAsJsonAsync($"/api/visitas/{visit.Id}", Request(1))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PutAsJsonAsync($"/api/visitas/{visit.Id}", Request(1))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsync($"/api/visitas/{visit.Id}/enviar", null)).StatusCode);
    }

    [Fact]
    public async Task Delegating_roles_list_all_active_real_users()
    {
        await using var factory = new ApiFactory();
        await AddSeller(factory, 7, true);
        await AddSeller(factory, 8, false);

        var response = await As(factory, "Board").GetAsync("/api/actores/vendedores");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var sellers = await response.Content.ReadFromJsonAsync<List<EligibleSeller>>();
        Assert.Equal([1L, 2L, 3L, 7L, 99L], sellers!.Select(x => x.Id).Order());
        Assert.Equal(HttpStatusCode.Forbidden, (await As(factory, "Seller").GetAsync("/api/actores/vendedores")).StatusCode);
    }

    private static HttpClient As(ApiFactory factory, string role)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", role);
        return client;
    }

    private static object Request(long? sellerId)
    {
        var starts = DateTimeOffset.UtcNow.AddDays(2);
        return new { sellerId, clientId = 1, contactId = 1, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = new[] { new { title = "Preparar" } } };
    }

    private static async Task AddSeller(ApiFactory factory, long id, bool active)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new AppUser { Id=id, EntraObjectId=$"seller-{id}", Email=$"seller{id}@test.cl", DisplayName=$"Seller {id}", Role=UserRole.Seller, IsActive=active });
        await db.SaveChangesAsync();
    }

    private sealed record EligibleSeller(long Id, string DisplayName);
}
