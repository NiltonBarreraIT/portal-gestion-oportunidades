namespace PortalOportunidades.Api.Contracts;

public sealed record QuoteStatusEvent(
    string ContractVersion,
    string EventId,
    string EventType,
    long InternalId,
    string Number,
    string CorrelationId,
    string Status,
    string SourceStatus,
    string? Reason,
    DateTimeOffset ChangedAt,
    long Version,
    string? Url);
