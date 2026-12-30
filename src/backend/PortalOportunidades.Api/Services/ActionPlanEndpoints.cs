using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using static PortalOportunidades.Api.Domain.UserRole;

namespace PortalOportunidades.Api.Services;

public static class ActionPlanEndpoints
{
    public record Draft(string Name,string Zone,string Objective,string Indicator,DateOnly Start,DateOnly End,Initiative[] Initiatives,int Version=0,PlanDeliverable[]? Deliverables=null);
    public record Initiative(string Name, Activity[] Actions, long? Id = null);
    public record Expansion(int Version, Initiative[] Initiatives);
    public record ObjectivesEdit(string Strategies, string Metrics, int Version, ObjectiveExpectation[]? Expectations = null);
    public record PlanDetails(int Version, string Name, string Zone, string Objective, string Indicator, DateOnly Start, DateOnly End, PlanDeliverable[]? Deliverables=null);
    public record InitiativeEdit(int Version, string Name, ActionEdit[] Actions);
    public record ActionEdit(long Id, string Title, string Deliverable, string Priority, DateOnly Due, string? Plant, string? Brand,
        long? SellerId = null, bool UpdateClient = false, long? ClientId = null, int? HorizonDays = null, string? Comment = null, long? ZoneLeaderId = null);
    public record Activity(string Title,string Deliverable,string Priority,DateOnly Due,bool RequiresVisit,
        string? Brand,string? Client,string? Plant,long[] SellerIds,string? SourceKey=null,long? ClientId=null,int HorizonDays=30,string? Comment=null,long? ZoneLeaderId=null);

    internal static IQueryable<AppUser> Sellers(AppDbContext db, bool includeDemo = false) =>
        db.Users.Where(u => u.IsActive && u.Role == Seller && (includeDemo || !u.Email.EndsWith("@local")));

    static bool IsDemoRequest(HttpContext ctx) =>
        ctx.User.Identity?.AuthenticationType == DevelopmentAuthHandler.AuthenticationScheme;

    static async Task<bool> ValidZoneLeaders(AppDbContext db, Initiative[] initiatives, CancellationToken ct)
    {
        var ids=initiatives.SelectMany(i=>i.Actions).Where(a=>a.ZoneLeaderId.HasValue)
            .Select(a=>a.ZoneLeaderId!.Value).Distinct().ToArray();
        return ids.Length==0||await db.Users.CountAsync(u=>ids.Contains(u.Id)&&u.IsActive&&u.Role==CommercialManager,ct)==ids.Length;
    }

    static IQueryable<CommercialPlan> Plans(AppDbContext db) =>
        db.Plans.Include(p=>p.Initiatives).ThenInclude(i=>i.Actions).ThenInclude(a=>a.Assignments)
            .Include(p=>p.Initiatives).ThenInclude(i=>i.Actions).ThenInclude(a=>a.Assignments).ThenInclude(s=>s.Entries)
            .Include(p=>p.Initiatives).ThenInclude(i=>i.Actions).ThenInclude(a=>a.Account)
            .Include(p=>p.Initiatives).ThenInclude(i=>i.Actions).ThenInclude(a=>a.ZoneLeader);

    static IQueryable<ClientPortfolio> Portfolios(AppDbContext db) =>
        db.ClientPortfolios.AsNoTracking().Where(p=>p.Client!.IsActive &&
            p.Seller!.IsActive && p.Seller.Role==Seller && !p.Seller.Email.EndsWith("@local"));

