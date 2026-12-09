using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Identity.Web;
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

    [Theory]
    [InlineData(ClaimConstants.Oid, "sub")]
    [InlineData(ClaimConstants.ObjectId, ClaimTypes.NameIdentifier)]
    public async Task Entra_actor_resolves_internal_user_by_object_id(string objectIdClaimType, string subjectClaimType)
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        const string objectId = "10000000-0000-0000-0000-000000000001";
        var accessor = scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>();

        var actor = await accessor.GetAsync(EntraPrincipal(objectId, objectIdClaimType, subjectClaimType));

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
    }

    [Fact]
    public async Task Entra_actor_requires_an_object_id_claim()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var accessor = scope.ServiceProvider.GetRequiredService<ICurrentActorAccessor>();
        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, "10000000-0000-0000-0000-000000000001")],
            JwtBearerDefaults.AuthenticationScheme));

        Assert.Null(await accessor.GetAsync(principal));
    }

    private static ClaimsPrincipal EntraPrincipal(
        string objectId,
        string objectIdClaimType = ClaimConstants.ObjectId,
        string subjectClaimType = ClaimTypes.NameIdentifier)
    {
        return new ClaimsPrincipal(new ClaimsIdentity(
            [
                new Claim(subjectClaimType, "10000000-0000-0000-0000-000000000002"),
                new Claim(objectIdClaimType, objectId),
                new Claim(ClaimTypes.Name, "Nombre del token"),
                new Claim(ClaimTypes.Role, "Administrator")
            ],
            JwtBearerDefaults.AuthenticationScheme));
    }
}
