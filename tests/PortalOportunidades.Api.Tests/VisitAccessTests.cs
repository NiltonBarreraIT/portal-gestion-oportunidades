using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitAccessTests
{
    [Fact]
    public async Task Seller_lists_only_own_visits()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var seller = AsRole(factory, "Seller");

        var response = await seller.GetAsync("/api/visitas");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var visits = await response.Content.ReadFromJsonAsync<List<Visit>>();
        Assert.NotNull(visits);
        Assert.Equal([ids.Own], visits.Select(x => x.Id));
    }

    [Fact]
    public async Task Seller_cannot_get_edit_delete_or_submit_another_sellers_visit()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var seller = AsRole(factory, "Seller");
        var request = ValidRequest();

        Assert.Equal(HttpStatusCode.NotFound, (await seller.GetAsync($"/api/visitas/{ids.Other}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await seller.PutAsJsonAsync($"/api/visitas/{ids.Other}", request)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await seller.DeleteAsync($"/api/visitas/{ids.Other}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await seller.PostAsync($"/api/visitas/{ids.Other}/enviar", null)).StatusCode);
    }

    [Fact]
    public async Task Manager_lists_all_visits()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var manager = AsRole(factory, "CommercialManager");

        var response = await manager.GetAsync("/api/visitas");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var visits = await response.Content.ReadFromJsonAsync<List<Visit>>();
        Assert.NotNull(visits);
        Assert.Equal(new[] { ids.Own, ids.Other }.Order(), visits.Select(x => x.Id).Order());
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync($"/api/visitas/{ids.Other}")).StatusCode);
    }

    [Fact]
    public async Task Manager_cannot_create_edit_delete_or_send_seller_planning()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var manager = AsRole(factory, "CommercialManager");

        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsJsonAsync("/api/visitas", ValidRequest())).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.DeleteAsync($"/api/visitas/{ids.Own}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PostAsync($"/api/visitas/{ids.Own}/enviar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PutAsJsonAsync($"/api/visitas/{ids.Own}", ValidRequest())).StatusCode);
    }

    [Fact]
    public async Task Admin_can_create_and_manage_other_sellers_drafts()
    {
        using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var admin = AsRole(factory, "Administrator");
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/visitas", ValidRequest())).StatusCode);
        var updated = await admin.PutAsJsonAsync($"/api/visitas/{ids.Own}", ValidRequest());
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal(1, (await updated.Content.ReadFromJsonAsync<Visit>())!.SellerId);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/visitas/{ids.Own}/enviar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/visitas/{ids.Other}")).StatusCode);
    }

    [Fact]
    public async Task Admin_edit_keeps_recreated_planning_tasks_assigned_to_the_visit_seller()
    {
        await using var factory = new ApiFactory();
        var seller = AsRole(factory, "Seller");
        var created = await seller.PostAsJsonAsync("/api/visitas", ValidRequest("Tarea original"));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var draft = (await created.Content.ReadFromJsonAsync<Visit>())!;
        var original = Assert.Single(draft.Tasks);
        Assert.Equal(draft.SellerId, original.AssigneeId);

        var admin = AsRole(factory, "Administrator");
        var updated = await admin.PutAsJsonAsync($"/api/visitas/{draft.Id}", ValidRequest("Tarea corregida", "Tarea nueva"));
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = await db.Visits.Include(x => x.Tasks).SingleAsync(x => x.Id == draft.Id);
        Assert.Equal(draft.SellerId, visit.SellerId);
        Assert.Equal(new[] { "Tarea corregida", "Tarea nueva" }, visit.Tasks.Select(x => x.Title).Order());
        Assert.All(visit.Tasks, task =>
        {
            Assert.Equal(TaskOrigin.Seller, task.Origin);
            Assert.Equal(visit.SellerId, task.AssigneeId);
        });
    }

    [Fact]
    public async Task Approved_visit_rejects_update_delete_and_resubmit()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory, ownStatus: VisitStatus.Approved);
        var seller = AsRole(factory, "Seller");

        Assert.Equal(HttpStatusCode.Conflict, (await seller.PutAsJsonAsync($"/api/visitas/{ids.Own}", ValidRequest())).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await seller.DeleteAsync($"/api/visitas/{ids.Own}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await seller.PostAsync($"/api/visitas/{ids.Own}/enviar", null)).StatusCode);
    }

    private static HttpClient AsRole(ApiFactory factory, string role)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", role);
        return client;
    }

    private static object ValidRequest(params string[] taskTitles)
    {
        var starts = DateTimeOffset.UtcNow.AddDays(3);
        return new { clientId = 1, contactId = 1, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = taskTitles.Select(title => new { title }) };
    }

    private static async Task<(long Own, long Other)> SeedVisits(ApiFactory factory, VisitStatus ownStatus = VisitStatus.Draft)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var own = NewVisit(1, ownStatus);
        var otherSeller = new AppUser { Id = 7, EntraObjectId = "other-seller", Email = "other-seller@example.test", DisplayName = "Otra vendedora", Role = UserRole.Seller };
        db.Users.Add(otherSeller);
        var other = NewVisit(otherSeller.Id);
        db.Visits.AddRange(own, other);
        await db.SaveChangesAsync();
        return (own.Id, other.Id);
    }

    private static Visit NewVisit(long sellerId, VisitStatus status = VisitStatus.Draft)
    {
        var starts = DateTimeOffset.UtcNow.AddDays(2);
        return new Visit { ClientId = 1, SellerId = sellerId, StartsAt = starts, EndsAt = starts.AddHours(1), Location = "Cliente", Objective = "Objetivo", PlannedActivities = "Actividad", Status = status };
    }
}
