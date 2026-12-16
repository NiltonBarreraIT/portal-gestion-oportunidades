using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public enum InteractionError { None, NotFound, Forbidden, Invalid, VisitNotOperable, Conflict }
public sealed record InteractionPayload(long Id, string Text, long AuthorUserId, DateTimeOffset CreatedAt, string VisitStatus, long? Version = null, string? Origin = null, bool? IsRequired = null, long? AssigneeId = null);
public sealed record InteractionResult(InteractionError Error, InteractionPayload? Payload = null);

public sealed class VisitInteractionService(AppDbContext db, AuditRecorder audit, IdempotencyService idempotency)
{
    public Task<InteractionResult> AddVisitCommentAsync(long visitId, AddCommentRequest request, string key, CurrentActor actor, CancellationToken token) =>
        AddCommentAsync(visitId, null, request, key, actor, token);

    public Task<InteractionResult> AddTaskCommentAsync(long visitId, long taskId, AddCommentRequest request, string key, CurrentActor actor, CancellationToken token) =>
        AddCommentAsync(visitId, taskId, request, key, actor, token);

    private async Task<InteractionResult> AddCommentAsync(long visitId, long? taskId, AddCommentRequest request, string key, CurrentActor actor, CancellationToken token)
    {
        var text = request.Text?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 2000) return new(InteractionError.Invalid);
        var visit = await db.Visits.Include(x => x.Tasks).SingleOrDefaultAsync(x => x.Id == visitId, token);
        if (visit is null || taskId.HasValue && visit.Tasks.All(x => x.Id != taskId)) return new(InteractionError.NotFound);
        var seller = actor.Role == UserRole.Seller && visit.SellerId == actor.Id;
        var board = actor.Role == UserRole.Board;
        if (actor.Role == UserRole.Seller && !seller) return new(InteractionError.NotFound);
        if (!seller && !board) return new(InteractionError.Forbidden);
        if (seller && taskId.HasValue && visit.Tasks.Single(x => x.Id == taskId.Value).Origin == TaskOrigin.Seller)
            return new(InteractionError.Forbidden);
        if (!Operable(visit.Status)) return new(InteractionError.VisitNotOperable);
        var operation = taskId.HasValue ? $"visit-task-comment:{visitId}:{taskId}" : $"visit-comment:{visitId}";
        try
        {
            var result = await idempotency.ExecutePersistedAsync(actor.Id, operation, key, new { text, taskId }, async ct =>
            {
                var now = DateTimeOffset.UtcNow;
                if (taskId.HasValue)
                {
                    var comment = new VisitTaskComment { VisitTaskId=taskId.Value, AuthorUserId=actor.Id, Text=text, CreatedAt=now };
                    db.VisitTaskComments.Add(comment);
                    MoveVisitForSellerActivity(visit, actor, now);
                    await db.SaveChangesAsync(ct);
                    audit.Record(actor, "visit_task.comment_added", "VisitTask", taskId.Value.ToString(), visit.Id, new { taskId, commentId=comment.Id });
                    var payload = new InteractionPayload(comment.Id, comment.Text, actor.Id, comment.CreatedAt, visit.Status.ToString());
                    return new IdempotentResource<InteractionPayload>(payload, comment.Id, JsonSerializer.Serialize(payload));
                }
                else
                {
                    var comment = new VisitComment { VisitId=visit.Id, AuthorUserId=actor.Id, Text=text, CreatedAt=now };
                    db.VisitComments.Add(comment);
                    MoveVisitForSellerActivity(visit, actor, now);
                    await db.SaveChangesAsync(ct);
                    audit.Record(actor, "visit.comment_added", "Visit", visit.Id.ToString(), visit.Id, new { commentId=comment.Id });
                    var payload = new InteractionPayload(comment.Id, comment.Text, actor.Id, comment.CreatedAt, visit.Status.ToString());
                    return new IdempotentResource<InteractionPayload>(payload, comment.Id, JsonSerializer.Serialize(payload));
                }
            }, record => JsonSerializer.Deserialize<InteractionPayload>(record.ResponseJson!)!, token);
            return new(InteractionError.None, result.Value);
        }
        catch (IdempotencyConflictException) { return new(InteractionError.Conflict); }
    }

    public async Task<InteractionResult> AddBoardTaskAsync(long visitId, AddBoardTaskRequest request, string key, CurrentActor actor, CancellationToken token)
    {
        var description = request.Description?.Trim();
        if (string.IsNullOrEmpty(description) || description.Length > 500) return new(InteractionError.Invalid);
        var visit = await db.Visits.SingleOrDefaultAsync(x => x.Id == visitId, token);
        if (visit is null) return new(InteractionError.NotFound);
        if (actor.Role != UserRole.Board) return new(InteractionError.Forbidden);
        if (!Operable(visit.Status)) return new(InteractionError.VisitNotOperable);
        try
        {
            var result = await idempotency.ExecutePersistedAsync(actor.Id, $"board-task:{visitId}", key, new { description, request.DueAt }, async ct =>
            {
                var task = new VisitTask { VisitId=visit.Id, Title=description, AssigneeId=visit.SellerId, CreatedById=actor.Id, Origin=TaskOrigin.Board, IsRequired=true, DueAt=request.DueAt?.ToUniversalTime() };
                db.VisitTasks.Add(task);
                await db.SaveChangesAsync(ct);
                audit.Record(actor, "visit_task.added", "VisitTask", task.Id.ToString(), visit.Id, new { taskId=task.Id, origin="Board" });
                var payload = new InteractionPayload(task.Id, task.Title, actor.Id, task.CreatedAt, visit.Status.ToString(), task.Version, task.Origin.ToString(), task.IsRequired, task.AssigneeId);
                return new IdempotentResource<InteractionPayload>(payload, task.Id, JsonSerializer.Serialize(payload));
            }, record => JsonSerializer.Deserialize<InteractionPayload>(record.ResponseJson!)!, token);
            return new(InteractionError.None, result.Value);
        }
        catch (IdempotencyConflictException) { return new(InteractionError.Conflict); }
    }

    public async Task<InteractionResult> AddFieldTaskAsync(long visitId, AddBoardTaskRequest request, string key, CurrentActor actor, CancellationToken token)
    {
        var description=request.Description?.Trim();
        if(string.IsNullOrEmpty(description)||description.Length>500)return new(InteractionError.Invalid);
        var visit=await db.Visits.SingleOrDefaultAsync(x=>x.Id==visitId,token);
        if(visit is null||actor.Role==UserRole.Seller&&visit.SellerId!=actor.Id)return new(InteractionError.NotFound);
        if(actor.Role!=UserRole.Seller)return new(InteractionError.Forbidden);
        if(DateTimeOffset.UtcNow<visit.StartsAt)return new(InteractionError.VisitNotOperable);
        if(!Operable(visit.Status))return new(InteractionError.VisitNotOperable);
        try
        {
            var result=await idempotency.ExecutePersistedAsync(actor.Id,$"field-task:{visitId}",key,new { description,request.DueAt },async ct=>
            {
                var task=new VisitTask { VisitId=visit.Id,Title=description,AssigneeId=visit.SellerId,CreatedById=actor.Id,Origin=TaskOrigin.Field,DueAt=request.DueAt?.ToUniversalTime() };
                db.VisitTasks.Add(task);
                if(DateTimeOffset.UtcNow>=visit.EndsAt)visit.Status=VisitStatus.ReportPending;else if(visit.Status is VisitStatus.Approved or VisitStatus.InPreparation)visit.Status=VisitStatus.InExecution;
                await db.SaveChangesAsync(ct);
                audit.Record(actor,"visit_task.field_added","VisitTask",task.Id.ToString(),visit.Id,new { taskId=task.Id,origin="Field" });
                var payload=new InteractionPayload(task.Id,task.Title,actor.Id,task.CreatedAt,visit.Status.ToString(),task.Version,task.Origin.ToString(),task.IsRequired,task.AssigneeId);
                return new IdempotentResource<InteractionPayload>(payload,task.Id,JsonSerializer.Serialize(payload));
            },record=>JsonSerializer.Deserialize<InteractionPayload>(record.ResponseJson!)!,token);
            return new(InteractionError.None,result.Value);
        }
        catch(IdempotencyConflictException){return new(InteractionError.Conflict);}
    }

    private void MoveVisitForSellerActivity(Visit visit, CurrentActor actor, DateTimeOffset now)
    {
        if (actor.Role != UserRole.Seller || visit.SellerId != actor.Id) return;
        var desired = now < visit.StartsAt ? VisitStatus.InPreparation : VisitStatus.InExecution;
        var move = desired == VisitStatus.InPreparation ? visit.Status == VisitStatus.Approved : visit.Status is VisitStatus.Approved or VisitStatus.InPreparation;
        if (!move) return;
        visit.Status = desired;
        audit.Record(actor, desired == VisitStatus.InPreparation ? "visit.preparation_started" : "visit.execution_started", "Visit", visit.Id.ToString(), visit.Id);
    }

    private static bool Operable(VisitStatus status) => status is VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending;
}
