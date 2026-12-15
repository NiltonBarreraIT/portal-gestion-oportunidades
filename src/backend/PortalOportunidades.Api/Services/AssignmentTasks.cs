using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public static class AssignmentTasks
{
    public record Update(int Progress, string Comment);

    internal static IQueryable<PlanAssignment> Visible(AppDbContext db, CurrentActor actor)
    {
        var published=db.Set<PlanAssignment>().Where(s=>s.Action.Initiative.Plan.Published);
        return actor.Role switch {
            UserRole.Seller => published.Where(s=>s.SellerId==actor.Id),
            UserRole.CommercialManager or UserRole.Administrator or UserRole.Board => published,
            _ => published.Where(s=>false)
        };
    }

    public static async Task<IResult> Detail(long id,HttpContext http,AppDbContext db,CancellationToken ct)
    {
        var actor=http.Actor();
        var canReview=actor.Role is UserRole.CommercialManager or UserRole.Administrator;
        var row=await Visible(db,actor).Where(s=>s.Id==id).Select(s=>new {
            s.Action.Title, s.Action.Deliverable, s.Action.RequiresVisit, s.Progress,s.State,s.Revision,
            canReview,
            planName=s.Action.Initiative.Plan.Name, initiative=s.Action.Initiative.Name,
            s.Action.Plant,s.Action.Client,s.Action.Brand,s.Action.Due,s.Action.Priority,
            assignee=db.Users.Where(u=>u.Id==s.SellerId).Select(u=>u.DisplayName).FirstOrDefault(),
            entries=s.Entries.OrderByDescending(e=>e.Id).Select(e=>new {
                e.Progress,e.Comment,e.RecordedAt,e.VisitId,e.State,e.PreviousState,
                actor=db.Users.Where(u=>u.Id==(e.ActorId??s.SellerId)).Select(u=>u.DisplayName).FirstOrDefault()
            })
        }).SingleOrDefaultAsync(ct);
        return row==null ? Results.NotFound() : Results.Ok(row);
    }

    public static async Task<IResult> Save(long id,Update input,HttpContext http,AppDbContext db,CancellationToken ct)
    {
        var row=await Visible(db,http.Actor()).Include(s=>s.Action).SingleOrDefaultAsync(s=>s.Id==id,ct);
        if(row==null) return Results.NotFound();
        if(row.State is not ("open" or "returned")) return Results.Conflict();
        if(input.Progress is <0 or >100 || (row.Action.RequiresVisit && input.Progress==100)
            || string.IsNullOrWhiteSpace(input.Comment) || input.Comment.Length>3000)
            return Results.BadRequest();
        ActionReviewService.Record(row,http.Actor().Id,input.Progress,input.Comment);
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
}
