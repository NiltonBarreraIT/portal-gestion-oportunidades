namespace PortalOportunidades.Api.Contracts;

public sealed record UpdateTaskStatusRequest(string Status, long Version);
