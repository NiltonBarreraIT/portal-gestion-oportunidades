using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class ActionOpportunityTests
{
    [Fact]
    public async Task Only_confirmed_actions_of_origin_visit_are_attributed_and_access_is_scoped()
    {
        await using var factory=new ApiFactory();
        HttpClient As(string role){
            var c=factory.CreateClient();
            c.DefaultRequestHeaders.Add("X-Demo-Role",role);
            return c;
        }
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var seller=As("Seller");
        var board=As("Board");
        var manager=As("CommercialManager");
        PlanAction Action(string title)=>new(){Title=title,Assignments=[new(){SellerId=1}]};
        var a=Action("Mapeo");var b=Action("Contactos");var c=Action("Otra visita");
        db.Plans.Add(new CommercialPlan{Name="Sur",Published=true,Initiatives=[new(){Actions=[a,b,c]}]});
        await db.SaveChangesAsync();
        var first=a.Assignments[0].Id;
        var second=b.Assignments[0].Id;
        var visit=new Visit{ClientId=1,SellerId=1,Status=VisitStatus.Closed,Location="Laja",Objective="Revisión",
            PlannedActivities="Mapear",PlanLinks=[new(){AssignmentId=first},new(){AssignmentId=second}]};
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        var followUpAt=DateTimeOffset.UtcNow.AddDays(2);
        async Task<HttpResponseMessage> Create(string key,params long[] assignmentIds){
            seller.DefaultRequestHeaders.Remove("Idempotency-Key");
            seller.DefaultRequestHeaders.Add("Idempotency-Key",key);
            return await seller.PostAsJsonAsync("/api/oportunidades/desde-visita/"+visit.Id,new{
                title="Modernización",description="Solución técnica",priority=1,nextAction="Llamar al cliente",followUpAt,
                estimatedAmount=2000,assignmentIds});
        }
        Assert.Equal(HttpStatusCode.BadRequest,(await Create("bad",c.Assignments[0].Id)).StatusCode);
        var created=await Create("ok",first,second);
        created.EnsureSuccessStatusCode();
        (await Create("ok",first,second)).EnsureSuccessStatusCode();
        var id=(await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
        var url="/api/oportunidades/"+id;
        var detail=await seller.GetFromJsonAsync<JsonElement>(url);
        var version=detail.GetProperty("version").GetInt64();
        Assert.Equal(2,detail.GetProperty("planActions").EnumerateArray().Count(x=>x.GetProperty("linked").GetBoolean()));
        var op=await db.Opportunities.FindAsync(id);
        op!.QuoteRequestId=31;op.QuoteStatus="issued";op.QuoteNumber="C31";
        await db.SaveChangesAsync();
        var rows=await board.GetFromJsonAsync<JsonElement>("/api/planes/seguimiento");
        var related=rows.EnumerateArray().SelectMany(r=>r.GetProperty("opportunities").EnumerateArray()).ToArray();
        Assert.Equal(2,related.Length);
        Assert.Single(related.Select(o=>o.GetProperty("id").GetInt64()).Distinct());
        Assert.Equal("issued",related[0].GetProperty("quoteStatus").GetString());
        var input=new{version,assignmentIds=new[]{first}};
        Assert.Equal(HttpStatusCode.Forbidden,(await board.PutAsJsonAsync(url+"/acciones",input)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await seller.PutAsJsonAsync(url+"/acciones",new{version,assignmentIds=new[]{c.Assignments[0].Id}})).StatusCode);
        (await manager.PutAsJsonAsync(url+"/acciones",input)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict,(await seller.PutAsJsonAsync(url+"/acciones",input)).StatusCode);
        var updated=await board.GetFromJsonAsync<JsonElement>(url);
        Assert.Single(updated.GetProperty("planActions").EnumerateArray(),x=>x.GetProperty("linked").GetBoolean());
    }
}
