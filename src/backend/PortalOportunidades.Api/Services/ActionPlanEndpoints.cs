using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using static PortalOportunidades.Api.Domain.UserRole;

namespace PortalOportunidades.Api.Services;

public static class ActionPlanEndpoints
{
    public record Draft(string Name,string Zone,string Objective,string Indicator,DateOnly Start,DateOnly End,Initiative[] Initiatives,int Version=0);
    public record Initiative(string Name, Activity[] Actions);
    public record Activity(string Title,string Deliverable,string Priority,DateOnly Due,bool RequiresVisit,
        string? Brand,string? Client,string? Plant,long[] SellerIds,string? SourceKey=null);

    internal static IQueryable<AppUser> Sellers(AppDbContext db) =>
        db.Users.Where(u => u.IsActive && u.Role == Seller && !u.Email.EndsWith("@local"));

    static IQueryable<CommercialPlan> Plans(AppDbContext db) =>
        db.Plans.Include(p=>p.Initiatives).ThenInclude(i=>i.Actions).ThenInclude(a=>a.Assignments);

    public static void MapActionPlans(this RouteGroupBuilder secured)
    {
        var group = secured.MapGroup("/planes");
        group.MapGet("", List).AllowRoles(Board, Administrator, CommercialManager, Seller);
        group.MapGet("/vendedores", async (AppDbContext db) =>
            await Sellers(db).OrderBy(u=>u.DisplayName).Select(u=>new {u.Id,u.DisplayName}).ToListAsync())
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPost("", (Draft input,AppDbContext db,HttpContext ctx)=>Save(input,db,ctx,null))
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPut("/{id:long}", (long id,Draft input,AppDbContext db,HttpContext ctx)=>Save(input,db,ctx,id))
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPost("/{id:long}/publicar", Publish).AllowRoles(Board, Administrator, CommercialManager);
    }

    static async Task<IResult> List(AppDbContext db,HttpContext ctx)
    {
        var actor=ctx.Actor();
        var personal=actor.Role==Seller;
        var query=Plans(db).AsNoTracking();
        if(personal) query=query.Where(p=>p.Published && p.Initiatives.Any(i=>
            i.Actions.Any(a=>a.Assignments.Any(s=>s.SellerId==actor.Id))));
        var plans=await query.OrderByDescending(p=>p.Id).ToListAsync();
        bool Visible(PlanAction a)=>!personal || a.Assignments.Any(s=>s.SellerId==actor.Id);
        return Results.Ok(plans.Select(p=>new {
            p.Id,p.Version,p.Name,p.Zone,p.Objective,p.Indicator,p.Start,p.End,p.Published,
            hasReferences=!personal && p.BusinessReferences!=null,
            initiatives=p.Initiatives.Where(i=>!personal || i.Actions.Any(Visible)).OrderBy(i=>i.Id).Select(i=>new {
                i.Name,actions=i.Actions.Where(Visible).OrderBy(a=>a.Id).Select(a=>new {
                    a.Title,a.Priority,a.Due,a.Brand,a.Client,a.Plant,a.RequiresVisit,a.Deliverable,a.SourceKey,
                    sellerIds=a.Assignments.Where(s=>!personal || s.SellerId==actor.Id).Select(s=>s.SellerId),
                    assignments=a.Assignments.Where(s=>p.Published && (!personal || s.SellerId==actor.Id))
                        .Select(s=>new {s.Id,s.SellerId,s.Progress,s.State})
                })
            })
        }));
    }

    static async Task<IResult> Save(Draft input,AppDbContext db,HttpContext ctx,long? id)
    {
        var p=id==null ? new CommercialPlan {CreatedById=ctx.Actor().Id} :
            await Plans(db).SingleOrDefaultAsync(x=>x.Id==id);
        if(p==null) return Results.NotFound();
        if(p.Published || p.Version!=input.Version) return Results.Conflict();
        if(new[]{input.Name,input.Zone,input.Objective,input.Indicator}.Any(string.IsNullOrWhiteSpace)
            || input.Start==default || input.End<input.Start || input.Initiatives is not {Length:>0})
            return Results.BadRequest();
        p.Name=input.Name.Trim();
        p.Zone=input.Zone.Trim();
        p.Objective=input.Objective.Trim();
        p.Indicator=input.Indicator.Trim();
        p.Start=input.Start;
        p.End=input.End;
        p.Initiatives.Clear();
        foreach(var item in input.Initiatives)
        {
            if(string.IsNullOrWhiteSpace(item?.Name) || item.Actions is not {Length:>0}) return Results.BadRequest();
            var initiative=new PlanInitiative {Name=item.Name.Trim()};
            p.Initiatives.Add(initiative);
            foreach(var a in item.Actions)
            {
                if(string.IsNullOrWhiteSpace(a?.Title) || string.IsNullOrWhiteSpace(a.Deliverable)
                    || a.Priority is not ("Alta" or "Media" or "Baja") || a.Due<p.Start || a.Due>p.End
                    || a.SellerIds==null) return Results.BadRequest();
                initiative.Actions.Add(new PlanAction {
                    Title=a.Title.Trim(),Deliverable=a.Deliverable.Trim(),Priority=a.Priority,Due=a.Due,
                    Client=a.Client,Plant=a.Plant,Brand=a.Brand,RequiresVisit=a.RequiresVisit,SourceKey=a.SourceKey,
                    Assignments=a.SellerIds.Distinct().Select(s=>new PlanAssignment{SellerId=s}).ToList()
                });
            }
        }
        if(id==null) db.Plans.Add(p);
        else p.Version++;
        return await Persist(p,db);
    }

    static async Task<IResult> Publish(long id,AppDbContext db)
    {
        var p=await Plans(db).SingleOrDefaultAsync(x=>x.Id==id);
        if(p==null) return Results.NotFound();
        if(p.Published) return Results.Ok(new {p.Id});
        if(p.Initiatives.SelectMany(i=>i.Actions).Any(a=>a.Assignments.Count==0)) return Results.BadRequest();
        p.Published=true;
        p.Version++;
        return await Persist(p,db);
    }

    static async Task<IResult> Persist(CommercialPlan p,AppDbContext db)
    {
        var ids=p.Initiatives.SelectMany(i=>i.Actions).SelectMany(a=>a.Assignments)
            .Select(s=>s.SellerId).Distinct().ToArray();
        if(ids.Length>0 && await Sellers(db).CountAsync(u=>ids.Contains(u.Id))!=ids.Length)
            return Results.BadRequest();
        try { await db.SaveChangesAsync(); }
        catch(DbUpdateConcurrencyException) { return Results.Conflict(); }
        return Results.Ok(new {p.Id});
    }
}
