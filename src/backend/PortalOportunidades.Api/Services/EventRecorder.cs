using System.Security.Claims;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;
public sealed class EventRecorder(AppDbContext db)
{
    public void Record(ClaimsPrincipal actor, string action, string entityType, long entityId, string title, string message, string? recipientRole=null, long? recipientUserId=null, bool sendEmail=true)
    {
        db.AuditLogs.Add(new AuditLog { ActorId=actor.FindFirstValue(ClaimTypes.NameIdentifier)??"system", ActorName=actor.Identity?.Name??"Sistema", Action=action, EntityType=entityType, EntityId=entityId.ToString(), Details=message });
        db.Notifications.Add(new Notification { RecipientRole=recipientRole, RecipientUserId=recipientUserId, Type=action, Title=title, Message=message, Link=$"/visitas/{entityId}" });
        if(sendEmail) db.EmailOutbox.Add(new EmailOutbox { RecipientRole=recipientRole, RecipientUserId=recipientUserId, Subject=title, Body=message, NextAttemptAt=DateTimeOffset.UtcNow });
    }
}
