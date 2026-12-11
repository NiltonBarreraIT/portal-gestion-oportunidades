using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitDeadlineProcessorTests
{
    [Fact]
    public void Deadline_worker_is_registered_in_the_application()
    {
        using var factory = new ApiFactory();
        var workers = factory.Services.GetServices<IHostedService>();

        Assert.Contains(workers, worker => worker.GetType().Name == "VisitDeadlineWorker");
    }

    [Fact]
    public async Task Expired_operational_visit_moves_to_report_pending()
    {
        await using var db = NewDb();
        var now = new DateTimeOffset(2026, 12, 11, 19, 0, 0, TimeSpan.Zero);
        db.Users.Add(Seller());
        db.Visits.Add(VisitEndingAt(now.AddMinutes(-1)));
        await db.SaveChangesAsync();

        var processorType = typeof(AppDbContext).Assembly.GetType("PortalOportunidades.Api.Services.VisitDeadlineProcessor");
        Assert.NotNull(processorType);
        var processor = Activator.CreateInstance(processorType!, db);
        var run = processorType!.GetMethod("RunAsync");
        Assert.NotNull(run);

        await (Task)run!.Invoke(processor, [now, new DateOnly(2026, 12, 11), CancellationToken.None])!;

        Assert.Equal(VisitStatus.ReportPending, (await db.Visits.SingleAsync()).Status);
    }

    [Fact]
    public async Task Newly_expired_visit_notifies_seller_in_the_same_processing_cycle()
    {
        await using var db = NewDb();
        var now = new DateTimeOffset(2026, 12, 11, 19, 0, 0, TimeSpan.Zero);
        db.Users.Add(Seller());
        db.Visits.Add(VisitEndingAt(now.AddMinutes(-1)));
        await db.SaveChangesAsync();
        var processor = new PortalOportunidades.Api.Services.VisitDeadlineProcessor(db);

        await processor.RunAsync(now, new DateOnly(2026, 12, 11), CancellationToken.None);

        var notification = Assert.Single(db.Notifications);
        Assert.Equal("/visitas/1", notification.Link);
        Assert.Single(db.EmailOutbox);
    }

    [Fact]
    public async Task Report_pending_visit_gets_only_one_notification_and_email_per_day()
    {
        await using var db = NewDb();
        var now = new DateTimeOffset(2026, 12, 11, 19, 0, 0, TimeSpan.Zero);
        db.Users.Add(Seller());
        var visit = VisitEndingAt(now.AddHours(-1));
        visit.Status = VisitStatus.ReportPending;
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        var processor = new PortalOportunidades.Api.Services.VisitDeadlineProcessor(db);

        await processor.RunAsync(now, new DateOnly(2026, 12, 11), CancellationToken.None);
        await processor.RunAsync(now.AddMinutes(5), new DateOnly(2026, 12, 11), CancellationToken.None);

        Assert.Single(db.Notifications);
        var email = Assert.Single(db.EmailOutbox);
        Assert.Equal(1, email.RecipientUserId);
        Assert.Equal("seller@example.com", email.RecipientEmail);
    }

    private static AppDbContext NewDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase($"deadline-{Guid.NewGuid()}").Options);

    private static AppUser Seller() => new()
    {
        Id = 1,
        EntraObjectId = "seller-1",
        Email = "seller@example.com",
        DisplayName = "Vendedor",
        Role = UserRole.Seller
    };

    private static Visit VisitEndingAt(DateTimeOffset endsAt) => new()
    {
        ClientId = 1,
        SellerId = 1,
        StartsAt = endsAt.AddHours(-1),
        EndsAt = endsAt,
        Location = "Faena",
        Objective = "Levantar requerimientos",
        PlannedActivities = "Reunión",
        Status = VisitStatus.Approved
    };
}
