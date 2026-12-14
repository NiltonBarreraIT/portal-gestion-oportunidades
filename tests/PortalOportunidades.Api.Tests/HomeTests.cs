using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class HomeTests
{
    [Theory]
    [InlineData("Seller", "correct", 1)]
    [InlineData("CommercialManager", "review", 2)]
    [InlineData("Board", "done", 0)]
    [InlineData("Administrator", "errors", 0)]
    public async Task Home_scopes_rows_by_authenticated_role(string role, string first, int count)
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", role);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var company = new Client { BusinessName = "Empresa", TaxId = "UX1" };
        foreach (var seller in new long[] { 1, 2 })
        foreach (var state in new[] { VisitStatus.ChangesRequested, VisitStatus.PendingApproval })
            db.Visits.Add(new Visit { SellerId = seller, Client = company, Objective = $"Visita {seller}",
                Status = state, Location = "Local", PlannedActivities = "", StartsAt = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();
        var result = await client.GetFromJsonAsync<JsonElement>("/api/inicio");
        var group = result.GetProperty("groups")[0];
        Assert.Equal(first, group.GetProperty("key").GetString());
        Assert.Equal(count, group.GetProperty("total").GetInt32());
        Assert.Equal(count, group.GetProperty("rows").GetArrayLength());
        if (role == "Seller") Assert.DoesNotContain("Visita 2", result.ToString());
        if (role == "CommercialManager")
        {
            var filtered = await client.GetFromJsonAsync<JsonElement>("/api/inicio?sellerId=2&period=today");
            Assert.Equal(1, filtered.GetProperty("groups")[0].GetProperty("total").GetInt32());
        }
    }
}
