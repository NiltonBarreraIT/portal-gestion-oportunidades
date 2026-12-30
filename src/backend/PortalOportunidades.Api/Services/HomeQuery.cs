using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public static class HomeQuery
{
    private static readonly TimeZoneInfo Chile = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");
    private record Row(long Id, string Client, string Title, DateTimeOffset? Date, string? Seller, long? TaskId, VisitStatus? VisitStatus)
    {
        public string? PlanName { get; init; }
        public string? Priority { get; init; }
        public int? Progress { get; init; }
        public bool Overdue { get; init; }
    }
    private const int DefaultSize = 5;
    private record Section(string Key, int Total, int Page, List<Row> Rows, int? Previous = null, int Size = DefaultSize);

    public static async Task<IResult> Get(HttpContext http, AppDbContext db, long? sellerId,
        string? period, string? section, int? page, CancellationToken ct)
    {
        var actor = http.Actor();
        var now = DateTimeOffset.UtcNow;
        var today = TimeZoneInfo.ConvertTime(now, Chile).Date;
        var month = new DateTime(today.Year, today.Month, 1);
        DateTimeOffset Start(DateTime day)
        {
            // En Santiago el cambio de hora puede omitir la medianoche.
            while (Chile.IsInvalidTime(day)) day = day.AddMinutes(1);
            return TimeZoneInfo.ConvertTimeToUtc(day, Chile);
        }
        var from = Start(month);
        var until = Start(month.AddMonths(1));
        var prior = Start(month.AddMonths(-1));
        var visits = db.Visits.AsNoTracking().ScopeToActor(actor);
        var opportunities = db.Opportunities.AsNoTracking();
        var groups = new List<Section>();
        const int size = DefaultSize;
        async Task Add(string key, IQueryable<Row> source, int? previous = null)
        {
            var total = await source.CountAsync(ct);
            var index = section == key ? Math.Clamp(page ?? 0, 0, Math.Max(0, total-1)/size) : 0;
            groups.Add(new(key, total, index, await source.Skip(index*size).Take(size).ToListAsync(ct), previous));
        }
        IQueryable<Row> Schedule(IQueryable<Visit> query) =>
            from v in query
            join seller in db.Users on v.SellerId equals seller.Id
            orderby v.StartsAt, v.Id
            select new Row(v.Id, v.Client!.BusinessName, v.Objective, v.StartsAt, seller.DisplayName, null, v.Status);

        if (actor.Role == UserRole.Board)
        {
            var done = visits.Where(v => v.Status == VisitStatus.Closed || v.Status == VisitStatus.ReportPending);
            await Add("done", Schedule(done.Where(v => v.StartsAt >= from && v.StartsAt < until)),
                await done.CountAsync(v => v.StartsAt >= prior && v.StartsAt < from, ct));
            await Add("created", opportunities.Where(o => o.CreatedAt >= from && o.CreatedAt < until)
                .OrderByDescending(o => o.CreatedAt).ThenBy(o => o.Id)
                .Select(o => new Row(o.Id, o.Client!.BusinessName, o.Title, o.CreatedAt, o.Seller!.DisplayName, null, null)),
                await opportunities.CountAsync(o => o.CreatedAt >= prior && o.CreatedAt < from, ct));
            return Results.Ok(new { groups });
        }
        if (actor.Role == UserRole.Administrator)
        {
            await Add("errors", opportunities.Where(o => o.QuoteLastError != null && o.QuoteLastError != "")
                .OrderByDescending(o => o.UpdatedAt).ThenBy(o => o.Id)
                .Select(o => new Row(o.Id, o.Client!.BusinessName, o.Title, o.UpdatedAt, null, null, null)));
            var directory = await db.DirectoryUsers.MaxAsync(x => (DateTimeOffset?)x.SyncedAt, ct);
            var quotes = await db.QuoteStatusSyncEvents.MaxAsync(x => (DateTimeOffset?)x.ReceivedAt, ct);
            return Results.Ok(new { groups, directory, quotes });
        }
        var manager = actor.Role == UserRole.CommercialManager;
        var assignments=AssignmentTasks.Visible(db,actor);
        var sellers = manager ? await db.Users.Where(u => db.Visits.Any(v => v.SellerId == u.Id)
            || assignments.Any(s=>s.SellerId==u.Id))
            .OrderBy(u => u.DisplayName).Select(u => new { u.Id, u.DisplayName }).ToListAsync(ct) : null;
        var agenda = visits.Where(v => v.SellerId == actor.Id || v.Attendees.Any(a => a.DirectoryUser!.AppUserId == actor.Id));
        if (manager)
        {
            if (sellerId.HasValue) {
                visits = visits.Where(v => v.SellerId == sellerId.Value);
                assignments=assignments.Where(s=>s.SellerId==sellerId.Value);
            }
            if (period is "today" or "month")
            {
                var first = period == "today" ? Start(today) : from;
                var end = period == "today" ? Start(today.AddDays(1)) : until;
                visits = visits.Where(v => v.StartsAt >= first && v.StartsAt < end);
                var begin=DateOnly.FromDateTime(period=="today"?today:month);
                var limit=period=="today"?begin.AddDays(1):begin.AddMonths(1);
                assignments=assignments.Where(s=>s.Action.Due>=begin && s.Action.Due<limit);
            }
            await Add("review", Schedule(visits.Where(v => v.Status == VisitStatus.PendingApproval)));
        }
        else
        {
            visits = visits.Where(v => v.SellerId == actor.Id);
            await Add("correct", Schedule(visits.Where(v => v.Status == VisitStatus.ChangesRequested &&
                (v.CreatedById == actor.Id || v.CreatedById == null))));
        }
        await Add("reports", Schedule(visits.Where(v => v.Status == VisitStatus.ReportPending)));
        var tasks = TaskListQuery.Pending(db, visits, actor);
        static Section TaskSection(string key, TaskListQuery.TaskPage work) =>
            new(key, work.Total, work.Page, work.Rows.Select(t =>
                new Row(t.VisitId ?? t.Id, t.Client, t.Title, t.DueAt, t.Assignee,
                    t.VisitId == null ? null : t.Id, null)
                {
                    PlanName = t.PlanName, Priority = t.Priority,
                    Progress = t.Progress, Overdue = t.Overdue
                }).ToList(), Size: work.Size);

        var personalPlans = actor.Role == UserRole.Seller;
        var work = await TaskListQuery.Merge(db, tasks,
            personalPlans ? assignments.Where(a => false) : assignments,
            manager ? "overdue" : "all", section == "tasks" ? page : 0, personalPlans ? 7 : size, now, ct);
        groups.Add(TaskSection("tasks", work));
        if (personalPlans)
        {
            var plans = await TaskListQuery.Merge(db, tasks, assignments, "plans", 0, 3, now, ct);
            groups.Add(TaskSection("plans", plans));
        }
        await Add("agenda", Schedule(agenda.Where(v => (v.EndsAt > now &&
            (v.Status == VisitStatus.Approved || v.Status == VisitStatus.InPreparation)) || v.Status == VisitStatus.InExecution)));
        return Results.Ok(new { groups, sellers });
    }
}
