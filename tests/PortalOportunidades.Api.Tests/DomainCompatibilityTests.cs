using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using DomainTaskStatus = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Tests;

public sealed class DomainCompatibilityTests
{
    [Fact]
    public void Persisted_enum_values_remain_stable()
    {
        Assert.Equal(0, (int)UserRole.Seller);
        Assert.Equal(1, (int)UserRole.CommercialManager);
        Assert.Equal(2, (int)UserRole.Board);
        Assert.Equal(3, (int)UserRole.Administrator);

        Assert.Equal(0, (int)VisitStatus.Draft);
        Assert.Equal(1, (int)VisitStatus.PendingApproval);
        Assert.Equal(2, (int)VisitStatus.ChangesRequested);
        Assert.Equal(3, (int)VisitStatus.Rejected);
        Assert.Equal(4, (int)VisitStatus.Approved);
        Assert.Equal(5, (int)VisitStatus.InPreparation);
        Assert.Equal(6, (int)VisitStatus.ReportPending);
        Assert.Equal(7, (int)VisitStatus.Closed);
        Assert.Equal(8, (int)VisitStatus.Cancelled);
        Assert.Equal(9, (int)VisitStatus.InExecution);

        Assert.Equal(0, (int)TaskOrigin.Seller);
        Assert.Equal(1, (int)TaskOrigin.Manager);
        Assert.Equal(2, (int)TaskOrigin.Board);

        Assert.Equal(0, (int)DomainTaskStatus.Pending);
        Assert.Equal(1, (int)DomainTaskStatus.InProgress);
        Assert.Equal(2, (int)DomainTaskStatus.Completed);
        Assert.Equal(3, (int)DomainTaskStatus.Rescheduled);
        Assert.Equal(4, (int)DomainTaskStatus.Replaced);
        Assert.Equal(5, (int)DomainTaskStatus.ClosedUnfulfilled);
        Assert.Equal(6, (int)DomainTaskStatus.Cancelled);

        Assert.Equal(0, (int)DeliveryStatus.Pending);
        Assert.Equal(1, (int)DeliveryStatus.Sent);
        Assert.Equal(2, (int)DeliveryStatus.Failed);
    }

    [Fact]
    public void Phase_three_model_has_expected_indexes_relationships_and_concurrency()
    {
        using var db = CreateContext();
        var model = db.Model;

        var visit = model.FindEntityType(typeof(Visit))!;
        Assert.NotNull(visit.FindProperty(nameof(Visit.CreatedById)));
        Assert.Contains(visit.GetIndexes(), x => PropertyNames(x).SequenceEqual([nameof(Visit.CreatedById)]));
        Assert.Contains(visit.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(AppUser) &&
            PropertyNames(x).SequenceEqual([nameof(Visit.CreatedById)]) &&
            x.DeleteBehavior == DeleteBehavior.SetNull);

        var task = model.FindEntityType(typeof(VisitTask))!;
        Assert.True(task.FindProperty(nameof(VisitTask.Version))!.IsConcurrencyToken);

        var taskComment = model.FindEntityType(typeof(VisitTaskComment))!;
        Assert.Contains(taskComment.GetIndexes(), x => PropertyNames(x).SequenceEqual([
            nameof(VisitTaskComment.VisitTaskId), nameof(VisitTaskComment.CreatedAt), nameof(VisitTaskComment.Id)]));
        Assert.Contains(taskComment.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(VisitTask) && x.DeleteBehavior == DeleteBehavior.Cascade);
        Assert.Contains(taskComment.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(AppUser) && x.DeleteBehavior == DeleteBehavior.Restrict);

        var visitComment = model.FindEntityType(typeof(VisitComment))!;
        Assert.Contains(visitComment.GetIndexes(), x => PropertyNames(x).SequenceEqual([
            nameof(VisitComment.VisitId), nameof(VisitComment.CreatedAt), nameof(VisitComment.Id)]));
        Assert.Contains(visitComment.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(Visit) && x.DeleteBehavior == DeleteBehavior.Cascade);
        Assert.Contains(visitComment.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(AppUser) && x.DeleteBehavior == DeleteBehavior.Restrict);

        var idempotency = model.FindEntityType(typeof(IdempotencyRecord))!;
        Assert.Contains(idempotency.GetIndexes(), x => x.IsUnique && PropertyNames(x).SequenceEqual([
            nameof(IdempotencyRecord.ActorUserId), nameof(IdempotencyRecord.Operation), nameof(IdempotencyRecord.Key)]));

        var audit = model.FindEntityType(typeof(AuditLog))!;
        Assert.NotNull(audit.FindProperty(nameof(AuditLog.VisitId)));
        Assert.NotNull(audit.FindProperty(nameof(AuditLog.MetadataJson)));
        Assert.Contains(audit.GetIndexes(), x => PropertyNames(x).SequenceEqual([
            nameof(AuditLog.VisitId), nameof(AuditLog.CreatedAt), nameof(AuditLog.Id)]));
    }

    [Fact]
    public void Phase_five_task_resolution_has_expected_fields_indexes_and_relationships()
    {
        using var db = CreateContext();
        var task = db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(VisitTask))!;

        var note = task.FindProperty("ResolutionNote");
        Assert.NotNull(note);
        Assert.Equal("text", note!.FindAnnotation(RelationalAnnotationNames.ColumnType)?.Value);
        Assert.NotNull(task.FindProperty("ResolvedAt"));
        Assert.NotNull(task.FindProperty("ResolvedById"));
        Assert.NotNull(task.FindProperty("FollowUpTaskId"));
        Assert.Contains(task.GetIndexes(), x => PropertyNames(x).SequenceEqual(["ResolvedById"]));
        Assert.Contains(task.GetIndexes(), x => PropertyNames(x).SequenceEqual(["FollowUpTaskId"]));
        Assert.Contains(task.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(AppUser) &&
            PropertyNames(x).SequenceEqual(["ResolvedById"]) &&
            x.DeleteBehavior == DeleteBehavior.Restrict);
        Assert.Contains(task.GetForeignKeys(), x =>
            x.PrincipalEntityType.ClrType == typeof(VisitTask) &&
            PropertyNames(x).SequenceEqual(["FollowUpTaskId"]) &&
            x.DeleteBehavior == DeleteBehavior.Restrict);
        Assert.Contains(task.GetCheckConstraints(), x =>
            x.Name == "CK_visit_tasks_ResolutionNote_length" &&
            x.Sql.Contains("2000", StringComparison.Ordinal));
    }

    private static AppDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new AppDbContext(options);
    }

    private static string[] PropertyNames(Microsoft.EntityFrameworkCore.Metadata.IReadOnlyIndex index) =>
        index.Properties.Select(x => x.Name).ToArray();

    private static string[] PropertyNames(Microsoft.EntityFrameworkCore.Metadata.IReadOnlyForeignKey foreignKey) =>
        foreignKey.Properties.Select(x => x.Name).ToArray();
}
