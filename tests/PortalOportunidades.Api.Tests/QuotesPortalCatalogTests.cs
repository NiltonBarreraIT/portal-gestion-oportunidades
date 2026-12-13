using System.Net;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class QuotesPortalCatalogTests
{
    [Fact]
    public async Task Manual_authentication_sends_credentials_only_to_protected_integration_endpoint()
    {
        var handler=new StubHandler(request=>
        {
            Assert.Equal(HttpMethod.Post,request.Method);
            Assert.Equal("/api/integration/v1/authenticate",request.RequestUri!.AbsolutePath);
            var body=request.Content!.ReadAsStringAsync().GetAwaiter().GetResult();
            Assert.Contains("ana@its.cl",body);
            Assert.Contains("secreta",body);
            return "{\"contractVersion\":\"1.0\",\"userId\":44,\"displayName\":\"Ana Técnica\",\"email\":\"ana@its.cl\",\"accessRole\":\"Vendedor\"}";
        });
        using var http=new HttpClient(handler);
        var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        var result=await service.AuthenticateAsync("ana@its.cl","secreta",CancellationToken.None);

        Assert.Equal(44,result.UserId);
        Assert.Equal("Vendedor",result.AccessRole);
    }

    [Fact]
    public async Task Sync_reuses_existing_client_and_populates_contacts_and_portfolio()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"quotes-catalog-{Guid.NewGuid()}").Options);
        db.Users.Add(new AppUser { Id=7, EntraObjectId="seller-7", Email="seller@example.test", DisplayName="Vendedor", Role=UserRole.Seller });
        db.Clients.Add(new Client { Id=11, TaxId="LOCAL-11", BusinessName="Cliente Central" });
        await db.SaveChangesAsync();

        var handler = new StubHandler(request => request.RequestUri!.AbsolutePath switch
        {
            "/api/integration/catalog" => "[{\"id\":49,\"name\":\"Cliente Central\",\"taxId\":\"\",\"isActive\":true,\"contacts\":[{\"id\":8,\"clientId\":49,\"fullName\":\"Pedro Leiva\",\"position\":\"Jefe de Operaciones\",\"email\":\"pedro@cliente.cl\",\"phone\":null,\"isPrimary\":false,\"isActive\":true}]}]",
            _ => throw new InvalidOperationException(request.RequestUri.ToString())
        });
        using var http = new HttpClient(handler);
        var service = new QuotesPortalCatalog(http, Options.Create(new QuotesPortalOptions
        {
            BaseUrl="https://cotizaciones.test/api/integration",
            ApiToken="shared-token"
        }), NullLogger<QuotesPortalCatalog>.Instance, new QuotesPortalSyncGate());

        var synchronized = await service.SynchronizeAsync(new CurrentActor(7,"seller-7","Vendedor",UserRole.Seller), db, CancellationToken.None);

        Assert.True(synchronized);
        var client = await db.Clients.Include(x => x.Contacts).SingleAsync();
        Assert.Equal(49, client.ExternalId);
        Assert.Equal("EXT-49", client.TaxId);
        Assert.Equal(8, Assert.Single(client.Contacts).ExternalId);
        Assert.True(await db.ClientPortfolios.AnyAsync(x => x.ClientId == 11 && x.SellerId == 7));
        Assert.True(await service.SynchronizeAsync(new CurrentActor(7,"seller-7","Vendedor",UserRole.Seller), db, CancellationToken.None));
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task Sync_allows_development_actor_without_persisted_user()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"quotes-demo-{Guid.NewGuid()}").Options);
        using var http = new HttpClient(new StubHandler(request => request.RequestUri!.AbsolutePath switch
        {
            "/api/integration/catalog" => "[{\"id\":49,\"name\":\"AMSA - Minera Centinela\",\"taxId\":\"\",\"isActive\":true,\"contacts\":[]}]",
            _ => throw new InvalidOperationException(request.RequestUri.ToString())
        }));
        var service = new QuotesPortalCatalog(http, Options.Create(new QuotesPortalOptions
        {
            BaseUrl="https://cotizaciones.test/api/integration",
            ApiToken="shared-token"
        }), NullLogger<QuotesPortalCatalog>.Instance, new QuotesPortalSyncGate());

        var synchronized = await service.SynchronizeAsync(new CurrentActor(99,"99","Usuario demo",UserRole.Seller), db, CancellationToken.None);

        Assert.True(synchronized);
        Assert.Equal(49, (await db.Clients.SingleAsync()).ExternalId);
        Assert.Empty(await db.ClientPortfolios.ToListAsync());
    }

    [Fact]
    public async Task User_directory_is_cached_locally_and_links_matching_app_user()
    {
        await using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"directory-{Guid.NewGuid()}").Options);
        db.Users.Add(new AppUser { Id=9,EntraObjectId="user-9",Email="ana@its.cl",DisplayName="Ana local",Role=UserRole.Seller }); await db.SaveChangesAsync();
        var handler=new StubHandler(request=>request.RequestUri!.AbsolutePath switch { "/api/integration/users"=>"[{\"id\":44,\"displayName\":\"Ana Técnica\",\"email\":\"ana@its.cl\",\"phone\":\"+5691\",\"role\":\"usuario\",\"accessRole\":\"vendedor\",\"isActive\":true}]",_=>throw new InvalidOperationException(request.RequestUri.ToString()) });
        using var http=new HttpClient(handler); var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token",RefreshMinutes=5 }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        Assert.True(await service.SynchronizeUsersAsync(db,CancellationToken.None));
        Assert.True(await service.SynchronizeUsersAsync(db,CancellationToken.None));

        var user=await db.DirectoryUsers.SingleAsync(); Assert.Equal(44,user.ExternalId); Assert.Equal(9,user.AppUserId); Assert.Equal("Ana Técnica",user.DisplayName); Assert.Equal(1,handler.Calls);
    }

    [Fact]
    public async Task User_directory_provisions_active_assignable_users_before_first_login()
    {
        await using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"directory-provision-{Guid.NewGuid()}").Options);
        var handler=new StubHandler(request=>request.RequestUri!.AbsolutePath switch
        {
            "/api/integration/users"=>"[{\"id\":44,\"displayName\":\"Ana Técnica\",\"email\":\"ana@its.cl\",\"phone\":null,\"role\":\"usuario\",\"accessRole\":\"Vendedor\",\"isActive\":true},{\"id\":45,\"displayName\":\"Nilton Barrera\",\"email\":\"nilton@its.cl\",\"phone\":null,\"role\":\"admin\",\"accessRole\":\"Superadministrador\",\"isActive\":true},{\"id\":46,\"displayName\":\"David Sanchez\",\"email\":\"david@its.cl\",\"phone\":null,\"role\":\"admin\",\"accessRole\":\"Directorio\",\"isActive\":true}]",
            _=>throw new InvalidOperationException(request.RequestUri.ToString())
        });
        using var http=new HttpClient(handler); var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        Assert.True(await service.SynchronizeUsersAsync(db,CancellationToken.None));

        var users=await db.Users.OrderBy(x=>x.Email).ToListAsync();
        Assert.Collection(users,
            user=>{Assert.Equal("ana@its.cl",user.Email);Assert.Equal(UserRole.Seller,user.Role);Assert.True(user.IsActive);},
            user=>{Assert.Equal("david@its.cl",user.Email);Assert.Equal(UserRole.Board,user.Role);Assert.True(user.IsActive);},
            user=>{Assert.Equal("nilton@its.cl",user.Email);Assert.Equal(UserRole.Administrator,user.Role);Assert.True(user.IsActive);});
        Assert.All(await db.DirectoryUsers.ToListAsync(),user=>Assert.NotNull(user.AppUserId));
    }

    [Fact]
    public async Task Snapshot_synchronizes_master_data_and_reconciles_portfolios_in_one_call()
    {
        await using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"snapshot-{Guid.NewGuid()}").Options);
        db.Users.AddRange(
            new AppUser { Id=7,EntraObjectId="seller-7",Email="seller@example.test",DisplayName="Vendedor",Role=UserRole.Seller },
            new AppUser { Id=8,EntraObjectId="seller-8",Email="other@example.test",DisplayName="Otro",Role=UserRole.Seller });
        db.Clients.Add(new Client { Id=11,ExternalId=99,TaxId="OLD",BusinessName="Obsoleto" });
        db.ClientPortfolios.Add(new ClientPortfolio { ClientId=11,SellerId=8 });
        await db.SaveChangesAsync();
        var handler=new StubHandler(request=>request.RequestUri!.AbsolutePath switch
        {
            "/api/integration/v1/snapshot"=>"{\"contractVersion\":\"1.0\",\"generatedAt\":\"2026-12-12T12:00:00Z\",\"clients\":[{\"id\":49,\"name\":\"Minera Central\",\"taxId\":\"76.123.456-7\",\"isActive\":true,\"contacts\":[]}],\"users\":[{\"id\":44,\"displayName\":\"Ana Técnica\",\"email\":\"ana@its.cl\",\"phone\":null,\"role\":\"usuario\",\"accessRole\":\"vendedor\",\"isActive\":true}],\"portfolios\":[{\"sellerEmail\":\"seller@example.test\",\"clientIds\":[49]}]}",
            _=>throw new InvalidOperationException(request.RequestUri.ToString())
        });
        using var http=new HttpClient(handler);
        var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        Assert.True(await service.SynchronizeSnapshotAsync(db,CancellationToken.None));
        Assert.True(await service.SynchronizeSnapshotAsync(db,CancellationToken.None));

        var client=await db.Clients.SingleAsync(x=>x.ExternalId==49);
        Assert.Equal("76.123.456-7",client.TaxId);
        Assert.True(await db.ClientPortfolios.AnyAsync(x=>x.ClientId==client.Id&&x.SellerId==7));
        Assert.False(await db.ClientPortfolios.AnyAsync(x=>x.SellerId==8));
        Assert.False((await db.Clients.SingleAsync(x=>x.Id==11)).IsActive);
        Assert.Equal(1,handler.Calls);
    }

    [Fact]
    public async Task Quote_request_sends_versioned_payload_and_stable_retry_headers()
    {
        var handler=new StubHandler(request=>
        {
            Assert.Equal("opportunity-9-v1",request.Headers.GetValues("Idempotency-Key").Single());
            Assert.Equal("correlation-9",request.Headers.GetValues("X-Correlation-Id").Single());
            Assert.Equal(HttpMethod.Post,request.Method);
            return "{\"contractVersion\":\"1.0\",\"internalId\":44,\"number\":\"ITS-SOL-004016\",\"status\":\"pendiente_asignacion\",\"receivedAt\":\"2026-12-12T20:00:00Z\",\"correlationId\":\"correlation-9\",\"replayed\":false}";
        });
        using var http=new HttpClient(handler);
        var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        var result=await service.CreateQuoteRequestAsync(new QuotePortalRequest("1.0",9,49,"Comercial",new DateOnly(2026,12,20),"seller@example.test","Cotizar sensores",new QuotePortalContact(8,"Mario Ahumada","Ingeniero","mario@cliente.cl","+569")),"opportunity-9-v1","correlation-9",CancellationToken.None);

        Assert.Equal(44,result.InternalId);
        Assert.Equal("ITS-SOL-004016",result.Number);
        Assert.Equal(1,handler.Calls);
    }

    [Fact]
    public async Task Quote_status_query_uses_service_auth_and_normalized_contract()
    {
        var handler=new StubHandler(request=>
        {
            Assert.Equal("/api/integration/v1/quote-requests/44/status",request.RequestUri!.AbsolutePath);
            return "{\"contractVersion\":\"1.0\",\"internalId\":44,\"number\":\"ITS-SOL-004016\",\"status\":\"requires_information\",\"sourceStatus\":\"requiere_informacion/borrador\",\"version\":3,\"changedAt\":\"2026-12-13T20:00:00Z\",\"reason\":\"Falta plano\",\"url\":\"https://cotizaciones.test/quote/44\"}";
        });
        using var http=new HttpClient(handler);
        var service=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());

        var result=await service.GetQuoteStatusAsync(44,CancellationToken.None);

        Assert.Equal("requires_information",result.Status);
        Assert.Equal(3,result.Version);
        Assert.Equal("Falta plano",result.Reason);
    }

    private sealed class StubHandler(Func<HttpRequestMessage,string> response) : HttpMessageHandler
    {
        public int Calls { get; private set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
            Assert.Equal("shared-token", request.Headers.Authorization?.Parameter);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(response(request), Encoding.UTF8, "application/json")
            });
        }
    }
}
