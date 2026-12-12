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

        var actor = await db.Users
            .Where(user => user.IsActive && user.EntraObjectId == externalId)
            .Select(user => new CurrentActor(user.Id, user.EntraObjectId, user.DisplayName, user.Role))
            .SingleOrDefaultAsync(cancellationToken);
        if (actor is not null) return actor;

        var email = identity.FindFirst(ClaimTypes.Email)?.Value ??
            identity.FindFirst("preferred_username")?.Value ??
            identity.FindFirst(ClaimTypes.Upn)?.Value;
        if (string.IsNullOrWhiteSpace(email)) return null;
        email = email.Trim().ToLowerInvariant();

        var directoryUser = await db.DirectoryUsers
            .SingleOrDefaultAsync(user => user.IsActive && user.Email.ToLower() == email, cancellationToken);
        if (directoryUser is null || !TryMapRole(directoryUser.AccessRole ?? directoryUser.Role, out var mappedRole))
            return null;

        var user = await db.Users.SingleOrDefaultAsync(item => item.Email.ToLower() == email, cancellationToken);
        if (user is null)
        {
            user = new AppUser { EntraObjectId=externalId, Email=email, DisplayName=directoryUser.DisplayName, Role=mappedRole, IsActive=true };
            db.Users.Add(user);
        }
        else
        {
            if (!user.IsActive) return null;
            user.EntraObjectId=externalId;
            user.DisplayName=directoryUser.DisplayName;
            user.Role=mappedRole;
        }
        await db.SaveChangesAsync(cancellationToken);
        directoryUser.AppUserId=user.Id;
        await db.SaveChangesAsync(cancellationToken);
        return new CurrentActor(user.Id,user.EntraObjectId,user.DisplayName,user.Role);
    }

    private static bool TryMapRole(string? source, out UserRole role)
    {
        role = UserRole.Seller;
        return source?.Trim().ToLowerInvariant() switch
        {
            "vendedor" or "seller" => true,
            "gerente_comercial" or "gerente comercial" or "commercialmanager" => (role=UserRole.CommercialManager)==UserRole.CommercialManager,
            "directorio" or "board" => (role=UserRole.Board)==UserRole.Board,
            "admin" or "administrador" or "superadmin" or "administrator" => (role=UserRole.Administrator)==UserRole.Administrator,
            _ => false
        };
    }
}
