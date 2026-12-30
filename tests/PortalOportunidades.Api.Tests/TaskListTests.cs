using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using TaskState = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Tests;

public class TaskListTests
{
    [Fact]
    public async Task Seller_sees_contact_and_quote_and_can_schedule_follow_up_once()
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", "Seller");
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var company = new Client { BusinessName = "El Abra", TaxId = "UX3" };
        var visit = new Visit { SellerId = 1, Client = company, Objective = "Visita",
            Status = VisitStatus.Approved, Location = "Local", PlannedActivities = "",
            Contact = new Contact { Client = company, FullName = "Cristian" } };
        var task = new VisitTask { Title = "Revisar oferta", AssigneeId = 1, DueAt = DateTimeOffset.UtcNow.AddDays(-1) };
        visit.Tasks.Add(task);
        db.Visits.Add(visit);
        db.Opportunities.Add(new Opportunity { Visit = visit, Client = company, SellerId = 1, CreatedById = 1,
            Title = "Oferta", Description = "Equipos", Needs = "", NextAction = "Llamar", QuoteNumber = "2345" });
        await db.SaveChangesAsync();
        var list = await client.GetFromJsonAsync<JsonElement>("/api/tareas");
        var row = list.GetProperty("rows")[0];
        Assert.Equal("Cristian", row.GetProperty("contactName").GetString());
        Assert.Equal("2345", row.GetProperty("quotes")[0].GetProperty("number").GetString());
        var url = $"/api/visitas/{visit.Id}/tareas/{task.Id}/seguimiento";
        var dueAt = DateTimeOffset.UtcNow.AddDays(2);
        var input = new { result = "Confirmó requisitos", nextAction = "Enviar oferta", dueAt, version = task.Version };
        (await client.PostAsJsonAsync(url, input)).EnsureSuccessStatusCode();
        Assert.Equal(System.Net.HttpStatusCode.Conflict, (await client.PostAsJsonAsync(url, input)).StatusCode);
        db.ChangeTracker.Clear();
        Assert.Equal(dueAt, db.VisitTasks.Single(t => t.Id == task.Id).DueAt);
        Assert.Contains("Enviar oferta", db.VisitTaskComments.Single(t => t.VisitTaskId == task.Id).Text);
        var admin = factory.CreateClient();
        admin.DefaultRequestHeaders.Add("X-Demo-Role", "Administrator");
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, (await admin.PostAsJsonAsync(url, input)).StatusCode);
    }

    [Theory]
    [InlineData("Seller", 2)]
    [InlineData("CommercialManager", 4)]
    [InlineData("Board", 4)]
    [InlineData("Administrator", 4)]
    public async Task Pending_tasks_match_the_role_and_link_to_the_visit(string role, int expected)
    {
        await using var factory = new ApiFactory();
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Demo-Role", role);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var company = new Client { BusinessName = "Empresa", TaxId = "UX2" };
        foreach (var seller in new long[] { 1, 2 })
        foreach (var state in new[] { VisitStatus.Approved, VisitStatus.Cancelled, VisitStatus.Draft })
        {
            var visit = new Visit { SellerId = seller, Client = company, Objective = "Visita",
                Status = state, Location = "Local", PlannedActivities = "" };
            visit.Tasks.Add(new VisitTask { Title = $"Pendiente {seller}", AssigneeId = seller, DueAt = DateTimeOffset.UtcNow.AddDays(-1) });
            visit.Tasks.Add(new VisitTask { Title = "En curso", AssigneeId = seller, Status = TaskState.InProgress });
            visit.Tasks.Add(new VisitTask { Title = "Terminada", AssigneeId = seller, Status = TaskState.Completed });
            db.Visits.Add(visit);
        }
        await db.SaveChangesAsync();
        var result = await client.GetFromJsonAsync<JsonElement>("/api/tareas?page=99");
        Assert.Equal(expected, result.GetProperty("total").GetInt32());
        Assert.Equal(0, result.GetProperty("page").GetInt32());
        Assert.DoesNotContain("Terminada", result.ToString());
        if (role == "Seller") Assert.DoesNotContain("Pendiente 2", result.ToString());
        foreach (var filter in new[] { "overdue", "progress" })
        {
            var filtered = await client.GetFromJsonAsync<JsonElement>("/api/tareas?filter=" + filter);
            Assert.Equal(expected / 2, filtered.GetProperty("total").GetInt32());
        }
        if (role is "Seller" or "CommercialManager")
        {
            var home = await client.GetFromJsonAsync<JsonElement>("/api/inicio");
            var tasks = home.GetProperty("groups").EnumerateArray().Single(g => g.GetProperty("key").GetString() == "tasks");
            var row = tasks.GetProperty("rows")[0];
            Assert.Equal(result.GetProperty("rows")[0].GetProperty("id").GetInt64(), row.GetProperty("taskId").GetInt64());
            Assert.Equal(result.GetProperty("rows")[0].GetProperty("visitId").GetInt64(), row.GetProperty("id").GetInt64());
        }
    }
}
