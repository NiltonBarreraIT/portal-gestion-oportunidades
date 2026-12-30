namespace PortalOportunidades.Api.Domain;

public record PlanDeliverable(string Name, int? Days, DateOnly Due, string? Comment, long[]? ActionIds = null);

public sealed record ObjectiveExpectation(string Objective, string Indicator, string Target, DateOnly? Due);

public sealed class UserPlanObjectives
{
    public long DirectoryUserId { get; set; }
    public int Year { get; set; }
    public string Strategies { get; set; } = "";
    public string Metrics { get; set; } = "";
    public string ExpectationsJson { get; set; } = "[]";
    [System.ComponentModel.DataAnnotations.ConcurrencyCheck]
    public int Version { get; set; }
}

public sealed class CommercialPlan
{
    public string DeliverablesJson { get; set; } = "[]";
    public string? ImportCode { get; set; }
    public string? ImportDigest { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? BusinessReferences { get; set; }
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string Zone { get; set; } = "";
    public string Objective { get; set; } = "";
    public string Indicator { get; set; } = "";
    public DateOnly Start { get; set; }
    public DateOnly End { get; set; }
    public long CreatedById { get; set; }
    [System.ComponentModel.DataAnnotations.ConcurrencyCheck]
    public int Version { get; set; }
    public bool Published { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? ExpansionDraft { get; set; }
    public List<PlanInitiative> Initiatives { get; set; } = [];
}
public sealed class PlanInitiative
{
    public CommercialPlan Plan { get; set; } = null!;
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public List<PlanAction> Actions { get; set; } = [];
}
public sealed class PlanAction
{
    public long? ZoneLeaderId { get; set; }
    public AppUser? ZoneLeader { get; set; }
    public string Comment { get; set; } = "";
    public string? SourceKey { get; set; }
    public int HorizonDays { get; set; } = 30;
    public PlanInitiative Initiative { get; set; } = null!;
    public long Id { get; set; }
    public string Title { get; set; } = "";
    public string Deliverable { get; set; } = "";
    public string Priority { get; set; } = "";
    public DateOnly Due { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public bool RequiresVisit { get; set; }
    public string? Brand { get; set; }
    public string? Client { get; set; }
    public long? ClientId { get; set; }
    public Client? Account { get; set; }
    public string? Plant { get; set; }
    public List<PlanAssignment> Assignments { get; set; } = [];
}
public sealed class PlanAssignment
{
    public string State { get; set; } = "open";
    public PlanAction Action { get; set; } = null!;
    [System.ComponentModel.DataAnnotations.ConcurrencyCheck]
    public int Revision { get; set; }
    public int Progress { get; set; }
    public List<AssignmentEntry> Entries { get; set; } = [];
    public long Id { get; set; }
    public long PlanActionId { get; set; }
    public long SellerId { get; set; }
}

public sealed class AssignmentEntry
{
    public long? ActorId { get; set; }
    public string? PreviousState { get; set; }
    public string? State { get; set; }
    public long? VisitId { get; set; }
    public long Id { get; set; }
    public long PlanAssignmentId { get; set; }
    public int Progress { get; set; }
    public string Comment { get; set; } = "";
    public DateTimeOffset RecordedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class OpportunityActionLink
{
    public long OpportunityId { get; set; }
    public Opportunity Opportunity { get; set; } = null!;
    public long VisitId { get; set; }
    public long AssignmentId { get; set; }
    public long LinkedById { get; set; }
    public DateTimeOffset LinkedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class VisitActionLink
{
    public long VisitId { get; set; }
    public long AssignmentId { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public PlanAssignment Assignment { get; set; } = null!;
    public int? Progress { get; set; }
    public string? Comment { get; set; }
    public long? AttachmentId { get; set; }
}
