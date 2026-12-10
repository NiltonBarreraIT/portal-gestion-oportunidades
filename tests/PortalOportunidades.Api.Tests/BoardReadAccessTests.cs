using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class BoardReadAccessTests
{
    [Fact]
    public async Task Board_reads_all_visits_clients_and_contacts()
    {
        await using var factory = new ApiFactory();
        await SeedVisit(factory, 1);
        await SeedVisit(factory, 7);
        var board = AsBoard(factory);

        var visitsResponse = await board.GetAsync("/api/visitas");
        var clientsResponse = await board.GetAsync("/api/clientes");
        var clientResponse = await board.GetAsync("/api/clientes/1");

        Assert.Equal(HttpStatusCode.OK, visitsResponse.StatusCode);
        Assert.Equal(2, (await visitsResponse.Content.ReadFromJsonAsync<List<Visit>>())!.Count);
        Assert.Equal(HttpStatusCode.OK, clientsResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, clientResponse.StatusCode);
        Assert.Single((await clientResponse.Content.ReadFromJsonAsync<Client>())!.Contacts);
    }

    [Fact]
    public async Task Board_cannot_mutate_clients_or_contacts()
    {
        await using var factory = new ApiFactory();
        var board = AsBoard(factory);
        var client = new { taxId = "77.1", businessName = "Nuevo", tradeName = "", industry = "", address = "", ownerSellerId = 1 };
        var contact = new { fullName = "Persona", position = "", email = "a@b.cl", phone = "" };

        Assert.Equal(HttpStatusCode.Forbidden, (await board.PostAsJsonAsync("/api/clientes", client)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await board.PutAsJsonAsync("/api/clientes/1", client)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await board.DeleteAsync("/api/clientes/1")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await board.PostAsJsonAsync("/api/clientes/1/contactos", contact)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await board.PutAsJsonAsync("/api/clientes/1/contactos/1", contact)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await board.DeleteAsync("/api/clientes/1/contactos/1")).StatusCode);
    }

    private static HttpClient AsBoard(ApiFactory factory)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", "Board");
        return client;
    }

    private static async Task SeedVisit(ApiFactory factory, long sellerId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (sellerId != 1 && !db.Users.Any(x => x.Id == sellerId))
            db.Users.Add(new AppUser { Id=sellerId, EntraObjectId=$"seller-{sellerId}", Email=$"s{sellerId}@test.cl", DisplayName="Seller", Role=UserRole.Seller });
        var starts = DateTimeOffset.UtcNow.AddDays(1);
        db.Visits.Add(new Visit { ClientId=1, SellerId=sellerId, StartsAt=starts, EndsAt=starts.AddHours(1), Location="Cliente", Objective="Objetivo", PlannedActivities="" });
        await db.SaveChangesAsync();
    }
}
