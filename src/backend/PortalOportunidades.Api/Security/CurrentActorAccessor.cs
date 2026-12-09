using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public sealed class CurrentActorAccessor(AppDbContext db) : ICurrentActorAccessor
{
    public async Task<CurrentActor?> GetAsync(ClaimsPrincipal principal, CancellationToken cancellationToken = default)
    {
        if (principal.Identity is not ClaimsIdentity { IsAuthenticated: true } identity)
            return null;

        var externalId = identity.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(externalId))
            return null;

        if (identity.AuthenticationType == DevelopmentAuthHandler.AuthenticationScheme)
        {
            var roleName = identity.FindFirst(identity.RoleClaimType)?.Value;
            if (!long.TryParse(externalId, out var id) || id <= 0 ||
                !Enum.TryParse<UserRole>(roleName, out var role) || !Enum.IsDefined(role))
                return null;

            return new CurrentActor(id, externalId, identity.Name ?? externalId, role);
        }

        return await db.Users
            .Where(user => user.IsActive && user.EntraObjectId == externalId)
            .Select(user => new CurrentActor(user.Id, user.EntraObjectId, user.DisplayName, user.Role))
            .SingleOrDefaultAsync(cancellationToken);
    }
}
