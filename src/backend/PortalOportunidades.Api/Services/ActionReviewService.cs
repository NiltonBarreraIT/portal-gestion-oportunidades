using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public static class ActionReviewService
{
    public record DecisionInput(string Decision, int Revision, string? Comment);

    public static void Record(PlanAssignment row,long actorId,int progress,string comment,long? visitId=null)
    {
        var state=progress==100?"review":row.State;
        Transition(row,actorId,state,progress,comment,visitId);
    }

    private static void Transition(PlanAssignment row,long actorId,string state,int progress,string comment,long? visitId=null)
    {
        row.Entries.Add(new AssignmentEntry {
            ActorId=actorId, PreviousState=row.State, State=state,
            VisitId=visitId, Progress=progress, Comment=comment.Trim()
        });
        row.Revision++;
        row.Progress=progress;
        row.State=state;
    }

    public static async Task<IResult> Decide(long id,DecisionInput input,HttpContext http,AppDbContext db,CancellationToken ct)
    {
        var actor=http.Actor();
        var row=await AssignmentTasks.Visible(db,actor).SingleOrDefaultAsync(s=>s.Id==id,ct);
        if(row==null) return Results.NotFound();
        if(row.Revision!=input.Revision || row.State is "approved" or "cancelled") return Results.Conflict();
        if(input.Comment?.Length>3000 || (input.Decision!="approve" && string.IsNullOrWhiteSpace(input.Comment)))
            return Results.BadRequest();
        if(input.Decision=="cancel")
            Transition(row,actor.Id,"cancelled",row.Progress,input.Comment!);
        else if(row.State!="review") return Results.Conflict();
        else if(input.Decision=="approve")
            Transition(row,actor.Id,"approved",100,string.IsNullOrWhiteSpace(input.Comment)?"Resultado aprobado":input.Comment);
        else if(input.Decision=="return")
        {
            var previous=await db.Set<AssignmentEntry>().Where(e=>e.PlanAssignmentId==id && e.Progress<100)
                .OrderByDescending(e=>e.Id).Select(e=>e.Progress).FirstOrDefaultAsync(ct);
            Transition(row,actor.Id,"returned",previous,input.Comment!);
        }
        else return Results.BadRequest();
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    public static async Task<IResult> Dashboard(HttpContext http,AppDbContext db,CancellationToken ct)
    {
        var today=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow,"America/Santiago").Date);
        var rows=await AssignmentTasks.Visible(db,http.Actor()).AsNoTracking().OrderBy(s=>s.Action.Due).ThenBy(s=>s.Id)
            .Select(s=>new {
                s.Id,s.SellerId,s.State,s.Progress,s.Action.Title,s.Action.Due,s.Action.HorizonDays,
                client=s.Action.Account != null ? s.Action.Account.BusinessName : s.Action.Client,
                s.Action.ClientId,s.Action.PublishedAt,
                planId=s.Action.Initiative.Plan.Id,plan=s.Action.Initiative.Plan.Name,s.Action.Initiative.Plan.Zone,
                initiativeId=s.Action.Initiative.Id,initiative=s.Action.Initiative.Name,
                seller=db.Users.Where(u=>u.Id==s.SellerId).Select(u=>u.DisplayName).FirstOrDefault(),
                overdue=s.Action.Due<today && (s.State=="open" || s.State=="returned"),
                relatedVisits=db.Set<VisitActionLink>().Where(link=>link.AssignmentId==s.Id)
                    .Select(link=>link.VisitId).ToList(),
                opportunities=db.Set<OpportunityActionLink>().Where(l=>l.AssignmentId==s.Id)
                    .Select(l=>new {l.Opportunity.Id,l.Opportunity.Title,l.Opportunity.EstimatedAmount,
                        l.Opportunity.QuoteRequestId,l.Opportunity.QuoteNumber,l.Opportunity.QuoteStatus}).ToList(),
                visits=(from l in db.Set<VisitActionLink>()
                        join v in db.Visits on l.VisitId equals v.Id
                        where l.AssignmentId==s.Id && (v.Status==VisitStatus.Closed || v.Status==VisitStatus.ReportPending)
                        select v.Id).ToList()
            }).ToListAsync(ct);
        return Results.Ok(rows);
    }
}
