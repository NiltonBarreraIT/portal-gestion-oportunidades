using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using TaskState = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Services;

public static class HomeQuery
{
    private static readonly TimeZoneInfo Chile = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");
    private record Row(long Id, string Client, string Title, DateTimeOffset? Date, string? Seller = null);
    private record Section(string Key, int Total, int Page, List<Row> Rows, int? Previous = null);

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
        const int size = 5;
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
            select new Row(v.Id, v.Client!.BusinessName, v.Objective, v.StartsAt, seller.DisplayName);

        if (actor.Role == UserRole.Board)
        {
            var done = visits.Where(v => v.Status == VisitStatus.Closed || v.Status == VisitStatus.ReportPending);
            await Add("done", Schedule(done.Where(v => v.StartsAt >= from && v.StartsAt < until)),
                await done.CountAsync(v => v.StartsAt >= prior && v.StartsAt < from, ct));
            await Add("created", opportunities.Where(o => o.CreatedAt >= from && o.CreatedAt < until)
                .OrderByDescending(o => o.CreatedAt).ThenBy(o => o.Id)
                .Select(o => new Row(o.Id, o.Client!.BusinessName, o.Title, o.CreatedAt, o.Seller!.DisplayName)),
                await opportunities.CountAsync(o => o.CreatedAt >= prior && o.CreatedAt < from, ct));
            return Results.Ok(new { groups });
        }
        if (actor.Role == UserRole.Administrator)
        {
            await Add("errors", opportunities.Where(o => o.QuoteLastError != null && o.QuoteLastError != "")
                .OrderByDescending(o => o.UpdatedAt).ThenBy(o => o.Id)
                .Select(o => new Row(o.Id, o.Client!.BusinessName, o.Title, o.UpdatedAt, null)));
            var directory = await db.DirectoryUsers.MaxAsync(x => (DateTimeOffset?)x.SyncedAt, ct);
            var quotes = await db.QuoteStatusSyncEvents.MaxAsync(x => (DateTimeOffset?)x.ReceivedAt, ct);
            return Results.Ok(new { groups, directory, quotes });
        }
        var manager = actor.Role == UserRole.CommercialManager;
        var sellers = manager ? await db.Users.Where(u => db.Visits.Any(v => v.SellerId == u.Id))
            .OrderBy(u => u.DisplayName).Select(u => new { u.Id, u.DisplayName }).ToListAsync(ct) : null;
        var agenda = visits.Where(v => v.SellerId == actor.Id || v.Attendees.Any(a => a.DirectoryUser!.AppUserId == actor.Id));
        if (manager)
        {
            if (sellerId.HasValue) visits = visits.Where(v => v.SellerId == sellerId.Value);
            if (period is "today" or "month")
            {
                var first = period == "today" ? Start(today) : from;
                var end = period == "today" ? Start(today.AddDays(1)) : until;
                visits = visits.Where(v => v.StartsAt >= first && v.StartsAt < end);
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
        var active = visits.Where(v => v.Status == VisitStatus.Approved || v.Status == VisitStatus.InPreparation ||
            v.Status == VisitStatus.InExecution || v.Status == VisitStatus.ReportPending);
        await Add("tasks", from t in db.VisitTasks
            join v in active on t.VisitId equals v.Id
            join u in db.Users on t.AssigneeId equals u.Id
            where (t.Status == TaskState.Pending || t.Status == TaskState.InProgress)
                && (manager ? t.DueAt < now : t.AssigneeId == actor.Id)
            orderby t.DueAt == null, t.DueAt, t.Id
            select new Row(v.Id, v.Client!.BusinessName, t.Title, t.DueAt, u.DisplayName));
        await Add("agenda", Schedule(agenda.Where(v => (v.EndsAt > now &&
            (v.Status == VisitStatus.Approved || v.Status == VisitStatus.InPreparation)) || v.Status == VisitStatus.InExecution)));
        return Results.Ok(new { groups, sellers });
    }
}
