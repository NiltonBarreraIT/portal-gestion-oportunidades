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
        else if (filter is not (null or "all" or "overdue" or "progress" or "plans")) return Results.BadRequest();

        var result = await Merge(db, tasks, AssignmentTasks.Visible(db, actor), filter, page, 12, now, ct);
        var visitsOnPage = result.Rows.Where(t => t.VisitId.HasValue).Select(t => t.VisitId!.Value).Distinct().ToArray();
        if (visitsOnPage.Length == 0) return Results.Ok(result);
        var quotes = await db.Opportunities.AsNoTracking()
            .Where(o => visitsOnPage.Contains(o.VisitId) && (actor.Role != UserRole.Seller || o.SellerId == actor.Id)
                && (o.QuoteRequestId != null || o.QuoteNumber != null))
            .OrderBy(o => o.Id)
            .Select(o => new { o.VisitId, o.Id, o.QuoteNumber, o.Title }).ToListAsync(ct);
        var byVisit = quotes.ToLookup(q => q.VisitId);
        foreach (var task in result.Rows.Where(t => t.VisitId.HasValue))
            task.Quotes = byVisit[task.VisitId!.Value].Select(q => new Quote(q.Id, q.QuoteNumber, q.Title)).ToList();
        return Results.Ok(result);
    }

    internal record Quote(long OpportunityId, string? Number, string Title);
    internal record Item(long Id,long? VisitId,string Title,DateTimeOffset? DueAt,string? Original,
        string Client,string? Assignee,bool Overdue,bool InProgress,string? PlanName,string? Priority,int? Progress)
    {
        public string? ContactName { get; init; }
        public string? ContactPosition { get; init; }
        public long? Version { get; init; }
        public List<Quote> Quotes { get; set; } = [];
    }
    internal record TaskPage(int Total,int Page,int Size,List<Item> Rows);
    private static readonly TimeZoneInfo Chile=TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");

    internal static async Task<TaskPage> Merge(AppDbContext db,IQueryable<VisitTask> tasks,
        IQueryable<PlanAssignment> assignments,string? filter,int? page,int size,DateTimeOffset now,CancellationToken ct)
    {
        var today=DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now,Chile).Date);
        assignments=assignments.Where(s=>s.State=="open" || s.State=="returned");
        if(filter=="followup") assignments=assignments.Where(s=>false);
        if(filter=="plans") tasks=tasks.Where(t=>false);
        if(filter=="overdue"){
            tasks=tasks.Where(t=>t.DueAt<now);
            assignments=assignments.Where(s=>s.Action.Due<today);
        }
        if(filter=="progress"){
            tasks=tasks.Where(t=>t.Status==TaskState.InProgress);
            assignments=assignments.Where(s=>s.Progress>0);
        }
        var visitCount=await tasks.CountAsync(ct);
        var planCount=await assignments.CountAsync(ct);
        var total=visitCount+planCount;
        var index = Math.Clamp(page ?? 0, 0, Math.Max(0, total - 1) / size);
        // Solo leer el intervalo que podría entrar en la página al combinar ambos orígenes.
        var offset=index*size;
        var skipVisits=Math.Max(0,offset-planCount);
        var skipPlans=Math.Max(0,offset-visitCount);
        var rows = await tasks.OrderBy(t => t.DueAt == null).ThenBy(t => t.DueAt).ThenBy(t => t.Id)
            .Skip(skipVisits).Take(offset+size-skipVisits)
            .Select(t => new {
                t.Id, t.VisitId, t.Title, t.DueAt, t.Version,
                contactName = t.Visit!.Contact == null ? null : t.Visit.Contact.FullName,
                contactPosition = t.Visit.Contact == null ? null : t.Visit.Contact.Position,
                original = db.VisitTasks.Where(o => o.VisitId == t.VisitId && o.FollowUpTaskId == t.Id)
                    .Select(o => o.Title).FirstOrDefault(),
                client = t.Visit!.Client!.BusinessName,
                assignee = db.Users.Where(u => u.Id == t.AssigneeId).Select(u => u.DisplayName).FirstOrDefault(),
                overdue = t.DueAt != null && t.DueAt < now,
                inProgress = t.Status == TaskState.InProgress
            }).ToListAsync(ct);
        var plans=await assignments.OrderBy(s=>s.Action.Due).ThenBy(s=>s.Id)
            .Skip(skipPlans).Take(offset+size-skipPlans)
            .Select(s=>new {s.Id,s.Progress,s.Action.Title,s.Action.Client,s.Action.Priority,s.Action.Due,
                plan=s.Action.Initiative.Plan.Name,
                seller=db.Users.Where(u=>u.Id==s.SellerId).Select(u=>u.DisplayName).FirstOrDefault()})
            .ToListAsync(ct);
        var combined=rows.Select(r=>new Item(r.Id,r.VisitId,r.Title,r.DueAt,r.original,r.client,r.assignee,
                r.overdue,r.inProgress,null,null,null)
                { ContactName = r.contactName, ContactPosition = r.contactPosition, Version = r.Version })
            .Concat(plans.Select(s=>new Item(s.Id,null,s.Title,
                TimeZoneInfo.ConvertTimeToUtc(s.Due.ToDateTime(TimeOnly.MaxValue),Chile),null,
                s.Client??"",s.seller,s.Due<today,s.Progress>0,s.plan,s.Priority,s.Progress)))
            .OrderBy(r=>r.DueAt==null).ThenBy(r=>r.DueAt).ThenBy(r=>r.VisitId==null).ThenBy(r=>r.Id)
            .Skip(offset-skipPlans-skipVisits).Take(size).ToList();
        return new(total,index,size,combined);
    }
}
