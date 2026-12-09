using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Tests;

public sealed class CurrentActorAccessorTests
{
    [Fact]
    public async Task Development_actor_uses_numeric_claim_id()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var context = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
        context.Request.Headers["X-Demo-Role"] = "CommercialManager";
        var authentication = await context.AuthenticateAsync(DevelopmentAuthHandler.AuthenticationScheme);
        Assert.NotNull(authentication.Principal);

        var accessor = scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>();
        var actor = await accessor.GetAsync(authentication.Principal);

        Assert.Equal(new CurrentActor(2, "2", "Usuario de demostración", UserRole.CommercialManager), actor);
    }

    [Fact]
    public async Task Entra_actor_resolves_internal_user_by_object_id()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        const string objectId = "10000000-0000-0000-0000-000000000001";
        var accessor = scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>();

        var actor = await accessor.GetAsync(EntraPrincipal(objectId));

        Assert.Equal(new CurrentActor(1, objectId, "Vendedor Prueba", UserRole.Seller), actor);
    }

    [Fact]
    public async Task Inactive_or_unknown_entra_user_is_not_resolved()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var seller = await db.Users.FindAsync(1L);
        Assert.NotNull(seller);
        seller.IsActive = false;
        await db.SaveChangesAsync();
        var accessor = scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>();

        Assert.Null(await accessor.GetAsync(EntraPrincipal(seller.EntraObjectId)));
        Assert.Null(await accessor.GetAsync(EntraPrincipal("10000000-0000-0000-0000-000000000003")));
        Assert.Null(await accessor.GetAsync(EntraPrincipal("2")));
    }

    private static ClaimsPrincipal EntraPrincipal(string objectId)
    {
        return new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, objectId),
                new Claim(ClaimTypes.Name, "Nombre del token"),
                new Claim(ClaimTypes.Role, "Administrator")
            ],
            JwtBearerDefaults.AuthenticationScheme));
    }
}
