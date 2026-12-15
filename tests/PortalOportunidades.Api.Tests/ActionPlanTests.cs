using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
namespace PortalOportunidades.Api.Tests;

public class ActionPlanTests
{
    [Fact]
    public async Task Draft_requires_seller_to_publish_and_is_private()
    {
        await using var factory = new ApiFactory();
        HttpClient As(string role) {
            var c = factory.CreateClient();
            c.DefaultRequestHeaders.Add("X-Demo-Role",role);
            return c;
        }
        var board = As("Board");
        var seller = As("Seller");
        var manager = As("CommercialManager");
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new AppUser { Id=15, DisplayName="Otro", Email="otro@example.test",
            EntraObjectId=Guid.NewGuid().ToString(), Role=UserRole.Seller, IsActive=true });
        await db.SaveChangesAsync();
        object Plan(params long[] sellerIds) => new {
            name="Sur", zone="Sur", objective="Mapeo", indicator="Plantas",
            start="2027-01-01", end="2027-03-31",
            initiatives=new[]{ new { name="Base", actions=new[]{ new {
                title="Laja", deliverable="Informe", due="2027-01-31", priority="Alta", sellerIds
            }}}}
        };
        const string url="/api/planes";
        Assert.Equal(HttpStatusCode.Forbidden,(await seller.PostAsJsonAsync(url,Plan())).StatusCode);
        var draft=await board.PostAsJsonAsync(url,Plan());
        draft.EnsureSuccessStatusCode();
        var path=url+"/"+(await draft.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
        Assert.Equal("[]",await seller.GetStringAsync(url));
        Assert.Equal(HttpStatusCode.BadRequest,(await board.PostAsync(path+"/publicar",null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await manager.PutAsJsonAsync(path,Plan(2))).StatusCode);
        (await manager.PutAsJsonAsync(path,Plan(1,1,15))).EnsureSuccessStatusCode();
        for(int i=0;i<2;i++) (await board.PostAsync(path+"/publicar",null)).EnsureSuccessStatusCode();
        var rows=await seller.GetFromJsonAsync<JsonElement>(url);
        Assert.Equal(1,rows.GetArrayLength());
        Assert.Equal(2,db.Set<PlanAssignment>().Count());
        var other=await manager.PostAsJsonAsync(url,Plan(15));
        var otherId=(await other.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
        (await manager.PostAsync($"{url}/{otherId}/publicar",null)).EnsureSuccessStatusCode();
        Assert.Equal(1,(await seller.GetFromJsonAsync<JsonElement>(url)).GetArrayLength());
        Assert.Equal(2,(await manager.GetFromJsonAsync<JsonElement>(url)).GetArrayLength());
        Assert.Equal(1,rows[0].GetProperty("initiatives")[0].GetProperty("actions")[0].GetProperty("sellerIds").GetArrayLength());
        Assert.Equal(HttpStatusCode.Conflict,(await board.PutAsJsonAsync(path,Plan())).StatusCode);
    }
}
