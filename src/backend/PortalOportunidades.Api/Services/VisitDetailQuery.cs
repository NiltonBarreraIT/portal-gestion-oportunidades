using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public sealed class VisitDetailQuery(AppDbContext db)
{
    public async Task<VisitDetailDto?> GetAsync(long id, CurrentActor actor, CancellationToken cancellationToken = default)
    {
        var visit = await db.Visits.AsNoTracking().ScopeToActor(actor)
            .Include(x => x.Client).Include(x => x.Contact)
            .Include(x => x.Tasks).ThenInclude(x => x.Comments)
            .Include(x => x.Tasks).ThenInclude(x => x.FollowUpTask)
            .Include(x => x.Comments)
            .Include(x => x.Report)
            .Include(x => x.Attachments)
            .Include(x => x.Attendees).ThenInclude(x=>x.DirectoryUser)
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (visit is null || visit.Client is null) return null;

        var userIds = visit.Tasks.SelectMany(x => x.Comments).Select(x => x.AuthorUserId)
            .Concat(visit.Comments.Select(x => x.AuthorUserId))
            .Concat(visit.Tasks.Select(x => x.AssigneeId))
            .Concat(visit.Tasks.Where(x => x.ResolvedById.HasValue).Select(x => x.ResolvedById!.Value))
            .Concat(visit.Attachments.Select(x => x.UploadedById))
            .Append(visit.SellerId)
            .Concat(visit.CreatedById.HasValue ? [visit.CreatedById.Value] : [])
            .Concat(visit.ApprovedById.HasValue ? [visit.ApprovedById.Value] : [])
            .Distinct().ToArray();
        var users = await db.Users.AsNoTracking().Where(x => userIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, cancellationToken);
        VisitActorDto? User(long userId) => users.TryGetValue(userId, out var user) ? new(user.Id, user.DisplayName) : null;

        var history = await db.AuditLogs.AsNoTracking().Where(x => x.VisitId == visit.Id)
            .OrderBy(x => x.CreatedAt).ThenBy(x => x.Id)
            .Select(x => new VisitHistoryDto(x.Id, x.Action, x.EntityType, x.EntityId, x.ActorName, x.Details, x.MetadataJson, x.CreatedAt))
            .ToListAsync(cancellationToken);
        var operational = visit.Status is VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending;
        var sellerOwns = actor.Role == UserRole.Seller && visit.SellerId == actor.Id;
        var board = actor.Role == UserRole.Board;
        var canManageDraft = (visit.Status is VisitStatus.Draft or VisitStatus.ChangesRequested) && VisitAccess.CanManageDraft(actor, visit);
        var canDecide = visit.Status == VisitStatus.PendingApproval && actor.Role is UserRole.CommercialManager or UserRole.Administrator or UserRole.Board;
        var canEditReport = sellerOwns && DateTimeOffset.UtcNow >= visit.StartsAt && operational;
        var canClose = sellerOwns && visit.Status == VisitStatus.ReportPending;
        var canDownloadReport = visit.Status == VisitStatus.Closed;
        var canManageAttendees=sellerOwns&&visit.Status is not (VisitStatus.Closed or VisitStatus.Cancelled or VisitStatus.Rejected);
        var now=DateTimeOffset.UtcNow;
        var canStartVisit=sellerOwns&&(visit.Status is VisitStatus.Approved or VisitStatus.InPreparation)&&now>=visit.StartsAt&&now<visit.EndsAt;
        var canFinishVisit=sellerOwns&&visit.Status==VisitStatus.InExecution;
        var canRescheduleVisit = sellerOwns && VisitAccess.IsMissed(visit, visit.Report != null, history.Select(entry => entry.Action));
        var canCancelVisit = canRescheduleVisit || sellerOwns &&
            visit.Status is VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution;

        var actions=await db.Set<VisitActionLink>().AsNoTracking().Where(l=>l.VisitId==id)
            .Select(l=>new PlanVisitItem(l.AssignmentId,l.Assignment.Action.Initiative.Plan.Id,
                l.Assignment.Action.Initiative.Plan.Name,l.Assignment.Action.Title,l.Assignment.Action.Deliverable,
                l.Assignment.Progress,l.Progress,l.Comment,l.AttachmentId,false,l.Assignment.State)).ToListAsync(cancellationToken);
        return new VisitDetailDto(
            visit.Id, visit.Status,
            new VisitClientDto(visit.Client.Id, visit.Client.BusinessName, visit.Client.TradeName),
            visit.Contact is null ? null : new VisitContactDto(visit.Contact.Id, visit.Contact.FullName, visit.Contact.Position, visit.Contact.Email, visit.Contact.Phone),
            User(visit.SellerId) ?? new VisitActorDto(visit.SellerId, "Usuario no disponible"),
            visit.CreatedById.HasValue ? User(visit.CreatedById.Value) : null,
            visit.ApprovedById.HasValue ? User(visit.ApprovedById.Value) : null,
            visit.StartsAt, visit.EndsAt, visit.Location, visit.Objective, visit.PlannedActivities, visit.DecisionNote,
            visit.SubmittedAt, visit.ApprovedAt, visit.DecidedAt,
            visit.Tasks.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Select(task => new VisitTaskDto(
                task.Id, task.Title, User(task.AssigneeId), task.Origin.ToString(), task.Status.ToString(), task.IsRequired, task.DueAt, task.Version,
                task.ResolutionNote, task.ResolvedAt, task.ResolvedById.HasValue ? User(task.ResolvedById.Value) : null,
                task.FollowUpTask is null ? null : new VisitTaskReferenceDto(task.FollowUpTask.Id, task.FollowUpTask.Title, task.FollowUpTask.Status.ToString(), task.FollowUpTask.DueAt),
                task.Comments.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Select(comment => new VisitCommentDto(comment.Id, comment.Text, User(comment.AuthorUserId) ?? new VisitActorDto(comment.AuthorUserId, "Usuario no disponible"), comment.CreatedAt)).ToList(), task.EvidenceId, task.EvidenceNotApplicable)).ToList(),
            visit.Comments.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Select(comment => new VisitCommentDto(comment.Id, comment.Text, User(comment.AuthorUserId) ?? new VisitActorDto(comment.AuthorUserId, "Usuario no disponible"), comment.CreatedAt)).ToList(),
            visit.Report is null ? null : new VisitReportDto(visit.Report.Id,visit.Report.Summary,visit.Report.ActivitiesPerformed,visit.Report.Needs,visit.Report.Agreements,visit.Report.NextSteps,visit.Report.Observations,visit.Report.UpdatedAt),
            visit.Attachments.OrderBy(x=>x.CreatedAt).ThenBy(x=>x.Id).Select(item=>new VisitAttachmentDto(item.Id,item.OriginalName,item.ContentType,item.SizeBytes,item.Description,User(item.UploadedById)??new VisitActorDto(item.UploadedById,"Usuario no disponible"),item.CreatedAt)).ToList(),
            visit.Attendees.Where(x=>x.DirectoryUser!=null).OrderBy(x=>x.DirectoryUser!.DisplayName).Select(x=>new VisitAttendeeDto(x.DirectoryUserId,x.DirectoryUser!.DisplayName,x.DirectoryUser.Email,x.DirectoryUser.Phone,x.DirectoryUser.AccessRole??x.DirectoryUser.Role)).ToList(),
            history,
            new VisitCapabilitiesDto(canManageDraft, canDecide, operational && board, operational && board, operational && (sellerOwns || board), canEditReport, canEditReport, canClose, canDownloadReport,canManageAttendees,visit.Status==VisitStatus.Closed&&(sellerOwns||actor.Role is UserRole.CommercialManager or UserRole.Administrator),canStartVisit,canFinishVisit,canCancelVisit,canRescheduleVisit),actions);
    }
}
