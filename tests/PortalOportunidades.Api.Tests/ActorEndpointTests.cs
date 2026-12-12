using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class ActorEndpointTests
{
    private static HttpClient As(ApiFactory factory, string tokenRole, int? objectId = null)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", tokenRole);
        if (objectId.HasValue)
            client.DefaultRequestHeaders.Add("X-Demo-ObjectId", $"10000000-0000-0000-0000-{objectId.Value:D12}");
        return client;
    }

    [Theory]
    [InlineData("aprobar")]
    [InlineData("solicitar-correccion")]
    [InlineData("rechazar")]
    public async Task Decisions_use_persisted_role_in_both_directions(string decision)
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { SellerId=1, ClientId=1, Objective="Plan", PlannedActivities="", Location="CL", Status=VisitStatus.PendingApproval };
        db.Add(visit);
        await db.SaveChangesAsync();
        var path = $"/api/visitas/{visit.Id}/{decision}";
        var payload = new { additionalTasks = Array.Empty<object>(), reason = "Observación" };
        Assert.Equal(HttpStatusCode.Forbidden, (await As(factory, "Administrator", 1).PostAsJsonAsync(path, payload)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await As(factory, "Board", 2).PostAsJsonAsync(path, payload)).StatusCode);
    }

    [Theory]
    [InlineData("/api/me")]
    [InlineData("/api/notificaciones")]
    [InlineData("/api/clientes")]
    [InlineData("/api/visitas")]
    [InlineData("/api/visitas/1/aprobar")]
    [InlineData("/api/visitas/1/solicitar-correccion")]
    [InlineData("/api/visitas/1/rechazar")]
    [InlineData("/api/notificaciones/1/leer")]
    public async Task Inactive_actor_is_unauthorized(string path)
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Users.SingleAsync(x => x.Id == 2)).IsActive = false;
        await db.SaveChangesAsync();
        var caller = As(factory, "Administrator", 2);
        var result = path.Contains("/1/") ? await caller.PostAsJsonAsync(path, new { reason="Observación", additionalTasks=Array.Empty<object>() }) : await caller.GetAsync(path);
        Assert.Equal(HttpStatusCode.Unauthorized, result.StatusCode);
    }

    [Fact]
    public async Task Me_clients_and_notifications_follow_internal_roles()
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notification = new Notification { Type="pending", Title="Pendiente", Message="Revisar", RecipientRole="CommercialManager" };
        db.Add(notification);
        await db.SaveChangesAsync();
        var seller = As(factory, "CommercialManager", 1);
        var manager = As(factory, "Board", 2);
        var me = await seller.GetFromJsonAsync<JsonElement>("/api/me");
        Assert.Equal("Seller", me.GetProperty("roles")[0].GetString());
        Assert.Equal("Vendedor Prueba", me.GetProperty("name").GetString());
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/api/clientes")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await As(factory, "Seller", 3).GetAsync("/api/clientes")).StatusCode);
        Assert.Empty((await seller.GetFromJsonAsync<Notification[]>("/api/notificaciones"))!);
        Assert.Equal(notification.Id, Assert.Single((await manager.GetFromJsonAsync<Notification[]>("/api/notificaciones"))!).Id);
        var path = $"/api/notificaciones/{notification.Id}/leer";
        Assert.Equal(HttpStatusCode.NotFound, (await seller.PostAsync(path, null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await manager.PostAsync(path, null)).StatusCode);
    }

    [Fact]
    public async Task Planning_client_list_uses_selected_sellers_portfolio_and_all_clients_for_supervisors()
    {
        await using var factory = new ApiFactory();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var first = await db.Clients.SingleAsync();
            first.ExternalId = 101;
            var second = new Client { ExternalId=102,TaxId="77.000.000-2",BusinessName="Cliente fuera de cartera",IsActive=true };
            db.Clients.Add(second);
            db.ClientPortfolios.Add(new ClientPortfolio { ClientId=first.Id,SellerId=1 });
            await db.SaveChangesAsync();
        }

        var manager = As(factory,"CommercialManager");
        var sellerPortfolio = await manager.GetFromJsonAsync<Client[]>("/api/clientes?responsibleId=1");
        var managerCatalog = await manager.GetFromJsonAsync<Client[]>("/api/clientes?responsibleId=2");
        var sellerCannotEscalate = await As(factory,"Seller").GetFromJsonAsync<Client[]>("/api/clientes?responsibleId=2");

        Assert.Equal("Cliente Prueba",Assert.Single(sellerPortfolio!).BusinessName);
        Assert.Equal(2,managerCatalog!.Length);
        Assert.Equal("Cliente Prueba",Assert.Single(sellerCannotEscalate!).BusinessName);
    }

    [Fact]
    public async Task Demo_board_cannot_read_sellers_personal_notification()
    {
        using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var item = new Notification { Type="personal", Title="Visita", Message="Personal", RecipientUserId=1 };
        var boardItem = new Notification { Type="aprobada", Title="Visita", Message="Directorio", RecipientRole="Board" };
        db.AddRange(item, boardItem);
        await db.SaveChangesAsync();
        var board = As(factory, "Board");
        Assert.Equal(boardItem.Id, Assert.Single((await board.GetFromJsonAsync<Notification[]>("/api/notificaciones"))!).Id);
        Assert.Equal(HttpStatusCode.NotFound, (await board.PostAsync($"/api/notificaciones/{item.Id}/leer", null)).StatusCode);
    }

    [Fact]
    public async Task Duplicate_client_tax_id_returns_problem_on_create_and_edit()
    {
        using var factory = new ApiFactory();
        var seller = As(factory, "Seller");
        var duplicate = new { taxId="76.000.000-1", businessName="Duplicado" };
        var created = await seller.PostAsJsonAsync("/api/clientes", new { taxId="111-1", businessName="Otro" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        foreach (var response in new[] {
            await seller.PostAsJsonAsync("/api/clientes", duplicate),
            await seller.PutAsJsonAsync(created.Headers.Location, duplicate) })
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
            Assert.Equal("client_tax_id_conflict", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        }
    }
}
