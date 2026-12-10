using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class AuditRecorderTests
{
    [Fact]
    public async Task Record_adds_only_audit_log_with_visit_and_structured_metadata()
    {
        await using var db = NewDb();
        var recorder = new AuditRecorder(db);
        var actor = new CurrentActor(1, "entra-1", "Vendedor", PortalOportunidades.Api.Domain.UserRole.Seller);

        recorder.Record(actor, "visit_task.status_changed", "VisitTask", "8", 4, new { taskId = 8, from = "Pending", to = "InProgress" });
        await db.SaveChangesAsync();

        var audit = await db.AuditLogs.SingleAsync();
        Assert.Equal(4, audit.VisitId);
        Assert.Contains("\"taskId\":8", audit.MetadataJson);
        Assert.Empty(db.Notifications);
        Assert.Empty(db.EmailOutbox);
    }

    private static AppDbContext NewDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"audit-{Guid.NewGuid()}")
            .Options;
        return new AppDbContext(options);
    }
}
