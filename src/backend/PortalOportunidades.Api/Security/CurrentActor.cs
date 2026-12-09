using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public sealed record CurrentActor(long Id, string ExternalId, string DisplayName, UserRole Role);
