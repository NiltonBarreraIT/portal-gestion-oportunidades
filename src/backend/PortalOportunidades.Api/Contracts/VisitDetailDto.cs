using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Contracts;

public sealed record VisitActorDto(long Id, string DisplayName);
public sealed record VisitClientDto(long Id, string BusinessName, string? TradeName);
public sealed record VisitContactDto(long Id, string FullName, string? Position, string? Email, string? Phone);
public sealed record VisitCommentDto(long Id, string Text, VisitActorDto Author, DateTimeOffset CreatedAt);
public sealed record VisitTaskReferenceDto(long Id, string Title, string Status, DateTimeOffset? DueAt);
public sealed record VisitTaskDto(long Id, string Title, VisitActorDto? Assignee, string Origin, string Status, bool IsRequired, DateTimeOffset? DueAt, long Version, string? ResolutionNote, DateTimeOffset? ResolvedAt, VisitActorDto? ResolvedBy, VisitTaskReferenceDto? FollowUpTask, IReadOnlyList<VisitCommentDto> Comments, long? EvidenceId = null, bool EvidenceNotApplicable = false);
public sealed record VisitHistoryDto(long Id, string Action, string EntityType, string EntityId, string ActorName, string? Details, string? MetadataJson, DateTimeOffset CreatedAt);
public sealed record VisitReportDto(long Id, string Summary, string ActivitiesPerformed, string Needs, string Agreements, string NextSteps, string Observations, DateTimeOffset UpdatedAt);
public sealed record VisitAttachmentDto(long Id, string OriginalName, string ContentType, long SizeBytes, string? Description, VisitActorDto UploadedBy, DateTimeOffset CreatedAt);
public sealed record VisitAttendeeDto(long Id,string DisplayName,string Email,string? Phone,string? Role);
public sealed record VisitCapabilitiesDto(bool CanEditPlanning, bool CanDecide, bool CanUpdateTasks, bool CanAddBoardTask, bool CanComment, bool CanEditReport, bool CanUploadAttachment, bool CanClose, bool CanDownloadReport, bool CanManageAttendees,bool CanCreateOpportunity,bool CanStartVisit,bool CanFinishVisit,bool CanCancelVisit,bool CanRescheduleVisit=false);
public sealed record VisitDetailDto(
    long Id,
    VisitStatus Status,
    VisitClientDto Client,
    VisitContactDto? Contact,
    VisitActorDto Seller,
    VisitActorDto? Creator,
    VisitActorDto? Approver,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    string Location,
    string Objective,
    string PlannedActivities,
    string? DecisionNote,
    DateTimeOffset? SubmittedAt,
    DateTimeOffset? ApprovedAt,
    DateTimeOffset? DecidedAt,
    IReadOnlyList<VisitTaskDto> Tasks,
    IReadOnlyList<VisitCommentDto> Comments,
    VisitReportDto? Report,
    IReadOnlyList<VisitAttachmentDto> Attachments,
    IReadOnlyList<VisitAttendeeDto> Attendees,
    IReadOnlyList<VisitHistoryDto> History,
    VisitCapabilitiesDto Capabilities,
    IReadOnlyList<PlanVisitItem>? PlanActions=null);

public sealed record PlanVisitItem(long AssignmentId,long PlanId,string PlanName,string Title,string Deliverable,
    int Progress,int? ResultProgress=null,string? Comment=null,long? AttachmentId=null,bool ClientMatch=false,string? State=null);
