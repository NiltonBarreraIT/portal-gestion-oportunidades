using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public sealed class CurrentActorAccessor(AppDbContext db) : ICurrentActorAccessor
{
    public async Task<CurrentActor?> GetAsync(ClaimsPrincipal principal, CancellationToken cancellationToken = default)
    {
        if (principal.Identity is not ClaimsIdentity { IsAuthenticated: true } identity)
            return null;

        if (identity.AuthenticationType == DevelopmentAuthHandler.AuthenticationScheme)
        {
            var nameIdentifier = identity.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var roleName = identity.FindFirst(identity.RoleClaimType)?.Value;
            if (!long.TryParse(nameIdentifier, out var id) || id <= 0 ||
                !Enum.TryParse<UserRole>(roleName, out var role) || !Enum.IsDefined(role))
                return null;

            return new CurrentActor(id, nameIdentifier, identity.Name ?? nameIdentifier, role);
        }

        var externalId = identity.FindFirst(ClaimConstants.Oid)?.Value ??
            identity.FindFirst(ClaimConstants.ObjectId)?.Value;
        if (string.IsNullOrWhiteSpace(externalId))
            return null;

        return await db.Users
            .Where(user => user.IsActive && user.EntraObjectId == externalId)
            .Select(user => new CurrentActor(user.Id, user.EntraObjectId, user.DisplayName, user.Role))
            .SingleOrDefaultAsync(cancellationToken);
    }
}
