using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using TaskState = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Services;

public static class TaskListQuery
{
    internal static IQueryable<VisitTask> Pending(AppDbContext db, IQueryable<Visit> visits, CurrentActor actor)
    {
        var active = visits.Where(v => v.Status == VisitStatus.Approved || v.Status == VisitStatus.InPreparation ||
            v.Status == VisitStatus.InExecution || v.Status == VisitStatus.ReportPending);
        var tasks = db.VisitTasks.AsNoTracking().Where(t =>
            (t.Status == TaskState.Pending || t.Status == TaskState.InProgress) &&
            active.Any(v => v.Id == t.VisitId));
        return actor.Role == UserRole.Seller
            ? tasks.Where(t => t.AssigneeId == actor.Id && t.Visit!.SellerId == actor.Id)
            : tasks;
    }

    public static async Task<IResult> Get(HttpContext http, AppDbContext db, string? filter, int? page, CancellationToken ct)
    {
        var actor = http.Actor();
        var now = DateTimeOffset.UtcNow;
        var visits = db.Visits.ScopeToActor(actor);
        var tasks = Pending(db, visits, actor);
        if (filter == "followup")
        {
            // El cierre conserva las resoluciones originales y crea tareas de terreno separadas.
            tasks = db.VisitTasks.AsNoTracking().Where(t => t.Origin == TaskOrigin.Field &&
                t.ResolvedAt == null && visits.Any(v => v.Id == t.VisitId && v.Status == VisitStatus.Closed));
            if (actor.Role == UserRole.Seller)
                tasks = tasks.Where(t => t.AssigneeId == actor.Id && t.Visit!.SellerId == actor.Id);
        }
        else if (filter == "overdue") tasks = tasks.Where(t => t.DueAt < now);
        else if (filter == "progress") tasks = tasks.Where(t => t.Status == TaskState.InProgress);
        else if (filter is not (null or "all")) return Results.BadRequest();

        const int size = 12;
        var total = await tasks.CountAsync(ct);
        var index = Math.Clamp(page ?? 0, 0, Math.Max(0, total - 1) / size);
        var rows = await tasks.OrderBy(t => t.DueAt == null).ThenBy(t => t.DueAt).ThenBy(t => t.Id)
            .Skip(index * size).Take(size)
            .Select(t => new {
                t.Id, t.VisitId, t.Title, t.DueAt,
                original = db.VisitTasks.Where(o => o.VisitId == t.VisitId && o.FollowUpTaskId == t.Id)
                    .Select(o => o.Title).FirstOrDefault(),
                client = t.Visit!.Client!.BusinessName,
                assignee = db.Users.Where(u => u.Id == t.AssigneeId).Select(u => u.DisplayName).FirstOrDefault(),
                overdue = t.DueAt != null && t.DueAt < now,
                inProgress = t.Status == TaskState.InProgress
            }).ToListAsync(ct);
        return Results.Ok(new { total, page = index, size, rows });
    }
}
