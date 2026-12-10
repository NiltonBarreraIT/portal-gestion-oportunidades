using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;

public sealed record IdempotentResource<T>(T Value, long ResourceId, string? ResponseJson);
public sealed record IdempotencyResult<T>(T Value, bool Replayed);

public sealed class IdempotencyConflictException : Exception
{
    public IdempotencyConflictException() : base("La clave de idempotencia ya fue usada con una solicitud diferente.") { }
}

public sealed class IdempotencyService(AppDbContext db)
{
    public async Task<IdempotencyResult<T>> ExecutePersistedAsync<T, TPayload>(
        long actorUserId, string operation, string key, TPayload payload,
        Func<CancellationToken, Task<IdempotentResource<T>>> create,
        Func<IdempotencyRecord, T> replay,
        CancellationToken cancellationToken = default)
    {
        var normalizedKey = key.Trim();
        if (normalizedKey.Length is < 1 or > 200) throw new ArgumentException("La clave de idempotencia debe contener entre 1 y 200 caracteres.", nameof(key));
        var hash = HashPayload(payload);
        var existing = await FindAsync(actorUserId, operation, normalizedKey, cancellationToken);
        if (existing is not null) return Replay(existing, hash, replay);

        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        try
        {
            var created = await create(cancellationToken);
            db.IdempotencyRecords.Add(new IdempotencyRecord { ActorUserId=actorUserId, Operation=operation, Key=normalizedKey, PayloadHash=hash, ResourceType="ApiResult", ResourceId=created.ResourceId, ResponseJson=created.ResponseJson });
            await db.SaveChangesAsync(cancellationToken);
            if (transaction is not null) await transaction.CommitAsync(cancellationToken);
            return new(created.Value, false);
        }
        catch (DbUpdateException)
        {
            if (transaction is not null) await transaction.RollbackAsync(cancellationToken);
            db.ChangeTracker.Clear();
            existing = await FindAsync(actorUserId, operation, normalizedKey, cancellationToken);
            if (existing is null) throw;
            return Replay(existing, hash, replay);
        }
    }

    public async Task<IdempotencyResult<T>> ExecuteAsync<T, TPayload>(
        long actorUserId,
        string operation,
        string key,
        TPayload payload,
        string resourceType,
        Func<CancellationToken, Task<IdempotentResource<T>>> create,
        Func<IdempotencyRecord, T> replay,
        CancellationToken cancellationToken = default)
    {
        var normalizedKey = key.Trim();
        if (normalizedKey.Length is < 1 or > 200)
            throw new ArgumentException("La clave de idempotencia debe contener entre 1 y 200 caracteres.", nameof(key));

        var hash = HashPayload(payload);
        var existing = await FindAsync(actorUserId, operation, normalizedKey, cancellationToken);
        if (existing is not null)
            return Replay(existing, hash, replay);

        var created = await create(cancellationToken);
        db.IdempotencyRecords.Add(new IdempotencyRecord
        {
            ActorUserId = actorUserId,
            Operation = operation,
            Key = normalizedKey,
            PayloadHash = hash,
            ResourceType = resourceType,
            ResourceId = created.ResourceId,
            ResponseJson = created.ResponseJson
        });

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return new IdempotencyResult<T>(created.Value, false);
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            existing = await FindAsync(actorUserId, operation, normalizedKey, cancellationToken);
            if (existing is null) throw;
            return Replay(existing, hash, replay);
        }
    }

    private Task<IdempotencyRecord?> FindAsync(long actorUserId, string operation, string key, CancellationToken cancellationToken) =>
        db.IdempotencyRecords.AsNoTracking().SingleOrDefaultAsync(
            x => x.ActorUserId == actorUserId && x.Operation == operation && x.Key == key,
            cancellationToken);

    private static IdempotencyResult<T> Replay<T>(IdempotencyRecord record, string hash, Func<IdempotencyRecord, T> replay)
    {
        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.ASCII.GetBytes(record.PayloadHash), Encoding.ASCII.GetBytes(hash)))
            throw new IdempotencyConflictException();
        return new IdempotencyResult<T>(replay(record), true);
    }

    internal static string HashPayload<T>(T payload)
    {
        var node = JsonSerializer.SerializeToNode(payload);
        var canonical = Canonicalize(node);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    private static string Canonicalize(JsonNode? node) => node switch
    {
        null => "null",
        JsonObject obj => "{" + string.Join(",", obj.OrderBy(x => x.Key, StringComparer.Ordinal)
            .Select(x => JsonSerializer.Serialize(x.Key) + ":" + Canonicalize(x.Value))) + "}",
        JsonArray array => "[" + string.Join(",", array.Select(Canonicalize)) + "]",
        _ => node.ToJsonString()
    };
}