    public static void MapActionPlans(this RouteGroupBuilder secured)
    {
        var group = secured.MapGroup("/planes");
        var objectives = group.MapGroup("/objetivos/{year:int}").AllowRoles(Board, Administrator, CommercialManager);
        objectives.MapGet("", ListObjectives);
        group.MapGet("/mis-objetivos/{year:int}", async (int year, HttpContext ctx, AppDbContext db, CancellationToken ct) => {
            var sellerId = ctx.Actor().Id;
            var personal = await (from entry in db.Set<UserPlanObjectives>()
                                  join user in db.DirectoryUsers on entry.DirectoryUserId equals user.Id
                                  where user.IsActive && user.AppUserId == sellerId && entry.Year == year
                                  select new { entry.Strategies, entry.Metrics, entry.ExpectationsJson }).FirstOrDefaultAsync(ct);
            return Results.Ok(new {
                Strategies = personal?.Strategies ?? "",
                Metrics = personal?.Metrics ?? "",
                Expectations = ReadExpectations(personal?.ExpectationsJson)
            });
        }).AllowRoles(Seller);
        objectives.MapPut("/{userId:long}", SaveObjectives);
        group.MapGet("/carteras",async (AppDbContext db,CancellationToken ct)=>
            await Portfolios(db).OrderBy(p=>p.Client!.BusinessName)
                .Select(p=>new {p.SellerId,id=p.ClientId,name=p.Client!.BusinessName,p.Client.TradeName,p.Client.TaxId})
                .ToListAsync(ct)).AllowRoles(Board,Administrator,CommercialManager);
        group.MapGet("", List).AllowRoles(Board, Administrator, CommercialManager, Seller);
        group.MapGet("/vendedores", async (AppDbContext db, HttpContext ctx) =>
            await Sellers(db, IsDemoRequest(ctx)).OrderBy(u=>u.DisplayName).Select(u=>new {u.Id,u.DisplayName}).ToListAsync())
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapGet("/lideres", async (AppDbContext db) =>
            await db.Users.AsNoTracking().Where(u=>u.IsActive&&u.Role==CommercialManager)
                .OrderBy(u=>u.DisplayName).Select(u=>new {u.Id,u.DisplayName}).ToListAsync())
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPost("", (Draft input,AppDbContext db,HttpContext ctx)=>Save(input,db,ctx,null))
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPut("/{id:long}", (long id,Draft input,AppDbContext db,HttpContext ctx)=>Save(input,db,ctx,id))
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPut("/{id:long}/datos", UpdateDetails).AllowRoles(Board, Administrator, CommercialManager);
        group.MapPut("/{id:long}/iniciativas/{initiativeId:long}", UpdateInitiative).AllowRoles(Board, Administrator, CommercialManager);
        group.MapPost("/{id:long}/publicar", (long id,AppDbContext db,HttpContext ctx)=>Publish(id,db,ctx)).AllowRoles(Board, Administrator, CommercialManager);
        group.MapPut("/{id:long}/ampliacion", (long id, Expansion input, AppDbContext db, HttpContext ctx) => Expand(id, input, db, ctx.Actor(), ctx, false))
            .AllowRoles(Board, Administrator, CommercialManager);
        group.MapPost("/{id:long}/ampliacion/publicar", (long id, Expansion input, AppDbContext db, HttpContext ctx) => Expand(id, input, db, ctx.Actor(), ctx, true))
            .AllowRoles(Board, Administrator, CommercialManager);
    }

    static async Task<IResult> ListObjectives(int year, AppDbContext db, CancellationToken ct)
    {
        var entries = db.Set<UserPlanObjectives>().Where(entry => entry.Year == year);
        var rows = from user in db.DirectoryUsers.AsNoTracking()
                   where user.IsActive
                   join entry in entries on user.Id equals entry.DirectoryUserId into objectives
                   from entry in objectives.DefaultIfEmpty()
                   orderby user.DisplayName, user.Id
                   select new {
                       user.Id, user.AppUserId, user.DisplayName, Role = user.AccessRole ?? user.Role,
                       Strategies = entry == null ? "" : entry.Strategies,
                       Metrics = entry == null ? "" : entry.Metrics,
                       ExpectationsJson = entry == null ? "[]" : entry.ExpectationsJson,
                       Version = entry == null ? 0 : entry.Version
                   };
        var result = await rows.ToListAsync(ct);
        return Results.Ok(result.Select(row => new {
            row.Id, row.AppUserId, row.DisplayName, row.Role, row.Strategies, row.Metrics, row.Version,
            Expectations = ReadExpectations(row.ExpectationsJson)
        }));
    }

