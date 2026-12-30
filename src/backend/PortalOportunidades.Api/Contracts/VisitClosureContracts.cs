namespace PortalOportunidades.Api.Contracts;

public sealed record TaskResolutionRequest(
    long TaskId,
    long Version,
    string Status,
    string? Justification,
    string? FollowUpTitle,
    DateTimeOffset? FollowUpDueAt, long? EvidenceId = null, bool EvidenceNotApplicable = false);

public sealed record ClosureTaskRequest(string Title, DateTimeOffset? DueAt);

public sealed record CloseVisitRequest(
    string? Summary,
    string? ActivitiesPerformed,
    string? Needs,
    string? Agreements,
    string? NextSteps,
    string? Observations,
    IReadOnlyList<TaskResolutionRequest>? Resolutions,
    IReadOnlyList<ClosureTaskRequest>? NewTasks,
    IReadOnlyList<VisitActionResult>? ActionResults=null);

public sealed record VisitActionResult(long AssignmentId,int Progress,string Comment,long? AttachmentId=null);

public sealed record CloseVisitResponse(long VisitId, string Status, DateTimeOffset ClosedAt);
