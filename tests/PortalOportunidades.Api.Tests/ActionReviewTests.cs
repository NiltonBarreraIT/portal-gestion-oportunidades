using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class ActionReviewTests
{
    [Fact]
    public async Task Only_manager_can_return_approve_or_cancel_and_decisions_are_traced()
    {
        await using var factory=new ApiFactory();
        HttpClient As(string role){
            var c=factory.CreateClient();
            c.DefaultRequestHeaders.Add("X-Demo-Role",role);
            return c;
        }
        var manager=As("CommercialManager");
        var board=As("Board");
        var seller=As("Seller");
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var first=new PlanAssignment{SellerId=1};
        var other=new PlanAssignment{SellerId=1};
        db.Plans.Add(new CommercialPlan{Name="Sur",Published=true,Initiatives=[new(){Name="Base",
            Actions=[new(){Title="A",Assignments=[first]},new(){Title="B",Assignments=[other]}]}]});
        await db.SaveChangesAsync();
        var path="/api/tareas/planes/"+first.Id;
        var decision=path+"/revision";
        var submit=new {progress=100,comment="Informe"};
        (await seller.PostAsJsonAsync(path,submit)).EnsureSuccessStatusCode();
        async Task<string?> State()=>(await seller.GetFromJsonAsync<JsonElement>(path)).GetProperty("state").GetString();
        Assert.Equal("review",await State());
        foreach(var client in new[]{board,seller})
            Assert.Equal(HttpStatusCode.Forbidden,(await client.PostAsJsonAsync(decision,new {decision="approve",revision=1})).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await manager.PostAsJsonAsync(decision,new {decision="return",revision=1})).StatusCode);
        (await manager.PostAsJsonAsync(decision,new {decision="return",revision=1,comment="Corregir"})).EnsureSuccessStatusCode();
        Assert.Equal("returned",await State());
        Assert.Equal(2,(await seller.GetFromJsonAsync<JsonElement>("/api/tareas")).GetProperty("total").GetInt32());
        (await seller.PostAsJsonAsync(path,submit)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict,(await manager.PostAsJsonAsync(decision,new {decision="approve",revision=1})).StatusCode);
        (await manager.PostAsJsonAsync(decision,new {decision="approve",revision=3})).EnsureSuccessStatusCode();
        Assert.Equal("approved",await State());
        var entries=(await board.GetFromJsonAsync<JsonElement>(path)).GetProperty("entries");
        Assert.Equal(4,entries.GetArrayLength());
        Assert.Equal("review",entries[0].GetProperty("previousState").GetString());
        Assert.Equal("Gerente Prueba",entries[0].GetProperty("actor").GetString());
        var second="/api/tareas/planes/"+other.Id;
        (await manager.PostAsJsonAsync(second+"/revision",new {decision="cancel",revision=0,comment="Fuera de alcance"})).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict,(await seller.PostAsJsonAsync(second,submit)).StatusCode);
        Assert.Equal(0,(await seller.GetFromJsonAsync<JsonElement>("/api/tareas")).GetProperty("total").GetInt32());
        Assert.Equal(HttpStatusCode.Forbidden,(await seller.GetAsync("/api/planes/seguimiento")).StatusCode);
        Assert.Contains("cancelled",await board.GetStringAsync("/api/planes/seguimiento"));
    }
}
