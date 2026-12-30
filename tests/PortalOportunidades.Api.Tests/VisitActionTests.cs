using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class VisitActionTests
{
    [Fact]
    public async Task Assigned_action_continues_across_visits_without_duplicate_tasks_or_results()
    {
        await using var factory=new ApiFactory();
        var seller=factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        PlanAction Action(string client,long owner=1)=>new(){Title="Base instalada",Client=client,RequiresVisit=true,
            Due=new DateOnly(2027,1,1),Assignments=[new(){SellerId=owner}]};
        var action=Action("Cliente Prueba");
        var wrong=Action("Otra empresa");
        var foreign=Action("",2);
        var other=Action("");
        db.Plans.AddRange(new CommercialPlan{Name="Sur",Published=true,Initiatives=[new(){Actions=[action,wrong,foreign]}]},
            new CommercialPlan{Name="Otro",Published=true,Initiatives=[new(){Actions=[other]}]});
        await db.SaveChangesAsync();
        var id=action.Assignments.Single().Id;
        var start=DateTimeOffset.UtcNow.AddDays(1);
        object Draft(params long[] assignmentIds)=>new{clientId=1,contactId=1,startsAt=start,endsAt=start.AddHours(1),
            location="Laja",objective="Revisar",plannedActivities="Revisión",tasks=Array.Empty<object>(),assignmentIds};
        const string url="/api/visitas";
        var options=await seller.GetFromJsonAsync<JsonElement>(url+"/acciones?clientId=1&sellerId=2");
        Assert.Equal(2,options.GetArrayLength());
        Assert.Equal(id,options[0].GetProperty("assignmentId").GetInt64());
        foreach(var invalid in new[]{wrong,foreign,other})
            Assert.Equal(HttpStatusCode.BadRequest,(await seller.PostAsJsonAsync(url,Draft(id,invalid.Assignments.Single().Id))).StatusCode);
        async Task<long> Create()
        {
            var r=await seller.PostAsJsonAsync(url,Draft(id));
            r.EnsureSuccessStatusCode();
            return (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
        }
        var cancelled=await Create();
        (await seller.PutAsJsonAsync($"{url}/{cancelled}",Draft())).EnsureSuccessStatusCode();
        (await seller.PutAsJsonAsync($"{url}/{cancelled}",Draft(id))).EnsureSuccessStatusCode();
        (await db.Visits.FindAsync(cancelled))!.Status=VisitStatus.Cancelled;
        await db.SaveChangesAsync();

        using var manager = factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");
        var reviewedId = await Create();
        var reviewedPath = $"{url}/{reviewedId}";
        async Task<JsonElement> ReadReviewedVisit(bool withAdditionalPlan = false)
        {
            var detail = await manager.GetFromJsonAsync<JsonElement>(reviewedPath);
            var links = detail.GetProperty("planActions").EnumerateArray().ToDictionary(
                link => link.GetProperty("assignmentId").GetInt64(), link => link.GetProperty("planName").GetString());
            Assert.Equal(withAdditionalPlan ? 2 : 1, links.Count);
            Assert.Equal("Sur", links[id]);
            if (withAdditionalPlan) Assert.Equal("Otro", links[other.Assignments.Single().Id]);
            return detail;
        }
        (await seller.PostAsync(reviewedPath + "/enviar", null)).EnsureSuccessStatusCode();
        await ReadReviewedVisit();
        (await manager.PostAsJsonAsync(reviewedPath + "/solicitar-correccion", new { reason = "Completa el objetivo" })).EnsureSuccessStatusCode();
        await ReadReviewedVisit();
        (await seller.PutAsJsonAsync(reviewedPath, Draft(id))).EnsureSuccessStatusCode();
        (await seller.PostAsync(reviewedPath + "/enviar", null)).EnsureSuccessStatusCode();
        var otherId = other.Assignments.Single().Id;
        var additionalTasks = new[] { new { title = "Incluir comparativo" } };
        foreach (var invalid in new[] { wrong, foreign })
        {
            var rejection = await manager.PostAsJsonAsync(reviewedPath + "/aprobar", new {
                additionalTasks, additionalAssignmentIds = new[] { otherId, invalid.Assignments.Single().Id }
            });
            Assert.Equal(HttpStatusCode.BadRequest, rejection.StatusCode);
        }
        var stillPending = await ReadReviewedVisit();
        Assert.Equal((int)VisitStatus.PendingApproval, stillPending.GetProperty("status").GetInt32());
        Assert.Empty(stillPending.GetProperty("tasks").EnumerateArray());

        var approval = new { additionalTasks, additionalAssignmentIds = new[] { id, otherId, otherId } };
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.PostAsJsonAsync(reviewedPath + "/aprobar", approval)).StatusCode);
        (await manager.PostAsJsonAsync(reviewedPath + "/aprobar", approval)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync(reviewedPath + "/aprobar", approval)).StatusCode);
        var approved = await ReadReviewedVisit(withAdditionalPlan: true);
        var additional = Assert.Single(approved.GetProperty("tasks").EnumerateArray());
        Assert.Equal("Manager", additional.GetProperty("origin").GetString());
        Assert.Equal("Incluir comparativo", additional.GetProperty("title").GetString());
        var decisions = approved.GetProperty("history").EnumerateArray()
            .Select(entry => entry.GetProperty("action").GetString())
            .Where(name => name is "visit.submitted" or "visit.changes_requested" or "visit.approved");
        Assert.Equal(new[] { "visit.submitted", "visit.changes_requested", "visit.submitted", "visit.approved" }, decisions);
        var planAudit = Assert.Single(approved.GetProperty("history").EnumerateArray(), entry =>
            entry.GetProperty("action").GetString() == "visit.plan_actions_added");
        using var metadata = JsonDocument.Parse(planAudit.GetProperty("metadataJson").GetString()!);
        Assert.Equal(otherId, Assert.Single(metadata.RootElement.EnumerateArray()).GetProperty("assignmentId").GetInt64());

        (await db.Visits.FindAsync(reviewedId))!.Status = VisitStatus.ReportPending;
        await db.SaveChangesAsync();
        seller.DefaultRequestHeaders.Add("Idempotency-Key", "close-multiple-plans");
        (await seller.PostAsJsonAsync(reviewedPath + "/cerrar", new {
            summary = "Informe", activitiesPerformed = "Mapeo",
            resolutions = new[] { new { taskId = additional.GetProperty("id").GetInt64(), version = additional.GetProperty("version").GetInt64(), status = "Completed", justification = "Trabajo confirmado", evidenceNotApplicable = true } },
            actionResults = new[] { id, otherId }.Select(assignmentId => new { assignmentId, progress = 0, comment = "Pendiente de información" })
        })).EnsureSuccessStatusCode();
        var closedReview = await ReadReviewedVisit(withAdditionalPlan: true);
        Assert.All(closedReview.GetProperty("planActions").EnumerateArray(), link => Assert.Equal(0, link.GetProperty("resultProgress").GetInt32()));
        seller.DefaultRequestHeaders.Remove("Idempotency-Key");

        foreach(var progress in new[]{40,0,100})
        {
            var visitId=await Create();
            var visit=await db.Visits.Include(v=>v.Tasks).SingleAsync(v=>v.Id==visitId);
            Assert.Empty(visit.Tasks);
            visit.Status=VisitStatus.ReportPending;
            await db.SaveChangesAsync();
            var path=$"{url}/{visitId}";
            var detail=await seller.GetFromJsonAsync<JsonElement>(path);
            Assert.Equal(1,detail.GetProperty("planActions").GetArrayLength());
            seller.DefaultRequestHeaders.Remove("Idempotency-Key");
            seller.DefaultRequestHeaders.Add("Idempotency-Key","close-"+visitId);
            object Close(object[] actionResults)=>new{summary="Informe",activitiesPerformed="Mapeo",resolutions=Array.Empty<object>(),actionResults};
            Assert.Equal(HttpStatusCode.BadRequest,(await seller.PostAsJsonAsync(path+"/cerrar",Close([]))).StatusCode);
            var invalidEvidence=Close([new {assignmentId=id,progress,comment="Informe",attachmentId=9999}]);
            Assert.Equal(HttpStatusCode.BadRequest,(await seller.PostAsJsonAsync(path+"/cerrar",invalidEvidence)).StatusCode);
            var request=Close([new {assignmentId=id,progress,comment="Inspección"}]);
            for(int n=0;n<2;n++)(await seller.PostAsJsonAsync(path+"/cerrar",request)).EnsureSuccessStatusCode();
            await db.Entry(action.Assignments.Single()).ReloadAsync();
            Assert.Equal(progress==0?40:progress,action.Assignments.Single().Progress);
            var closed=await seller.GetFromJsonAsync<JsonElement>(path);
            Assert.Equal(progress,closed.GetProperty("planActions")[0].GetProperty("resultProgress").GetInt32());
        }
        Assert.Equal(5,await db.Set<AssignmentEntry>().CountAsync());
    }
}
