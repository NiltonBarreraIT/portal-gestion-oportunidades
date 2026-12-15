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
        async Task<JsonElement> ReadReviewedVisit()
        {
            var detail = await manager.GetFromJsonAsync<JsonElement>(reviewedPath);
            var link = Assert.Single(detail.GetProperty("planActions").EnumerateArray());
            Assert.Equal(id, link.GetProperty("assignmentId").GetInt64());
            Assert.Equal("Sur", link.GetProperty("planName").GetString());
            return detail;
        }
        (await seller.PostAsync(reviewedPath + "/enviar", null)).EnsureSuccessStatusCode();
        await ReadReviewedVisit();
        (await manager.PostAsJsonAsync(reviewedPath + "/solicitar-correccion", new { reason = "Completa el objetivo" })).EnsureSuccessStatusCode();
        await ReadReviewedVisit();
        (await seller.PutAsJsonAsync(reviewedPath, Draft(id))).EnsureSuccessStatusCode();
        (await seller.PostAsync(reviewedPath + "/enviar", null)).EnsureSuccessStatusCode();
        (await manager.PostAsJsonAsync(reviewedPath + "/aprobar", new { additionalTasks = new[] { new { title = "Incluir comparativo" } } })).EnsureSuccessStatusCode();
        var approved = await ReadReviewedVisit();
        var additional = Assert.Single(approved.GetProperty("tasks").EnumerateArray());
        Assert.Equal("Manager", additional.GetProperty("origin").GetString());
        Assert.Equal("Incluir comparativo", additional.GetProperty("title").GetString());
        var decisions = approved.GetProperty("history").EnumerateArray()
            .Select(entry => entry.GetProperty("action").GetString())
            .Where(name => name is "visit.submitted" or "visit.changes_requested" or "visit.approved");
        Assert.Equal(new[] { "visit.submitted", "visit.changes_requested", "visit.submitted", "visit.approved" }, decisions);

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
        Assert.Equal(3,await db.Set<AssignmentEntry>().CountAsync());
    }
}
