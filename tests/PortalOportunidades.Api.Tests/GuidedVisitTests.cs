using System.Net.Http.Json;
using System.Text.Json;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class GuidedVisitTests
{
    [Fact]
    public async Task Seller_and_manager_resolve_their_pending_items_through_closure()
    {
        await using var factory = new ApiFactory();
        var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        var manager = factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");
        var now = DateTimeOffset.UtcNow;
        var plan = new { clientId = 1, contactId = 1, startsAt = now.AddMinutes(-5), endsAt = now.AddHours(1),
            location = "Oficina", objective = "Revisar", plannedActivities = "", tasks = Array.Empty<object>() };
        var created = await seller.PostAsJsonAsync("/api/visitas", plan);
        var id = (await created.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<Visit>())!.Id;
        var path = $"/api/visitas/{id}";
        async Task Check(HttpClient user, string key, int count)
        {
            var home = await user.GetFromJsonAsync<JsonElement>("/api/inicio");
            var group = home.GetProperty("groups").EnumerateArray().Single(g => g.GetProperty("key").GetString() == key);
            Assert.Equal(count, group.GetProperty("total").GetInt32());
            if (count > 0) Assert.Equal(id, group.GetProperty("rows")[0].GetProperty("id").GetInt64());
        }
        (await seller.PostAsync(path + "/enviar", null)).EnsureSuccessStatusCode();
        await Check(manager, "review", 1);
        (await manager.PostAsJsonAsync(path + "/solicitar-correccion", new { reason = "Precisar objetivo" })).EnsureSuccessStatusCode();
        await Check(seller, "correct", 1);
        await Check(manager, "review", 0);
        (await seller.PutAsJsonAsync(path, plan with { objective = "Revisar mantenimiento" })).EnsureSuccessStatusCode();
        (await seller.PostAsync(path + "/enviar", null)).EnsureSuccessStatusCode();
        await Check(seller, "correct", 0);
        await Check(manager, "review", 1);
        (await manager.PostAsJsonAsync(path + "/aprobar", new { additionalTasks = Array.Empty<object>() })).EnsureSuccessStatusCode();
        await Check(manager, "review", 0);
        await Check(seller, "agenda", 1);
        (await seller.PostAsync(path + "/iniciar", null)).EnsureSuccessStatusCode();
        await Check(seller, "reports", 0);
        (await seller.PostAsync(path + "/finalizar", null)).EnsureSuccessStatusCode();
        await Check(seller, "agenda", 0);
        await Check(seller, "reports", 1);
        seller.DefaultRequestHeaders.Add("Idempotency-Key", "guided-visit");
        (await seller.PostAsJsonAsync(path + "/cerrar", new {
            summary = "Acordamos la revisión", activitiesPerformed = "Inspección",
            needs = "", agreements = "", nextSteps = "", observations = "",
            resolutions = Array.Empty<object>(), newTasks = Array.Empty<object>()
        })).EnsureSuccessStatusCode();
        await Check(seller, "reports", 0);
    }
}
