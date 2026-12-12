using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class OpportunityFollowUpProcessorTests
{
    [Fact]
    public async Task Due_follow_up_notifies_once_until_the_date_changes()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"opportunity-follow-up-{Guid.NewGuid()}").Options);
        var now = new DateTimeOffset(2026, 12, 12, 15, 0, 0, TimeSpan.Zero);
        db.Users.Add(new AppUser { Id=1,EntraObjectId="seller-1",Email="seller@example.test",DisplayName="Vendedor",Role=UserRole.Seller,IsActive=true });
        db.Clients.Add(new Client { Id=1,TaxId="1",BusinessName="Cliente",IsActive=true });
        db.Visits.Add(new Visit { Id=1,ClientId=1,SellerId=1,CreatedById=1,StartsAt=now.AddDays(-2),EndsAt=now.AddDays(-2).AddHours(1),Location="Terreno",Objective="Objetivo",PlannedActivities="Actividad",Status=VisitStatus.Closed });
        db.Opportunities.Add(new Opportunity { Id=1,VisitId=1,ClientId=1,SellerId=1,CreatedById=1,Title="Renovación",Description="Necesidad",Needs="",NextAction="Llamar al cliente",FollowUpAt=now.AddMinutes(-1) });
        await db.SaveChangesAsync();
        var processor = new OpportunityFollowUpProcessor(db);

        await processor.RunAsync(now, CancellationToken.None);
        await processor.RunAsync(now.AddMinutes(5), CancellationToken.None);

        var notification=Assert.Single(db.Notifications);
        Assert.Equal("/oportunidades/1",notification.Link);
        Assert.Equal("opportunity_follow_up_overdue",notification.Type);
    }

    [Fact]
    public void Follow_up_worker_is_registered()
    {
        using var factory=new ApiFactory();
        Assert.Contains(factory.Services.GetServices<IHostedService>(),worker=>worker is OpportunityFollowUpWorker);
    }
}
