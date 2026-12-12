using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Contracts;

public sealed record CreateOpportunityRequest(string Title,string Description,decimal? EstimatedAmount,OpportunityPriority Priority,DateOnly? EstimatedCloseDate,List<long>? AttachmentIds);
public sealed record OpportunityAttachmentDto(long Id,string OriginalName,string ContentType,long SizeBytes,string? Description);
public sealed record OpportunityDto(long Id,long VisitId,long ClientId,string ClientName,long? ContactId,string? ContactName,long SellerId,string SellerName,string Title,string Description,string Needs,decimal? EstimatedAmount,OpportunityPriority Priority,DateOnly? EstimatedCloseDate,OpportunityStage Stage,DateTimeOffset CreatedAt,List<OpportunityAttachmentDto> Attachments);
