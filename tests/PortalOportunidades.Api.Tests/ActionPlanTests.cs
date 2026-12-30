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
    public async Task Objectives_list_the_full_active_directory_and_save_text_by_user()
    {
        await using var factory = new ApiFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.DirectoryUsers.AddRange(
            new DirectoryUser { ExternalId = 401, AppUserId = 1, DisplayName = "Ana Objetivos", Email = "ana@example.test", Role = "Vendedor" },
            new DirectoryUser { ExternalId = 402, DisplayName = "Soporte Objetivos", Email = "soporte@example.test", Role = "Soporte" });
        await db.SaveChangesAsync();
        using var manager = factory.CreateClient();
        manager.DefaultRequestHeaders.Add("X-Demo-Role", "CommercialManager");
        using var seller = factory.CreateClient();
        seller.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        const string path = "/api/planes/objetivos/2027";
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.GetAsync(path)).StatusCode);
        var rows = await manager.GetFromJsonAsync<JsonElement>(path);
        var ana = Assert.Single(rows.EnumerateArray(), row => row.GetProperty("displayName").GetString() == "Ana Objetivos");
        Assert.Contains(rows.EnumerateArray(), row => row.GetProperty("displayName").GetString() == "Soporte Objetivos");
        var input = new { strategies = "Desarrollar cuentas foco\nCompletar entrenamientos", metrics = "10 visitas", version = 0 };
        var userPath = $"{path}/{ana.GetProperty("id").GetInt64()}";
        (await manager.PutAsJsonAsync(userPath, input)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PutAsJsonAsync(userPath, input)).StatusCode);
        var migrated = db.Set<UserPlanObjectives>().Single(entry => entry.DirectoryUserId == ana.GetProperty("id").GetInt64());
        migrated.ExpectationsJson = "";
        await db.SaveChangesAsync();
        var legacy = await seller.GetFromJsonAsync<JsonElement>("/api/planes/mis-objetivos/2027");
        Assert.Equal(input.strategies, legacy.GetProperty("strategies").GetString());
        Assert.Equal(input.metrics, legacy.GetProperty("metrics").GetString());
        Assert.Empty(legacy.GetProperty("expectations").EnumerateArray());

        rows = await manager.GetFromJsonAsync<JsonElement>(path);
        var saved = Assert.Single(rows.EnumerateArray(), row => row.GetProperty("displayName").GetString() == "Ana Objetivos");
        Assert.Equal(input.strategies, saved.GetProperty("strategies").GetString());
        Assert.Equal(input.metrics, saved.GetProperty("metrics").GetString());
        var expectations = new[] { new { objective = "Ejecutar calendario de visitas",
            indicator = "Visitas realizadas versus calendario", target = "10 visitas", due = "2027-03-31" } };
        (await manager.PutAsJsonAsync(userPath, new { input.strategies, input.metrics, version = 1, expectations })).EnsureSuccessStatusCode();
        var personal = await seller.GetFromJsonAsync<JsonElement>("/api/planes/mis-objetivos/2027");
        var objective = Assert.Single(personal.GetProperty("expectations").EnumerateArray());
        Assert.Equal("2027-03-31", objective.GetProperty("due").GetString());
        Assert.Equal("Visitas realizadas versus calendario", objective.GetProperty("indicator").GetString());

    }

    [Fact]
    public async Task Client_must_belong_to_the_only_selected_seller()
    {
        await using var factory=new ApiFactory();
        using var scope=factory.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new AppUser{Id=15,Email="otro@test.cl",EntraObjectId="otro",DisplayName="Otro",Role=UserRole.Seller});
        db.Clients.Add(new Client{Id=7,ExternalId=70,BusinessName="Laja",TaxId="111"});
        db.ClientPortfolios.Add(new ClientPortfolio{ClientId=7,SellerId=1});
        await db.SaveChangesAsync();
        var admin=factory.CreateClient();
        admin.DefaultRequestHeaders.Add("X-Demo-Role","Administrator");
        var rows=await admin.GetFromJsonAsync<JsonElement>("/api/planes/carteras");
        Assert.Equal(7,rows[0].GetProperty("id").GetInt64());
        object Draft(params long[] sellerIds)=>new{name="Sur",zone="Sur",objective="Base",indicator="Plantas",start="2027-01-01",end="2027-04-01",
            initiatives=new[]{new{name="Base",actions=new[]{new{title="Mapeo",priority="Alta",due="2027-02-01",
                deliverable="Informe",sellerIds,requiresVisit=true,clientId=7,client="Incorrecto"}}}}};
        Assert.Equal(HttpStatusCode.BadRequest,(await admin.PostAsJsonAsync("/api/planes",Draft(15))).StatusCode);
        db.ClientPortfolios.Add(new ClientPortfolio{ClientId=7,SellerId=15});
        await db.SaveChangesAsync();
        Assert.Equal(HttpStatusCode.BadRequest,(await admin.PostAsJsonAsync("/api/planes",Draft(1,15))).StatusCode);
        (await admin.PostAsJsonAsync("/api/planes",Draft(15))).EnsureSuccessStatusCode();
        Assert.Equal("Laja",db.Set<PlanAction>().Single().Client);
        var planId=db.Plans.Single().Id;
        (await admin.PostAsync($"/api/planes/{planId}/publicar",null)).EnsureSuccessStatusCode();
        db.Clients.Single(c=>c.Id==7).BusinessName="Laja Sur";
        db.Clients.Add(new Client{Id=8,ExternalId=80,BusinessName="Laja",TaxId="222"});
        db.ClientPortfolios.Add(new ClientPortfolio{ClientId=8,SellerId=15});
        await db.SaveChangesAsync();
        Task<JsonElement> Options(int seller,int client)=>admin.GetFromJsonAsync<JsonElement>(
            $"/api/visitas/acciones?clientId={client}&sellerId={seller}");
        Assert.True((await Options(15,7))[0].GetProperty("clientMatch").GetBoolean());
        Assert.Equal(0,(await Options(1,7)).GetArrayLength());
        Assert.Equal(0,(await Options(15,8)).GetArrayLength());
    }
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
        Assert.Equal(HttpStatusCode.BadRequest,(await manager.PutAsJsonAsync(path,Plan(1,15))).StatusCode);
        (await manager.PutAsJsonAsync(path,Plan(1))).EnsureSuccessStatusCode();
        for(int i=0;i<2;i++) (await board.PostAsync(path+"/publicar",null)).EnsureSuccessStatusCode();
        var rows=await seller.GetFromJsonAsync<JsonElement>(url);
        Assert.Equal(1,rows.GetArrayLength());
        Assert.Single(db.Set<PlanAssignment>());
        var other=await manager.PostAsJsonAsync(url,Plan(15));
        var otherId=(await other.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();
        (await manager.PostAsync($"{url}/{otherId}/publicar",null)).EnsureSuccessStatusCode();
        Assert.Equal(1,(await seller.GetFromJsonAsync<JsonElement>(url)).GetArrayLength());
        Assert.Equal(2,(await manager.GetFromJsonAsync<JsonElement>(url)).GetArrayLength());
        Assert.Equal(1,rows[0].GetProperty("initiatives")[0].GetProperty("actions")[0].GetProperty("sellerIds").GetArrayLength());
        Assert.Equal(HttpStatusCode.Conflict,(await board.PutAsJsonAsync(path,Plan())).StatusCode);

        var originalPlan = rows[0];
        var originalInitiative = originalPlan.GetProperty("initiatives")[0];
        var originalAssignment = originalInitiative.GetProperty("actions")[0].GetProperty("assignments")[0].GetProperty("id").GetInt64();
        var originalVisit = new Visit {
            ClientId = 1, SellerId = 1, StartsAt = DateTimeOffset.UtcNow.AddDays(1),
            EndsAt = DateTimeOffset.UtcNow.AddDays(1).AddHours(1), Location = "Remoto",
            Objective = "Revisar equipos", PlannedActivities = "",
            PlanLinks = [new VisitActionLink { AssignmentId = originalAssignment }]
        };
        db.Visits.Add(originalVisit);
        await db.SaveChangesAsync();
        object Expansion(int version) => new {
            version, initiatives = new[] { new {
                id = originalInitiative.GetProperty("id").GetInt64(), name = "Base",
                actions = new[] { new { title = "Verificar equipos", deliverable = "Registro", due = "2027-02-01", priority = "Media", sellerIds = new[] { 1 } } }
            }}
        };
        var version = originalPlan.GetProperty("version").GetInt32();
        (await manager.PutAsJsonAsync(path + "/ampliacion", Expansion(version))).EnsureSuccessStatusCode();
        var sellerBefore = (await seller.GetFromJsonAsync<JsonElement>(url))[0];
        Assert.Equal(JsonValueKind.Null, sellerBefore.GetProperty("expansion").ValueKind);
        Assert.Single(sellerBefore.GetProperty("initiatives")[0].GetProperty("actions").EnumerateArray());
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync(path + "/ampliacion/publicar", Expansion(version))).StatusCode);
        (await manager.PostAsJsonAsync(path + "/ampliacion/publicar", Expansion(version + 1))).EnsureSuccessStatusCode();
        var actions = (await seller.GetFromJsonAsync<JsonElement>(url))[0].GetProperty("initiatives")[0].GetProperty("actions");
        Assert.Equal(2, actions.GetArrayLength());
        Assert.Equal(originalAssignment, actions[0].GetProperty("assignments")[0].GetProperty("id").GetInt64());
        var visitDetail = await seller.GetFromJsonAsync<JsonElement>($"/api/visitas/{originalVisit.Id}");
        Assert.Equal(originalAssignment, visitDetail.GetProperty("planActions")[0].GetProperty("assignmentId").GetInt64());
        var options = await seller.GetFromJsonAsync<JsonElement>("/api/visitas/acciones?clientId=1");
        Assert.Contains(options.EnumerateArray(), action => action.GetProperty("title").GetString() == "Verificar equipos");
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync(path + "/ampliacion/publicar", Expansion(version + 1))).StatusCode);
        object Details(string end) => new {
            version = version + 2, name = "Plan de Negocios Zona Sur", zone = "Zona Sur",
            objective = "Validar equipos", indicator = "Plantas", start = "2027-01-01", end
        };
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.PutAsJsonAsync(path + "/datos", Details("2027-03-31"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await manager.PutAsJsonAsync(path + "/datos", Details("2027-01-20"))).StatusCode);
        (await manager.PutAsJsonAsync(path + "/datos", Details("2027-03-31"))).EnsureSuccessStatusCode();
        var edited = (await seller.GetFromJsonAsync<JsonElement>(url))[0];
        Assert.Equal("Plan de Negocios Zona Sur", edited.GetProperty("name").GetString());
        Assert.Equal(originalAssignment, edited.GetProperty("initiatives")[0].GetProperty("actions")[0]
            .GetProperty("assignments")[0].GetProperty("id").GetInt64());
        var editedInitiative = edited.GetProperty("initiatives")[0];
        var initiativePath = path + "/iniciativas/" + editedInitiative.GetProperty("id").GetInt64();
        var initiativeEdit = new {
            version = edited.GetProperty("version").GetInt32(), name = "Ideas comerciales 2027",
            actions = editedInitiative.GetProperty("actions").EnumerateArray().Select(action => new {
                id = action.GetProperty("id").GetInt64(), title = "Inventario de equipos",
                deliverable = "Informe actualizado", priority = "Alta", due = "2027-02-15"
            })
        };
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.PutAsJsonAsync(initiativePath, initiativeEdit)).StatusCode);
        (await manager.PutAsJsonAsync(initiativePath, initiativeEdit)).EnsureSuccessStatusCode();
        var updatedVisit = await seller.GetFromJsonAsync<JsonElement>($"/api/visitas/{originalVisit.Id}");
        var linked = updatedVisit.GetProperty("planActions")[0];
        Assert.Equal(originalAssignment, linked.GetProperty("assignmentId").GetInt64());
        Assert.Equal("Inventario de equipos", linked.GetProperty("title").GetString());
        var initiativeActions = initiativeEdit.actions.ToArray();
        object Reassign(long actionId, long? clientId = null) => new {
            version = initiativeEdit.version + 1, initiativeEdit.name,
            actions = initiativeActions.Select(action => new {
                action.id, action.title, action.deliverable, action.priority, action.due,
                sellerId = action.id == actionId ? (long?)15 : null,
                updateClient = action.id == actionId && clientId.HasValue,
                clientId = action.id == actionId ? clientId : null
            })
        };
        Assert.Equal(HttpStatusCode.BadRequest,
            (await manager.PutAsJsonAsync(initiativePath, Reassign(initiativeActions[0].id))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await manager.PutAsJsonAsync(initiativePath, Reassign(initiativeActions[1].id, 1))).StatusCode);
        db.ClientPortfolios.Add(new ClientPortfolio { ClientId = 1, SellerId = 15 });
        await db.SaveChangesAsync();
        (await manager.PutAsJsonAsync(initiativePath, Reassign(initiativeActions[1].id, 1))).EnsureSuccessStatusCode();
        var managed = (await manager.GetFromJsonAsync<JsonElement>(url)).EnumerateArray()
            .Single(p => p.GetProperty("id").GetInt64() == originalPlan.GetProperty("id").GetInt64());
        Assert.Equal(1, managed.GetProperty("initiatives")[0].GetProperty("actions")[1].GetProperty("clientId").GetInt64());
        var remaining = (await seller.GetFromJsonAsync<JsonElement>(url))[0]
            .GetProperty("initiatives")[0].GetProperty("actions");
        Assert.Single(remaining.EnumerateArray());
        Assert.Equal(originalAssignment, remaining[0].GetProperty("assignments")[0].GetProperty("id").GetInt64());
    }
}
