using System.Net;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class QuoteStatusReconciliationTests
{
    [Fact]
    public async Task Recovers_missed_webhook_through_status_query()
    {
        await using var db=new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"reconcile-{Guid.NewGuid()}").Options);
        db.Clients.Add(new Client { Id=1,TaxId="1",BusinessName="Cliente" });
        db.Users.Add(new AppUser { Id=1,EntraObjectId="seller",Email="seller@test",DisplayName="Vendedor",Role=UserRole.Seller });
        var visit=new Visit { Id=1,ClientId=1,SellerId=1,CreatedById=1,StartsAt=DateTimeOffset.UtcNow,EndsAt=DateTimeOffset.UtcNow.AddHours(1),Location="Cliente",Objective="Revisar",PlannedActivities="Validar",Status=VisitStatus.Closed };
        db.Visits.Add(visit);
        db.Opportunities.Add(new Opportunity { Id=1,VisitId=1,ClientId=1,SellerId=1,CreatedById=1,Title="Proyecto",Description="Descripción",Needs="Necesidad",NextAction="Transferida",FollowUpAt=DateTimeOffset.UtcNow,QuoteRequestId=44,QuoteNumber="ITS-SOL-004016",QuoteStatus="received",QuoteCorrelationId="correlation-44" });
        await db.SaveChangesAsync();
        var handler=new StubHandler("{\"contractVersion\":\"1.0\",\"internalId\":44,\"number\":\"ITS-SOL-004016\",\"status\":\"issued\",\"sourceStatus\":\"entregada/enviada\",\"version\":4,\"changedAt\":\"2026-12-13T20:00:00Z\",\"reason\":null,\"url\":\"https://cotizaciones.test/quote/44\"}");
        using var http=new HttpClient(handler);
        var catalog=new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate());
        var synchronizer=new QuoteStatusSynchronizer(db,Options.Create(new QuoteStatusWebhookOptions { AllowedBaseUrl="https://cotizaciones.test" }));
        var processor=new QuoteStatusReconciliationProcessor(db,catalog,synchronizer,NullLogger<QuoteStatusReconciliationProcessor>.Instance);

        var count=await processor.RunAsync(CancellationToken.None);

        Assert.Equal(1,count);
        Assert.Equal("issued",(await db.Opportunities.SingleAsync()).QuoteStatus);
        Assert.Equal("reconciliation",(await db.QuoteStatusSyncEvents.SingleAsync()).Source);
        Assert.Equal(2,await db.Notifications.CountAsync());
    }

    private sealed class StubHandler(string json):HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancellationToken)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(json,Encoding.UTF8,"application/json")});
    }
}
