using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Errors;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public static class OpportunityActions
{
    public record Change(long Version,long[] AssignmentIds);

    private static IQueryable<VisitActionLink> Options(AppDbContext db,long visitId,long sellerId) =>
        db.Set<VisitActionLink>().Where(l=>l.VisitId==visitId && l.Assignment.SellerId==sellerId
            && l.Assignment.Action.Initiative.Plan.Published && l.Assignment.State!="cancelled");

    public static async Task<List<OpportunityActionDto>> Detail(AppDbContext db,Opportunity item,CancellationToken ct) =>
        await Options(db,item.VisitId,item.SellerId).OrderBy(l=>l.AssignmentId)
            .Select(l=>new OpportunityActionDto(l.AssignmentId,l.Assignment.Action.Initiative.Plan.Name,
                l.Assignment.Action.Initiative.Name,l.Assignment.Action.Title,
                db.Set<OpportunityActionLink>().Any(o=>o.OpportunityId==item.Id && o.AssignmentId==l.AssignmentId)))
            .ToListAsync(ct);

    public static async Task<bool> Valid(AppDbContext db,long visitId,long sellerId,long[] ids,CancellationToken ct) =>
        ids.Length==0 || await Options(db,visitId,sellerId).CountAsync(l=>ids.Contains(l.AssignmentId),ct)==ids.Length;

    public static IResult Invalid()=>Results.ValidationProblem(new Dictionary<string,string[]>{
        ["assignmentIds"]=["Selecciona solo acciones vigentes de la visita de origen."]
    });

    public static void Add(AppDbContext db,Opportunity item,IEnumerable<long> ids,long actorId)
    {
        foreach(var id in ids)
            db.Add(new OpportunityActionLink{Opportunity=item,VisitId=item.VisitId,AssignmentId=id,LinkedById=actorId});
    }

    public static async Task<IResult> Update(long id,Change input,HttpContext http,AppDbContext db,CancellationToken ct)
    {
        var actor=http.Actor();
        var item=await db.Opportunities.SingleOrDefaultAsync(o=>o.Id==id &&
            (actor.Role!=UserRole.Seller || o.SellerId==actor.Id),ct);
        if(item==null) return Results.NotFound();
        if(item.Version!=input.Version) return ApiProblem.Create(409,"opportunity_changed","La oportunidad cambió. Vuelve a abrirla para revisar los vínculos.");
        if(input.AssignmentIds==null || !await Valid(db,item.VisitId,item.SellerId,input.AssignmentIds,ct))
            return Invalid();
        var existing=await db.Set<OpportunityActionLink>().Where(l=>l.OpportunityId==id).ToListAsync(ct);
        var added=input.AssignmentIds.Except(existing.Select(l=>l.AssignmentId)).ToArray();
        var removed=existing.Where(l=>!input.AssignmentIds.Contains(l.AssignmentId)).ToArray();
        if(added.Length+removed.Length>0)
        {
            db.RemoveRange(removed);
            Add(db,item,added,actor.Id);
            item.Version++;
            item.UpdatedAt=DateTimeOffset.UtcNow;
            db.AuditLogs.Add(new AuditLog{ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,
                Action="opportunity.actions_changed",EntityType="Opportunity",EntityId=id.ToString(),VisitId=item.VisitId,
                Details=$"Asignaciones agregadas [{string.Join(",",added)}]. Retiradas [{string.Join(",",removed.Select(l=>l.AssignmentId))}].",
                CreatedAt=item.UpdatedAt});
            await db.SaveChangesAsync(ct);
        }
        return Results.Ok(new {item.Version,item.UpdatedAt,planActions=await Detail(db,item,ct)});
    }
}
