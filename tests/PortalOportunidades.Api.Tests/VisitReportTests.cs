using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitReportTests
{
    [Fact]
    public async Task Assigned_seller_saves_report_and_adds_field_task()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory);
        var seller=factory.CreateClient(); seller.DefaultRequestHeaders.Add("X-Demo-Role","Seller");

        var report=await seller.PutAsJsonAsync($"/api/visitas/{visitId}/informe",new { summary="Visita realizada",activitiesPerformed="Levantamiento",needs="Nueva solución",agreements="Enviar propuesta",nextSteps="Cotizar",observations="Sin novedades" });
        seller.DefaultRequestHeaders.Add("Idempotency-Key","field-task-1");
        var task=await seller.PostAsJsonAsync($"/api/visitas/{visitId}/tareas-terreno",new { description="Preparar propuesta",dueAt=(DateTimeOffset?)null });
        var detail=await seller.GetAsync($"/api/visitas/{visitId}");

        Assert.Equal(HttpStatusCode.OK,report.StatusCode);
        Assert.Equal(HttpStatusCode.OK,task.StatusCode);
        var json=await detail.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal("Visita realizada",json.GetProperty("report").GetProperty("summary").GetString());
        Assert.Contains(json.GetProperty("tasks").EnumerateArray(),x=>x.GetProperty("origin").GetString()=="Field");
        Assert.Equal((int)VisitStatus.ReportPending,json.GetProperty("status").GetInt32());
    }

    [Fact]
    public async Task Manager_can_read_but_cannot_edit_report()
    {
        await using var factory=new ApiFactory();
        var visitId=await Seed(factory);
        var manager=factory.CreateClient(); manager.DefaultRequestHeaders.Add("X-Demo-Role","CommercialManager");
        var response=await manager.PutAsJsonAsync($"/api/visitas/{visitId}/informe",new { summary="No autorizado" });
        Assert.Equal(HttpStatusCode.Forbidden,response.StatusCode);
    }

    private static async Task<long> Seed(ApiFactory factory)
    {
        using var scope=factory.Services.CreateScope();var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit { ClientId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-2),EndsAt=DateTimeOffset.UtcNow.AddHours(-1),Location="Cliente",Objective="Revisión",PlannedActivities="Levantamiento",Status=VisitStatus.Approved };
        db.Visits.Add(visit);await db.SaveChangesAsync();return visit.Id;
    }
}
