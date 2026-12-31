using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Contracts;

public sealed record CreateOpportunityRequest(string Title,string Description,decimal? EstimatedAmount,OpportunityPriority Priority,DateOnly? EstimatedCloseDate,string NextAction,DateTimeOffset FollowUpAt,List<long>? AttachmentIds,long[]? AssignmentIds=null);
public sealed record UpdateOpportunityTrackingRequest(OpportunityStage Stage,string NextAction,DateTimeOffset? FollowUpAt,string? Reason,long Version);
public sealed record SubmitQuoteRequest(string QuoteType,DateOnly? DueDate,string Description,string ContactName,string ContactPosition,string ContactEmail,string? ContactPhone,long Version);
public sealed record QuoteRequestDto(long? InternalId,string? Number,string Status,DateTimeOffset? ReceivedAt,string CorrelationId,bool Replayed,string? LastError=null);
public sealed record OpportunityAttachmentDto(long Id,string OriginalName,string ContentType,long SizeBytes,string? Description);
public sealed record OpportunityStageChangeDto(long Id,OpportunityStage FromStage,OpportunityStage ToStage,string NextAction,DateTimeOffset FollowUpAt,string? Reason,string ChangedBy,DateTimeOffset CreatedAt);
public sealed record QuoteStatusHistoryDto(long Id,string? PreviousStatus,string NewStatus,string SourceStatus,string? Reason,DateTimeOffset RemoteChangedAt,string Source,string Result,DateTimeOffset ReceivedAt);
public sealed record OpportunityDto(long Id,long VisitId,long ClientId,string ClientName,long? ContactId,string? ContactName,string? ContactPosition,string? ContactEmail,string? ContactPhone,long SellerId,string SellerName,string Title,string Description,string Needs,decimal? EstimatedAmount,OpportunityPriority Priority,DateOnly? EstimatedCloseDate,OpportunityStage Stage,string NextAction,DateTimeOffset FollowUpAt,string? OutcomeReason,long? QuoteRequestId,string? QuoteNumber,string? QuoteStatus,DateTimeOffset? QuoteRequestedAt,string? QuoteLastError,long? QuoteRemoteVersion,DateTimeOffset? QuoteRemoteChangedAt,string? QuoteStatusReason,string? QuoteUrl,long Version,DateTimeOffset CreatedAt,DateTimeOffset UpdatedAt,List<OpportunityAttachmentDto> Attachments,List<OpportunityStageChangeDto> StageHistory,List<QuoteStatusHistoryDto> QuoteStatusHistory,List<OpportunityActionDto>? PlanActions=null, DateTimeOffset? VisitStartsAt=null);
public sealed record OpportunityActionDto(long AssignmentId,string PlanName,string Initiative,string Title,bool Linked);
