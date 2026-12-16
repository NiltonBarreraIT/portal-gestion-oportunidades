using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using TaskStatus = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Services;

public enum TaskMutationError { None, NotFound, Forbidden, InvalidStatus, InvalidTransition, VisitNotOperable, Conflict }
public sealed record TaskMutationResult(TaskMutationError Error, VisitTask? Task = null, VisitStatus? VisitStatus = null);

public sealed class VisitTaskService(AppDbContext db, AuditRecorder audit)
{
    public async Task<TaskMutationResult> UpdateStatusAsync(long visitId, long taskId, UpdateTaskStatusRequest request, CurrentActor actor, CancellationToken cancellationToken)
    {
        if (!Enum.TryParse<TaskStatus>(request.Status, true, out var target) || target is not (TaskStatus.Pending or TaskStatus.InProgress or TaskStatus.Completed))
            return new(TaskMutationError.InvalidStatus);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var visit = await db.Visits.Include(x => x.Tasks).SingleOrDefaultAsync(x => x.Id == visitId, cancellationToken);
            if (visit is null) return new(TaskMutationError.NotFound);
            var task = visit.Tasks.SingleOrDefault(x => x.Id == taskId);
            if (task is null) return new(TaskMutationError.NotFound);
            var seller = actor.Role == UserRole.Seller && visit.SellerId == actor.Id;
            var board = actor.Role == UserRole.Board;
            if (actor.Role == UserRole.Seller && !seller) return new(TaskMutationError.NotFound);
            if (!seller && !board) return new(TaskMutationError.Forbidden);
            // Seller task outcomes are recorded together with the visit closure.
            if (seller) return new(TaskMutationError.Forbidden);
            if (visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending))
                return new(TaskMutationError.VisitNotOperable);
            if (task.Version != request.Version) return new(TaskMutationError.Conflict);
            if (task.Status == target) return new(TaskMutationError.None, task, visit.Status);
            if (!Allowed(task.Status, target)) return new(TaskMutationError.InvalidTransition);

            var previous = task.Status;
            task.Status = target;
            task.Version++;
            audit.Record(actor, "visit_task.status_changed", "VisitTask", task.Id.ToString(), visit.Id, new { taskId=task.Id, from=previous.ToString(), to=target.ToString() });

            if (seller)
            {
                var desired = DateTimeOffset.UtcNow < visit.StartsAt ? VisitStatus.InPreparation : VisitStatus.InExecution;
                var shouldMove = desired == VisitStatus.InPreparation
                    ? visit.Status == VisitStatus.Approved
                    : visit.Status is VisitStatus.Approved or VisitStatus.InPreparation;
                if (shouldMove)
                {
                    visit.Status = desired;
                    audit.Record(actor, desired == VisitStatus.InPreparation ? "visit.preparation_started" : "visit.execution_started", "Visit", visit.Id.ToString(), visit.Id);
                }
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return new(TaskMutationError.None, task, visit.Status);
            }
            catch (DbUpdateConcurrencyException) when (attempt == 0)
            {
                db.ChangeTracker.Clear();
            }
        }
        return new(TaskMutationError.Conflict);
    }

    private static bool Allowed(TaskStatus from, TaskStatus to) => (from, to) switch
    {
        (TaskStatus.Pending, TaskStatus.InProgress or TaskStatus.Completed) => true,
        (TaskStatus.InProgress, TaskStatus.Pending or TaskStatus.Completed) => true,
        (TaskStatus.Completed, TaskStatus.Pending or TaskStatus.InProgress) => true,
        _ => false
    };
}
