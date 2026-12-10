using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class IdempotencyServiceTests
{
    [Fact]
    public async Task Same_key_and_canonical_payload_replays_existing_result()
    {
        await using var db = NewDb();
        db.Users.Add(User(1));
        await db.SaveChangesAsync();
        var service = new IdempotencyService(db);
        var calls = 0;

        var first = await service.ExecuteAsync(1, "comment", "key-1", new { text = "avance", taskId = 7 }, "VisitComment",
            _ => { calls++; return Task.FromResult(new IdempotentResource<string>("created", 10, "{\"id\":10}")); },
            record => record.ResponseJson!);
        var replay = await service.ExecuteAsync(1, "comment", "key-1", new { taskId = 7, text = "avance" }, "VisitComment",
            _ => { calls++; return Task.FromResult(new IdempotentResource<string>("duplicate", 11, null)); },
            record => record.ResponseJson!);

        Assert.False(first.Replayed);
        Assert.True(replay.Replayed);
        Assert.Equal("{\"id\":10}", replay.Value);
        Assert.Equal(1, calls);
        Assert.Single(db.IdempotencyRecords);
    }

    [Fact]
    public async Task Same_key_with_different_payload_is_a_conflict()
    {
        await using var db = NewDb();
        db.Users.Add(User(1));
        await db.SaveChangesAsync();
        var service = new IdempotencyService(db);
        await service.ExecuteAsync(1, "comment", "key-1", new { text = "uno" }, "VisitComment",
            _ => Task.FromResult(new IdempotentResource<long>(10, 10, null)), record => record.ResourceId);

        await Assert.ThrowsAsync<IdempotencyConflictException>(() => service.ExecuteAsync(1, "comment", "key-1", new { text = "dos" }, "VisitComment",
            _ => Task.FromResult(new IdempotentResource<long>(11, 11, null)), record => record.ResourceId));
    }

    [Fact]
    public async Task Actor_and_operation_isolate_the_same_key()
    {
        await using var db = NewDb();
        db.Users.AddRange(User(1), User(2));
        await db.SaveChangesAsync();
        var service = new IdempotencyService(db);

        await service.ExecuteAsync(1, "comment", "same", new { text = "x" }, "Comment", _ => Task.FromResult(new IdempotentResource<long>(1, 1, null)), x => x.ResourceId);
        await service.ExecuteAsync(2, "comment", "same", new { text = "x" }, "Comment", _ => Task.FromResult(new IdempotentResource<long>(2, 2, null)), x => x.ResourceId);
        await service.ExecuteAsync(1, "task", "same", new { text = "x" }, "Task", _ => Task.FromResult(new IdempotentResource<long>(3, 3, null)), x => x.ResourceId);

        Assert.Equal(3, await db.IdempotencyRecords.CountAsync());
    }

    private static AppDbContext NewDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"idempotency-{Guid.NewGuid()}")
            .Options;
        return new AppDbContext(options);
    }

    private static AppUser User(long id) => new()
    {
        Id = id,
        EntraObjectId = $"entra-{id}",
        Email = $"user{id}@example.test",
        DisplayName = $"User {id}"
    };
}
