using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitAttendeeTests
{
    [Fact]
    public async Task Assigned_seller_can_add_and_remove_active_attendee_until_visit_is_closed()
    {
        await using var factory=new ApiFactory();
        long visitId,directoryUserId;
        using(var scope=factory.Services.CreateScope())
        {
            var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var directoryUser=new DirectoryUser { ExternalId=50,DisplayName="Ana Técnica",Email="ana@its.cl",IsActive=true };
            var visit=new Visit { ClientId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-1),EndsAt=DateTimeOffset.UtcNow.AddHours(1),Location="Faena",Objective="Revisión",PlannedActivities="Inspección",Status=VisitStatus.Approved };
            db.AddRange(directoryUser,visit); await db.SaveChangesAsync(); visitId=visit.Id; directoryUserId=directoryUser.Id;
        }
        var seller=As(factory,"Seller");

        var added=await seller.PostAsJsonAsync($"/api/visitas/{visitId}/asistentes",new { directoryUserId });
        Assert.Equal(HttpStatusCode.Created,added.StatusCode);
        using var detail=JsonDocument.Parse(await seller.GetStringAsync($"/api/visitas/{visitId}"));
        Assert.Equal("Ana Técnica",Assert.Single(detail.RootElement.GetProperty("attendees").EnumerateArray()).GetProperty("displayName").GetString());
        Assert.True(detail.RootElement.GetProperty("capabilities").GetProperty("canManageAttendees").GetBoolean());

        Assert.Equal(HttpStatusCode.NoContent,(await seller.DeleteAsync($"/api/visitas/{visitId}/asistentes/{directoryUserId}")).StatusCode);
        using var empty=JsonDocument.Parse(await seller.GetStringAsync($"/api/visitas/{visitId}")); Assert.Empty(empty.RootElement.GetProperty("attendees").EnumerateArray());
    }

    [Fact]
    public async Task Other_roles_cannot_change_attendees_and_closed_visit_is_locked()
    {
        await using var factory=new ApiFactory(); long visitId,directoryUserId;
        using(var scope=factory.Services.CreateScope())
        {
            var db=scope.ServiceProvider.GetRequiredService<AppDbContext>(); var user=new DirectoryUser { ExternalId=51,DisplayName="Apoyo",Email="apoyo@its.cl",IsActive=true };
            var visit=new Visit { ClientId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-2),EndsAt=DateTimeOffset.UtcNow.AddHours(-1),Location="Faena",Objective="Revisión",PlannedActivities="Inspección",Status=VisitStatus.Closed };
            db.AddRange(user,visit);await db.SaveChangesAsync();visitId=visit.Id;directoryUserId=user.Id;
        }
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"CommercialManager").PostAsJsonAsync($"/api/visitas/{visitId}/asistentes",new{directoryUserId})).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,(await As(factory,"Seller").PostAsJsonAsync($"/api/visitas/{visitId}/asistentes",new{directoryUserId})).StatusCode);
    }

    private static HttpClient As(ApiFactory factory,string role){var client=factory.CreateClient();client.DefaultRequestHeaders.Add("X-Demo-Role",role);return client;}
}
