using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public class ActionImportTests
{
    const string Root="/api/planes/importar";
    static HttpClient As(ApiFactory factory,string role){
        var c=factory.CreateClient();
        c.DefaultRequestHeaders.Add("X-Demo-Role",role);
        return c;
    }
    static async Task<HttpResponseMessage> Upload(HttpClient client,XLWorkbook book,string? token=null){
        // ClosedXML retiene la última secuencia como origen al volver a guardar el libro.
        var stream=new MemoryStream();
        book.SaveAs(stream);
        using var data=new MultipartFormDataContent();
        data.Add(new ByteArrayContent(stream.ToArray()),"file","plan.xlsx");
        if(token!=null)data.Add(new StringContent(token),"token");
        return await client.PostAsync(Root,data);
    }
    [Fact]
    public async Task Pilot_is_previewed_then_imported_once_as_a_private_draft()
    {
        await using var f=new ApiFactory();
        var board=As(f,"Board");var manager=As(f,"CommercialManager");var seller=As(f,"Seller");
        Assert.Equal(HttpStatusCode.Forbidden,(await seller.GetAsync(Root+"/piloto")).StatusCode);
        using var book=new XLWorkbook(new MemoryStream(await board.GetByteArrayAsync(Root+"/piloto")));
        Assert.Equal(HttpStatusCode.Forbidden,(await Upload(seller,book)).StatusCode);
        var preview=await Upload(manager,book);
        preview.EnsureSuccessStatusCode();
        var data=await preview.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(0,data.GetProperty("errors").GetArrayLength());
        Assert.Equal(10,data.GetProperty("rows").EnumerateArray().Select(r=>r.GetProperty("initiative").GetString()).Distinct().Count());
        Assert.Equal("[]",await board.GetStringAsync("/api/planes"));
        var token=data.GetProperty("token").GetString();
        Assert.NotNull(token);
        (await Upload(manager,book,token)).EnsureSuccessStatusCode();
        (await Upload(manager,book,token)).EnsureSuccessStatusCode();
        var plans=await board.GetFromJsonAsync<JsonElement>("/api/planes");
        Assert.Equal(1,plans.GetArrayLength());
        Assert.False(plans[0].GetProperty("published").GetBoolean());
        Assert.Equal("[]",await seller.GetStringAsync("/api/planes"));
        Assert.Equal(HttpStatusCode.BadRequest,(await manager.PostAsync("/api/planes/"+plans[0].GetProperty("id").GetInt64()+"/publicar",null)).StatusCode);
        book.Worksheet("Acciones").Cell("C2").Value="Cambio";
        Assert.Equal(HttpStatusCode.Conflict,(await Upload(board,book,token)).StatusCode);
    }

    [Theory]
    [InlineData("CommercialManager")]
    [InlineData("Administrator")]
    public async Task Pilot_two_sellers_office_and_two_field_visits_produce_two_approvals(string role)
    {
        await using var f=new ApiFactory();
        var board=As(f,role=="Administrator"?role:"Board");var manager=As(f,role);
        (await manager.GetAsync("/api/planes/vendedores")).EnsureSuccessStatusCode();
        (await manager.GetAsync("/api/planes")).EnsureSuccessStatusCode();
        (await manager.GetAsync("/api/visitas/acciones?clientId=1&sellerId=1")).EnsureSuccessStatusCode();
        var office=As(f,"Seller");var field=As(f,"Seller");
        using var scope=f.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var external=Guid.NewGuid().ToString();
        db.Users.Add(new AppUser{Id=15,DisplayName="Terreno",Email="sur@example.test",Role=UserRole.Seller,
            IsActive=true,EntraObjectId=external});
        await db.SaveChangesAsync();
        field.DefaultRequestHeaders.Add("X-Demo-ObjectId",external);
        using var book=new XLWorkbook(new MemoryStream(await board.GetByteArrayAsync(Root+"/piloto")));
        var actions=book.Worksheet("Acciones");
        actions.AutoFilter.Clear();
        actions.Rows(4,29).Delete();
        actions.Cell("H2").Value="seller@example.test";
        actions.Cell("H3").Value="sur@example.test";
        actions.Cell("I3").Value="Cliente Prueba";
        var preview=await (await Upload(board,book)).Content.ReadFromJsonAsync<JsonElement>();
        var token=preview.GetProperty("token").GetString();
        Assert.NotNull(token);
        var confirmed=await (await Upload(board,book,token)).Content.ReadFromJsonAsync<JsonElement>();
        var planId=confirmed.GetProperty("id").GetInt64();
        (await manager.PostAsync($"/api/planes/{planId}/publicar",null)).EnsureSuccessStatusCode();
        async Task<long> OnlyTask(HttpClient seller){
            var tasks=await seller.GetFromJsonAsync<JsonElement>("/api/tareas?filter=plans");
            Assert.Equal(1,tasks.GetProperty("total").GetInt32());
            return tasks.GetProperty("rows")[0].GetProperty("id").GetInt64();
        }
        var officeId=await OnlyTask(office);
        var fieldId=await OnlyTask(field);
        Assert.NotEqual(officeId,fieldId);
        (await office.PostAsJsonAsync($"/api/tareas/planes/{officeId}",new{progress=100,comment="Lista validada"})).EnsureSuccessStatusCode();
        foreach(var progress in new[]{50,100}){
            var visit=new Visit{SellerId=15,ClientId=1,Status=VisitStatus.ReportPending,Location="Planta Laja",
                Objective="Verificar equipos",PlannedActivities="Inventario",PlanLinks=[new(){AssignmentId=fieldId}]};
            db.Visits.Add(visit);
            await db.SaveChangesAsync();
            field.DefaultRequestHeaders.Remove("Idempotency-Key");
            field.DefaultRequestHeaders.Add("Idempotency-Key","piloto-"+visit.Id);
            (await field.PostAsJsonAsync($"/api/visitas/{visit.Id}/cerrar",new{summary="Visita piloto",activitiesPerformed="Inspección",
                resolutions=Array.Empty<object>(),actionResults=new[]{new{assignmentId=fieldId,progress,comment="Inventario "+progress}}})).EnsureSuccessStatusCode();
        }
        foreach(var id in new[]{officeId,fieldId}){
            var path="/api/tareas/planes/"+id;
            var row=await manager.GetFromJsonAsync<JsonElement>(path);
            Assert.Equal("review",row.GetProperty("state").GetString());
            Assert.True(row.GetProperty("canReview").GetBoolean());
            (await manager.PostAsJsonAsync(path+"/revision",new{decision="approve",revision=row.GetProperty("revision").GetInt32()})).EnsureSuccessStatusCode();
        }
        var summary=await board.GetFromJsonAsync<JsonElement>("/api/planes/seguimiento");
        Assert.Equal(2,summary.GetArrayLength());
        Assert.All(summary.EnumerateArray(),r=>Assert.Equal("approved",r.GetProperty("state").GetString()));
        Assert.Equal(2,summary.EnumerateArray().Sum(r=>r.GetProperty("visits").GetArrayLength()));
    }

    [Fact]
    public async Task Invalid_rows_and_ambiguous_plants_block_confirmation()
    {
        await using var f=new ApiFactory();
        var board=As(f,"Board");
        using var scope=f.Services.CreateScope();
        var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Clients.Add(new Client{BusinessName="Segunda",TaxId="otro"});
        await db.SaveChangesAsync();
        using var book=new XLWorkbook(new MemoryStream(await board.GetByteArrayAsync(Root+"/plantilla")));
        var s=book.Worksheet("Acciones");
        for(int i=2;i<=4;i++){
            s.Cell(i,1).Value="A"+i;s.Cell(i,2).Value="Base";s.Cell(i,3).Value="Revisar "+i;
            s.Cell(i,4).Value="Listado";s.Cell(i,5).Value="2027-01-20";s.Cell(i,6).Value="Alta";
            s.Cell(i,7).Value="No";s.Cell(i,8).Value="seller@example.test";s.Cell(i,10).Value="Central";
        }
        s.Cell("I2").Value="Cliente Prueba";s.Cell("I3").Value="Segunda";
        s.Cell("E2").Value="31/02/2027";s.Cell("H3").Value="desconocido@example.org";
        s.Cell("A4").Value="A2";
        var response=await Upload(board,book);
        response.EnsureSuccessStatusCode();
        var data=await response.Content.ReadFromJsonAsync<JsonElement>();
        var errors=data.GetProperty("errors").ToString().ToLowerInvariant();
        foreach(var field in new[]{"fecha","vendedor","planta","duplicado"})Assert.Contains(field,errors);
        Assert.Equal(JsonValueKind.Null,data.GetProperty("token").ValueKind);
        Assert.Empty(db.Plans);
    }
}
