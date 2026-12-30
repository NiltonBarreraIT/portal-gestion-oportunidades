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
    public async Task Calendar_shows_only_assigned_visits_to_seller_and_all_to_admin()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var seller = AsRole(factory, "Seller");
        var admin = AsRole(factory, "Administrator");
        var own = await seller.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/visitas?calendar=true");
        Assert.Equal(ids.Own, Assert.Single(own.EnumerateArray()).GetProperty("id").GetInt64());
        var all = await admin.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/visitas?calendar=true");
        Assert.Equal(2, all.GetArrayLength());
        var other = all.EnumerateArray().Single(v => v.GetProperty("id").GetInt64() == ids.Other);
        Assert.Equal("Otra vendedora", other.GetProperty("sellerName").GetString());
        var clientId = own[0].GetProperty("clientId").GetInt64();
        var history = await seller.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/visitas?calendar=true&clientId={clientId}");
        Assert.Equal(ids.Own, Assert.Single(history.EnumerateArray()).GetProperty("id").GetInt64());
        var empty = await admin.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/visitas?calendar=true&clientId=99999");
        Assert.Empty(empty.EnumerateArray());
    }

    [Fact]
    public async Task Calendar_includes_visits_where_seller_is_an_attendee()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Visits.Single(v => v.Id == ids.Other).Attendees.Add(new VisitAttendee {
            AddedById = 7,
            DirectoryUser = new DirectoryUser {
                ExternalId = 200, AppUserId = 1, DisplayName = "Asistente", Email = "asistente@example.test"
            }
        });
        await db.SaveChangesAsync();
        var seller = AsRole(factory, "Seller");
        var calendar = await seller.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/visitas?calendar=true");
        Assert.Equal(2, calendar.GetArrayLength());
        Assert.False(calendar.EnumerateArray().Single(v => v.GetProperty("id").GetInt64() == ids.Own)
            .GetProperty("isAttendee").GetBoolean());
        var invited = calendar.EnumerateArray().Single(v => v.GetProperty("id").GetInt64() == ids.Other);
        Assert.True(invited.GetProperty("isAttendee").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await seller.GetAsync($"/api/visitas/{ids.Other}")).StatusCode);
    }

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
    public async Task Manager_can_create_delegated_but_cannot_mutate_another_creators_draft()
    {
        await using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var manager = AsRole(factory, "CommercialManager");

        Assert.Equal(HttpStatusCode.Created, (await manager.PostAsJsonAsync("/api/visitas", ValidRequest(sellerId: 1))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await manager.DeleteAsync($"/api/visitas/{ids.Own}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await manager.PostAsync($"/api/visitas/{ids.Own}/enviar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await manager.PutAsJsonAsync($"/api/visitas/{ids.Own}", ValidRequest(sellerId: 1))).StatusCode);
    }

    [Fact]
    public async Task Admin_can_create_delegated_but_cannot_manage_another_creators_drafts()
    {
        using var factory = new ApiFactory();
        var ids = await SeedVisits(factory);
        var admin = AsRole(factory, "Administrator");
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/visitas", ValidRequest(sellerId: 1))).StatusCode);
        var updated = await admin.PutAsJsonAsync($"/api/visitas/{ids.Own}", ValidRequest());
        Assert.Equal(HttpStatusCode.NotFound, updated.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync($"/api/visitas/{ids.Own}/enviar", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.DeleteAsync($"/api/visitas/{ids.Other}")).StatusCode);
    }

    [Fact]
    public async Task Admin_edit_keeps_recreated_planning_tasks_assigned_to_the_visit_seller()
    {
        await using var factory = new ApiFactory();
        var admin = AsRole(factory, "Administrator");
        var created = await admin.PostAsJsonAsync("/api/visitas", ValidRequest(new[] { "Tarea original" }, 1));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var draft = (await created.Content.ReadFromJsonAsync<Visit>())!;
        var original = Assert.Single(draft.Tasks);
        Assert.Equal(draft.SellerId, original.AssigneeId);

        var updated = await admin.PutAsJsonAsync($"/api/visitas/{draft.Id}", ValidRequest(new[] { "Tarea corregida", "Tarea nueva" }, 1));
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

    private static object ValidRequest(string[]? taskTitles = null, long? sellerId = null)
    {
        var starts = DateTimeOffset.UtcNow.AddDays(3);
        return new { sellerId, clientId = 1, contactId = 1, startsAt = starts, endsAt = starts.AddHours(1), location = "Cliente", objective = "Objetivo", plannedActivities = "Actividad", tasks = (taskTitles ?? []).Select(title => new { title }) };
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
