using System.Text.Json;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public sealed class AuditRecorder(AppDbContext db)
{
    public void Record(CurrentActor actor, string action, string entityType, string entityId, long visitId, object? metadata = null)
    {
        db.AuditLogs.Add(new AuditLog
        {
            ActorId = actor.Id.ToString(),
            ActorName = actor.DisplayName,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            VisitId = visitId,
            MetadataJson = metadata is null ? null : JsonSerializer.Serialize(metadata)
        });
    }
}
