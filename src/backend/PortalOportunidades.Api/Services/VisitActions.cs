using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public static class VisitActions
{
    public static async Task<List<PlanVisitItem>> Options(AppDbContext db,long sellerId,long clientId)
    {
        var client=await db.Clients.AsNoTracking().SingleOrDefaultAsync(c=>c.Id==clientId && c.IsActive);
        if(client==null) return [];
        var rows=await db.Set<PlanAssignment>().AsNoTracking()
            .Where(s=>s.SellerId==sellerId && s.Progress<100 && s.Action.Initiative.Plan.Published)
            .OrderBy(s=>s.Action.Due).ThenBy(s=>s.Id)
            .Select(s=>new {s.Id,s.Progress,s.Action.Title,s.Action.Client,s.Action.Deliverable,
                planId=s.Action.Initiative.Plan.Id,planName=s.Action.Initiative.Plan.Name}).ToListAsync();
        return rows.Where(s=>string.IsNullOrWhiteSpace(s.Client) ||
            string.Equals(s.Client.Trim(),client.BusinessName.Trim(),StringComparison.OrdinalIgnoreCase) ||
            string.Equals(s.Client.Trim(),client.TradeName?.Trim(),StringComparison.OrdinalIgnoreCase))
            .OrderBy(s=>string.IsNullOrWhiteSpace(s.Client))
            .Select(s=>new PlanVisitItem(s.Id,s.planId,s.planName,s.Title,s.Deliverable,s.Progress,
                ClientMatch:!string.IsNullOrWhiteSpace(s.Client))).ToList();
    }

    public static async Task<bool> SetLinks(AppDbContext db,Visit visit,long sellerId,long clientId,long[]? ids,CurrentActor actor)
    {
        var current=visit.PlanLinks.Select(l=>l.AssignmentId).ToArray();
        ids??=current;
        if(actor.Role==UserRole.Administrator && !ids.Order().SequenceEqual(current.Order())) return false;
        if(ids.Length>0)
        {
            var selected=(await Options(db,sellerId,clientId)).Where(o=>ids.Contains(o.AssignmentId)).ToList();
            if(selected.Count!=ids.Length || selected.Select(o=>o.PlanId).Distinct().Count()!=1) return false;
        }
        visit.PlanLinks.RemoveAll(l=>!ids.Contains(l.AssignmentId));
        foreach(var id in ids.Except(current)) visit.PlanLinks.Add(new VisitActionLink{AssignmentId=id});
        return true;
    }

    public static async Task Resolve(AppDbContext db,Visit visit,IReadOnlyList<VisitActionResult>? results,CancellationToken ct)
    {
        results??=[];
        var links=await db.Set<VisitActionLink>().Include(l=>l.Assignment)
            .Where(l=>l.VisitId==visit.Id).ToListAsync(ct);
        // Una acción puede haberse cumplido en otra visita antes de cerrar esta.
        var pending=links.Where(l=>l.Assignment.Progress<100).ToList();
        void Invalid()=>throw new ClosureRejectedException(ClosureError.Invalid,new Dictionary<string,string[]>{
            ["actionResults"]=["Revisa el avance, comentario y evidencia de cada acción pendiente del plan."]
        });
        if(results.Any(r=>r==null) || !results.Select(r=>r.AssignmentId).Order()
            .SequenceEqual(pending.Select(l=>l.AssignmentId).Order())) Invalid();
        foreach(var link in pending)
        {
            var entry=results.Single(r=>r.AssignmentId==link.AssignmentId);
            var assignment=link.Assignment;
            if(assignment.SellerId!=visit.SellerId || entry.Progress is <0 or >100 ||
                (entry.Progress!=0 && entry.Progress<assignment.Progress) ||
                string.IsNullOrWhiteSpace(entry.Comment) || entry.Comment.Length>3000) Invalid();
            if(entry.AttachmentId.HasValue && !await db.VisitAttachments.AnyAsync(a=>
                a.Id==entry.AttachmentId && a.VisitId==visit.Id,ct)) Invalid();
            link.Progress=entry.Progress;
            link.Comment=entry.Comment.Trim();
            link.AttachmentId=entry.AttachmentId;
            assignment.Progress=Math.Max(assignment.Progress,entry.Progress);
            assignment.Revision++;
            assignment.Entries.Add(new AssignmentEntry{VisitId=visit.Id,Progress=assignment.Progress,
                Comment=entry.Progress==0?"Pendiente · "+link.Comment:link.Comment});
        }
    }
}