    static ObjectiveExpectation[] ReadExpectations(string? json) =>
        string.IsNullOrWhiteSpace(json) ? [] : JsonSerializer.Deserialize<ObjectiveExpectation[]>(json) ?? [];

    static async Task<IResult> SaveObjectives(int year, long userId, ObjectivesEdit input, AppDbContext db, CancellationToken ct)
    {
        if (input.Strategies is null || input.Metrics is null || input.Strategies.Length > 8000 || input.Metrics.Length > 8000)
            return Results.ValidationProblem(new Dictionary<string, string[]> {
                ["strategies"] = ["Cada campo admite hasta 8000 caracteres."]
            });
        if (input.Expectations is { } expectations &&
            (expectations.Length > 50 || expectations.Any(item => item is null ||
                string.IsNullOrWhiteSpace(item.Objective) || item.Objective.Length > 1000 ||
                item.Indicator is null || item.Indicator.Length > 1000 ||
                item.Target is null || item.Target.Length > 500)))
            return Results.ValidationProblem(new Dictionary<string, string[]> {
                ["expectations"] = ["Registra hasta 50 objetivos. Cada uno requiere un objetivo de hasta 1000 caracteres."]
            });
        if (!await db.DirectoryUsers.AnyAsync(user => user.Id == userId && user.IsActive, ct))
            return Results.NotFound();
        var entries = db.Set<UserPlanObjectives>();
        var entry = await entries.FindAsync([userId, year], ct);
        if ((entry?.Version ?? 0) != input.Version) return Results.Conflict();
        if (entry is null)
        {
            entry = new UserPlanObjectives { DirectoryUserId = userId, Year = year };
            entries.Add(entry);
        }
        entry.Strategies = input.Strategies;
        entry.Metrics = input.Metrics;
        if (input.Expectations is not null)
            entry.ExpectationsJson = JsonSerializer.Serialize(input.Expectations);
        entry.Version++;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" })
        { return Results.Conflict(); }
        return Results.Ok(new { entry.Version });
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
            deliverables=JsonSerializer.Deserialize<PlanDeliverable[]>(p.DeliverablesJson) ?? [],
            hasReferences=!personal && p.BusinessReferences!=null,
            expansion = !personal && p.ExpansionDraft != null ? JsonSerializer.Deserialize<Initiative[]>(p.ExpansionDraft) : null,
            initiatives=p.Initiatives.Where(i=>!personal || i.Actions.Any(Visible)).OrderBy(i=>i.Id).Select(i=>new {
                i.Id,i.Name,actions=i.Actions.Where(Visible).OrderBy(a=>a.Id).Select(a=>new {
                    a.Id,a.Title,a.Priority,a.Due,a.HorizonDays,a.Brand,a.ClientId,client=a.Account?.BusinessName??a.Client,a.Plant,a.RequiresVisit,a.Deliverable,a.Comment,a.ZoneLeaderId,zoneLeaderName=a.ZoneLeader!=null?a.ZoneLeader.DisplayName:null,a.SourceKey,
                    sellerIds=a.Assignments.Where(s=>!personal || s.SellerId==actor.Id).Select(s=>s.SellerId),
                    assignments=a.Assignments.Where(s=>p.Published && (!personal || s.SellerId==actor.Id))
                        .Select(s=>new {s.Id,s.SellerId,s.Progress,s.State,
                            sellerName=db.Users.Where(user=>user.Id==s.SellerId).Select(user=>user.DisplayName).FirstOrDefault(),
                            lastComment=s.Entries.OrderByDescending(entry=>entry.RecordedAt).Select(entry=>entry.Comment).FirstOrDefault(),
                            lastUpdated=s.Entries.OrderByDescending(entry=>entry.RecordedAt).Select(entry=>(DateTimeOffset?)entry.RecordedAt).FirstOrDefault()})
                })
            })
        }));
    }

    static async Task<IResult> UpdateInitiative(long id, long initiativeId, InitiativeEdit input, AppDbContext db, HttpContext ctx)
    {
        var plan = await Plans(db)
            .SingleOrDefaultAsync(p => p.Id == id, ctx.RequestAborted);
        var initiative = plan?.Initiatives.SingleOrDefault(i => i.Id == initiativeId);
        if (plan is null || initiative is null) return Results.NotFound();
        if (!plan.Published || plan.Version != input.Version) return Results.Conflict();
        var actions = initiative.Actions.ToDictionary(a => a.Id);
        var requestedLeaders=input.Actions?.Where(a=>a.ZoneLeaderId.HasValue).Select(a=>a.ZoneLeaderId!.Value).Distinct().ToArray()??[];
        if(requestedLeaders.Length>0&&await db.Users.CountAsync(u=>requestedLeaders.Contains(u.Id)&&u.IsActive&&u.Role==CommercialManager,ctx.RequestAborted)!=requestedLeaders.Length)
            return Results.ValidationProblem(new Dictionary<string,string[]>{{"zoneLeaderId",["Selecciona un líder comercial activo."]}});
        if (string.IsNullOrWhiteSpace(input.Name) || input.Actions is null ||
            input.Actions.Any(a => a is null || string.IsNullOrWhiteSpace(a.Title) ||
                string.IsNullOrWhiteSpace(a.Deliverable) || a.Priority is not ("Alta" or "Media" or "Baja") ||
                (a.Comment?.Length ?? 0) > 3000 ||
                a.HorizonDays is not null and not (30 or 60 or 90) ||
                a.Due < plan.Start || a.Due > plan.End) ||
            !input.Actions.Select(a => a.Id).Order().SequenceEqual(actions.Keys.Order()))
            return Results.ValidationProblem(new Dictionary<string, string[]> {
                ["actions"] = ["Revisa el nombre, la descripción, el resultado esperado y los vencimientos de las acciones."]
            });

        var reassigned = new List<PlanAction>();
        var actor = ctx.Actor();
        initiative.Name = input.Name.Trim();
        foreach (var edit in input.Actions)
        {
            var action = actions[edit.Id];
            action.Title = edit.Title.Trim();
            action.Deliverable = edit.Deliverable.Trim();
            action.Comment = edit.Comment?.Trim() ?? "";
            action.ZoneLeaderId=edit.ZoneLeaderId;
            action.Priority = edit.Priority;
            action.Due = edit.Due;
            if (edit.HorizonDays is int horizonDays) action.HorizonDays = horizonDays;
            action.Plant = edit.Plant?.Trim();
            action.Brand = edit.Brand?.Trim();
            var changeSeller = edit.SellerId.HasValue && action.Assignments.All(a => a.SellerId != edit.SellerId);
            var changeClient = edit.UpdateClient && (action.ClientId != edit.ClientId ||
                (edit.ClientId == null && !string.IsNullOrWhiteSpace(action.Client)));
            if (!changeSeller && !changeClient)
                continue;
            var assignment = action.Assignments.Count == 1 ? action.Assignments[0] : null;
            if (assignment is null || assignment.State is not ("open" or "returned") ||
                await db.Set<VisitActionLink>().AnyAsync(link => link.AssignmentId == assignment.Id, ctx.RequestAborted))
                return Results.ValidationProblem(new Dictionary<string, string[]> {
                    ["sellerId"] = [$"Solo puedes cambiar el vendedor o cliente de acciones abiertas sin visitas vinculadas. Revisa «{action.Title}»."]
                });
            assignment.Entries.Add(new AssignmentEntry {
                ActorId = actor.Id, Progress = assignment.Progress, State = assignment.State,
                PreviousState = assignment.State,
                Comment = $"Vendedor: #{assignment.SellerId} → #{edit.SellerId ?? assignment.SellerId}. " +
                    $"Cliente: {action.ClientId?.ToString() ?? action.Client ?? "Sin cliente"} → " +
                    (changeClient ? edit.ClientId?.ToString() ?? "Sin cliente" : action.ClientId?.ToString() ?? action.Client ?? "Sin cliente") + "."
            });
            if (edit.SellerId is long sellerId) assignment.SellerId = sellerId;
            if (changeClient)
            {
                action.ClientId = edit.ClientId;
                action.Client = null;
            }
            assignment.Revision++;
            reassigned.Add(action);
        }
        plan.Version++;
        db.AuditLogs.Add(new AuditLog {
            ActorId = actor.Id.ToString(), ActorName = actor.DisplayName, Action = "plan.initiative_updated",
            EntityType = "CommercialPlan", EntityId = plan.Id.ToString(),
            Details = $"Se actualizó la iniciativa «{initiative.Name}»."
        });
        return await Persist(plan, db, reassigned.ToArray(), includeDemo: IsDemoRequest(ctx));
    }

    static async Task<IResult> UpdateDetails(long id, PlanDetails input, AppDbContext db, HttpContext ctx)
    {
        var plan = await db.Plans.Include(p => p.Initiatives).ThenInclude(i => i.Actions)
            .SingleOrDefaultAsync(p => p.Id == id, ctx.RequestAborted);
        if (plan is null) return Results.NotFound();
        if (!plan.Published || plan.Version != input.Version) return Results.Conflict();
        if (new[] { input.Name, input.Zone, input.Objective, input.Indicator }.Any(string.IsNullOrWhiteSpace)
            || input.Start == default || input.End < input.Start || !ValidDeliverables(input.Deliverables,input.Start,input.End)
            || !DeliverableActionsBelongToPlan(input.Deliverables,plan))
            return Results.BadRequest();

        var publishedActions = plan.Initiatives.SelectMany(i => i.Actions).Select(a => a.Due);
        var expansion = plan.ExpansionDraft == null ? [] : JsonSerializer.Deserialize<Initiative[]>(plan.ExpansionDraft) ?? [];
        var dueDates = publishedActions.Concat(expansion.SelectMany(i => i.Actions).Select(a => a.Due));
        if (dueDates.Any(due => due < input.Start || due > input.End))
            return Results.ValidationProblem(new Dictionary<string, string[]> {
                ["end"] = ["La vigencia debe incluir los vencimientos de las acciones publicadas y del borrador de ampliación."]
            });

        plan.Name = input.Name.Trim();
        plan.Zone = input.Zone.Trim();
        plan.Objective = input.Objective.Trim();
        plan.Indicator = input.Indicator.Trim();
        plan.Start = input.Start;
        plan.End = input.End;
        if(input.Deliverables is not null) plan.DeliverablesJson=JsonSerializer.Serialize(input.Deliverables);
        plan.Version++;
        var actor = ctx.Actor();
        db.AuditLogs.Add(new AuditLog {
            ActorId = actor.Id.ToString(), ActorName = actor.DisplayName, Action = "plan.details_updated",
            EntityType = "CommercialPlan", EntityId = plan.Id.ToString(),
            Details = $"Se actualizaron los datos generales de «{plan.Name}»."
        });
        return await Persist(plan, db, [], includeDemo: IsDemoRequest(ctx));
    }

    static async Task<IResult> Save(Draft input,AppDbContext db,HttpContext ctx,long? id)
    {
        var p=id==null ? new CommercialPlan {CreatedById=ctx.Actor().Id} :
            await Plans(db).SingleOrDefaultAsync(x=>x.Id==id);
        if(p==null) return Results.NotFound();
        if(p.Published || p.Version!=input.Version) return Results.Conflict();
        if(new[]{input.Name,input.Zone,input.Objective,input.Indicator}.Any(string.IsNullOrWhiteSpace)
            || input.Start==default || input.End<input.Start || input.Initiatives is not {Length:>0}
            || !ValidDeliverables(input.Deliverables,input.Start,input.End))
            return Results.BadRequest();
        if(!await ValidZoneLeaders(db,input.Initiatives,ctx.RequestAborted))return Results.BadRequest();
        p.Name=input.Name.Trim();
        p.Zone=input.Zone.Trim();
        p.Objective=input.Objective.Trim();
        p.Indicator=input.Indicator.Trim();
        p.Start=input.Start;
        p.End=input.End;
        if(input.Deliverables is not null) p.DeliverablesJson=JsonSerializer.Serialize(input.Deliverables);
        var initiatives = BuildInitiatives(p, input.Initiatives);
        if (initiatives is null) return Results.BadRequest();
        p.Initiatives.Clear();
        p.Initiatives.AddRange(initiatives);
        if(id==null) db.Plans.Add(p);
        else p.Version++;
        return await Persist(p,db,includeDemo:IsDemoRequest(ctx));
    }

    static bool ValidDeliverables(PlanDeliverable[]? items, DateOnly start, DateOnly end) =>
        items is null || items.Length <= 100 && items.All(item => item is not null &&
            !string.IsNullOrWhiteSpace(item.Name) && item.Name.Length <= 300 &&
            item.Due >= start && item.Due <= end && (item.Days is null or > 0) &&
            (item.Comment?.Length ?? 0) <= 3000);

    static bool DeliverableActionsBelongToPlan(PlanDeliverable[]? items, CommercialPlan plan)
    {
        if(items is null)return true;
        var actionIds=plan.Initiatives.SelectMany(initiative=>initiative.Actions).Select(action=>action.Id).ToHashSet();
        return items.All(item=>(item.ActionIds??[]).Distinct().Count()==(item.ActionIds??[]).Length
            && (item.ActionIds??[]).All(actionIds.Contains));
    }

    static List<PlanInitiative>? BuildInitiatives(CommercialPlan p, Initiative[] input)
    {
        var initiatives = new List<PlanInitiative>();
        foreach(var item in input)
        {
            if(string.IsNullOrWhiteSpace(item?.Name) || item.Actions is not {Length:>0}) return null;
            var initiative=new PlanInitiative {Name=item.Name.Trim()};
            initiatives.Add(initiative);
            foreach(var a in item.Actions)
            {
                if(string.IsNullOrWhiteSpace(a?.Title) || string.IsNullOrWhiteSpace(a.Deliverable)
                    || a.Priority is not ("Alta" or "Media" or "Baja") || (a.Comment?.Length ?? 0)>3000 || a.Due<p.Start || a.Due>p.End
                    || a.SellerIds==null || a.SellerIds.Length>1 || a.HorizonDays is not (30 or 60 or 90)) return null;
                initiative.Actions.Add(new PlanAction {
                    Title=a.Title.Trim(),Deliverable=a.Deliverable.Trim(),Comment=a.Comment?.Trim()??"",Priority=a.Priority,Due=a.Due,HorizonDays=a.HorizonDays,
                    ZoneLeaderId=a.ZoneLeaderId,
                    Client=a.Client,ClientId=a.ClientId,Plant=a.Plant,Brand=a.Brand,RequiresVisit=a.RequiresVisit,SourceKey=a.SourceKey,
                    Assignments=a.SellerIds.Distinct().Select(s=>new PlanAssignment{SellerId=s}).ToList()
                });
            }
        }
        return initiatives;
    }

    static async Task<IResult> Expand(long id, Expansion input, AppDbContext db, CurrentActor actor, HttpContext ctx, bool publish)
    {
        var plan = await Plans(db).SingleOrDefaultAsync(p => p.Id == id);
        if (plan is null) return Results.NotFound();
        if (!plan.Published || plan.Version != input.Version) return Results.Conflict();
        if (input.Initiatives is not { Length: > 0 }) return Results.BadRequest();
        if(!await ValidZoneLeaders(db,input.Initiatives,ctx.RequestAborted))return Results.BadRequest();
        var additions = BuildInitiatives(plan, input.Initiatives);
        if (additions is null) return Results.BadRequest();
        var targets = plan.Initiatives.ToDictionary(item => item.Id);
        if (input.Initiatives.Any(item => item.Id.HasValue && !targets.ContainsKey(item.Id.Value)))
            return Results.BadRequest();
        plan.Version++;
        if (!publish)
        {
            plan.ExpansionDraft = JsonSerializer.Serialize(input.Initiatives);
            return await Persist(plan, db, [], false, IsDemoRequest(ctx));
        }
        var actions = additions.SelectMany(item => item.Actions).ToArray();
        if (actions.Any(action => action.Assignments.Count != 1)) return Results.BadRequest();
        for (var index = 0; index < additions.Count; index++)
        {
            if (input.Initiatives[index].Id is long target)
                targets[target].Actions.AddRange(additions[index].Actions);
            else plan.Initiatives.Add(additions[index]);
        }
        plan.ExpansionDraft = null;
        var publishedAt = DateTimeOffset.UtcNow;
        foreach (var action in actions) action.PublishedAt = publishedAt;
        db.AuditLogs.Add(new AuditLog {
            ActorId = actor.Id.ToString(), ActorName = actor.DisplayName, Action = "plan.expansion_published",
            EntityType = "CommercialPlan", EntityId = plan.Id.ToString(),
            Details = string.Join(", ", actions.Select(action => action.Title))
        });
        return await Persist(plan, db, actions, includeDemo: IsDemoRequest(ctx));
    }

    static async Task<IResult> Publish(long id,AppDbContext db,HttpContext ctx)
    {
        var p=await Plans(db).SingleOrDefaultAsync(x=>x.Id==id);
        if(p==null) return Results.NotFound();
        if(p.Published) return Results.Ok(new {p.Id});
        if(p.Initiatives.SelectMany(i=>i.Actions).Any(a=>a.Assignments.Count!=1)) return Results.BadRequest();
        p.Published=true;
        var publishedAt = DateTimeOffset.UtcNow;
        foreach (var action in p.Initiatives.SelectMany(i => i.Actions)) action.PublishedAt = publishedAt;
        p.Version++;
        return await Persist(p,db,includeDemo:IsDemoRequest(ctx));
    }

    static async Task<IResult> Persist(CommercialPlan p,AppDbContext db, PlanAction[]? additions = null, bool? publishing = null, bool includeDemo = false)
    {
        var actions=additions ?? p.Initiatives.SelectMany(i=>i.Actions).ToArray();
        var linked=actions.Where(a=>a.ClientId!=null || (a.Assignments.Count>0&&!string.IsNullOrWhiteSpace(a.Client))).ToArray();
        if(linked.Length>0){
            var sellers=linked.SelectMany(a=>a.Assignments).Select(s=>s.SellerId).Distinct().ToArray();
            var portfolio=await Portfolios(db).Where(x=>sellers.Contains(x.SellerId))
                .Select(x=>new {x.ClientId,x.SellerId,x.Client!.BusinessName,x.Client.TradeName}).ToListAsync();
            var bySeller=portfolio.ToLookup(x=>x.SellerId);
            foreach(var action in linked){
                var matches=bySeller[action.Assignments.SingleOrDefault()?.SellerId??0].Where(c=>
                    action.ClientId.HasValue?c.ClientId==action.ClientId:
                    string.Equals(c.BusinessName.Trim(),action.Client?.Trim(),StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(c.TradeName?.Trim(),action.Client?.Trim(),StringComparison.OrdinalIgnoreCase)).Take(2).ToArray();
                if(matches.Length!=1)
                    return Results.ValidationProblem(new Dictionary<string,string[]>{
                        ["clientId"]=[$"Selecciona un cliente de la cartera del vendedor para «{action.Title}»."]});
                action.ClientId=matches[0].ClientId;
                action.Client=matches[0].BusinessName;
            }
        }
        if((publishing ?? p.Published) && actions.Any(a=>a.RequiresVisit && a.ClientId==null))
            return Results.ValidationProblem(new Dictionary<string,string[]>{
                ["clientId"]=["Cada acción que requiere visita debe tener un cliente de la cartera del vendedor."]});
        var ids=p.Initiatives.SelectMany(i=>i.Actions).SelectMany(a=>a.Assignments)
            .Select(s=>s.SellerId).Distinct().ToArray();
        if(ids.Length>0 && await Sellers(db,includeDemo).CountAsync(u=>ids.Contains(u.Id))!=ids.Length)
            return Results.BadRequest();
        try { await db.SaveChangesAsync(); }
        catch(DbUpdateConcurrencyException) { return Results.Conflict(); }
        return Results.Ok(new {p.Id});
    }
}
