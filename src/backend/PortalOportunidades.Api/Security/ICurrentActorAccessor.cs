using System.Security.Claims;

namespace PortalOportunidades.Api.Security;

public interface ICurrentActorAccessor
{
    Task<CurrentActor?> GetAsync(ClaimsPrincipal principal, CancellationToken cancellationToken = default);
}
