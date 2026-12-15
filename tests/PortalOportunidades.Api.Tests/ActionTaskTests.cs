using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class ActionTaskTests
{
    [Fact]
    public async Task Published_work_is_personal_paginated_and_requires_a_result()
    {
        await using var factory=new ApiFactory();
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var seller=factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");
        var manager=factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role","CommercialManager");
        var due=DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-3));
        var office=new PlanAssignment{SellerId=1};
        var field=new PlanAssignment{SellerId=1};
        db.Plans.Add(new CommercialPlan{Name="Zona Sur",Published=true,Initiatives=[
            new PlanInitiative{Name="Base",Actions=[
                new PlanAction{Title="Contratos",Due=due,Assignments=[office]},
                new PlanAction{Title="Terreno",Due=due,RequiresVisit=true,Assignments=[field]},
                new PlanAction{Title="Ajena",Due=due,Assignments=[new(){SellerId=2}]}
            ]}]});
        db.Plans.Add(new CommercialPlan{Name="Borrador",Initiatives=[new(){Actions=[new(){Due=due,Assignments=[new(){SellerId=1}]}]}]});
        db.Visits.Add(new Visit{SellerId=1,Status=VisitStatus.Approved,Location="Local",Objective="Visita",
            PlannedActivities="",Client=new Client{BusinessName="Empresa",TaxId="123"},
            Tasks=Enumerable.Range(1,11).Select(i=>new VisitTask{Title="Visita "+i,AssigneeId=1}).ToList()});
        await db.SaveChangesAsync();
        async Task<int> Total(string filter)=>(await seller.GetFromJsonAsync<JsonElement>("/api/tareas?filter="+filter)).GetProperty("total").GetInt32();
        Assert.Equal(13,await Total("all"));
        Assert.Equal(2,await Total("overdue"));
        Assert.Equal(0,await Total("followup"));
        Assert.Equal(1,(await seller.GetFromJsonAsync<JsonElement>("/api/tareas?page=1")).GetProperty("rows").GetArrayLength());
        Assert.Contains("Contratos",await seller.GetStringAsync("/api/inicio"));
        Assert.DoesNotContain("Ajena",await seller.GetStringAsync("/api/inicio"));
        var path="/api/tareas/planes/"+office.Id;
        var update=new {progress=40,comment="En revisión"};
        Assert.Equal(HttpStatusCode.Forbidden,(await manager.PostAsJsonAsync(path,update)).StatusCode);
        (await seller.PostAsJsonAsync(path,update)).EnsureSuccessStatusCode();
        Assert.Equal(1,await Total("progress"));
        Assert.Contains("40",await manager.GetStringAsync(path));
        Assert.Equal(HttpStatusCode.BadRequest,(await seller.PostAsJsonAsync(path,new {progress=100,comment=" "})).StatusCode);
        var done=new {progress=100,comment="Validado"};
        Assert.Equal(HttpStatusCode.BadRequest,(await seller.PostAsJsonAsync("/api/tareas/planes/"+field.Id,done)).StatusCode);
        (await seller.PostAsJsonAsync(path,done)).EnsureSuccessStatusCode();
        Assert.Equal(12,await Total("all"));
        Assert.DoesNotContain("Contratos",await seller.GetStringAsync("/api/inicio"));
        Assert.Contains("Validado",await manager.GetStringAsync(path));
        var plans=await seller.GetFromJsonAsync<JsonElement>("/api/planes");
        var assignments=plans[0].GetProperty("initiatives")[0].GetProperty("actions")
            .EnumerateArray().SelectMany(a=>a.GetProperty("assignments").EnumerateArray()).ToList();
        Assert.Equal(2,assignments.Count);
        Assert.Contains(assignments,a=>a.GetProperty("id").GetInt64()==office.Id &&
            a.GetProperty("progress").GetInt32()==100);
    }
}
