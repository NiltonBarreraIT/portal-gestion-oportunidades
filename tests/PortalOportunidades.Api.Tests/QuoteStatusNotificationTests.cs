using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class QuoteStatusNotificationTests
{
    [Theory]
    [InlineData("requires_information", "Falta plano", "Cotización requiere información")]
    [InlineData("issued", null, "Cotización emitida")]
    [InlineData("rejected", "Fuera de alcance", "Cotización rechazada")]
    [InlineData("cancelled", "Cliente suspendió", "Cotización cancelada")]
    public async Task Notifies_seller_and_management_once_for_relevant_status(
        string status, string? reason, string expectedTitle)
    {
        using var factory = new ApiFactory();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var visit = new Visit { ClientId=1,SellerId=1,CreatedById=1,StartsAt=DateTimeOffset.UtcNow,EndsAt=DateTimeOffset.UtcNow.AddHours(1),Location="Cliente",Objective="Revisar",PlannedActivities="Validar",Status=VisitStatus.Closed };
            db.Visits.Add(visit); await db.SaveChangesAsync();
            db.Opportunities.Add(new Opportunity { VisitId=visit.Id,ClientId=1,SellerId=1,CreatedById=1,Title="Proyecto",Description="Descripción",Needs="Necesidad",NextAction="Transferida",FollowUpAt=DateTimeOffset.UtcNow,QuoteRequestId=123,QuoteNumber="ITS-SOL-001234",QuoteStatus="received",QuoteCorrelationId="correlation-44" });
            await db.SaveChangesAsync();
        }
        var request = new QuoteStatusEvent("1.0","event-notify-1","quote.status.changed",123,"ITS-SOL-001234","correlation-44",status,"source",reason,DateTimeOffset.UtcNow,1,"https://cotizaciones.example.test/quote/123");
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var service = scope.ServiceProvider.GetRequiredService<QuoteStatusSynchronizer>();
            await service.ApplyAsync(request, QuoteStatusSource.Webhook);
            await service.ApplyAsync(request, QuoteStatusSource.Webhook);
        }
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var notifications = await db.Notifications.ToListAsync();
            Assert.Equal(2, notifications.Count);
            Assert.Contains(notifications, x => x.RecipientUserId==1 && x.Title==expectedTitle && x.Link==request.Url);
            Assert.Contains(notifications, x => x.RecipientRole=="CommercialManager" && x.Title==expectedTitle);
            Assert.Equal(2, await db.EmailOutbox.CountAsync());
        }
    }

    [Fact]
    public async Task Does_not_notify_for_intermediate_preparation_state()
    {
        using var factory = new ApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit { ClientId=1,SellerId=1,CreatedById=1,StartsAt=DateTimeOffset.UtcNow,EndsAt=DateTimeOffset.UtcNow.AddHours(1),Location="Cliente",Objective="Revisar",PlannedActivities="Validar",Status=VisitStatus.Closed };
        db.Visits.Add(visit); await db.SaveChangesAsync();
        db.Opportunities.Add(new Opportunity { VisitId=visit.Id,ClientId=1,SellerId=1,CreatedById=1,Title="Proyecto",Description="Descripción",Needs="Necesidad",NextAction="Transferida",FollowUpAt=DateTimeOffset.UtcNow,QuoteRequestId=123,QuoteNumber="ITS-SOL-001234",QuoteStatus="received",QuoteCorrelationId="correlation-44" });
        await db.SaveChangesAsync();
        var service = scope.ServiceProvider.GetRequiredService<QuoteStatusSynchronizer>();
        await service.ApplyAsync(new QuoteStatusEvent("1.0","event-preparing","quote.status.changed",123,"ITS-SOL-001234","correlation-44","in_preparation","source",null,DateTimeOffset.UtcNow,1,"https://cotizaciones.example.test/quote/123"),QuoteStatusSource.Webhook);
        Assert.Empty(db.Notifications);
        Assert.Empty(db.EmailOutbox);
    }
}
