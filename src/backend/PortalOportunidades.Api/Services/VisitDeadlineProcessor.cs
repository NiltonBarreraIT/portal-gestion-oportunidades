using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;

public sealed class VisitDeadlineProcessor(AppDbContext db)
{
    public async Task RunAsync(DateTimeOffset now, DateOnly businessDate, CancellationToken cancellationToken)
    {
        var visits = await db.Visits
            .Where(x => x.EndsAt <= now &&
                (x.Status == VisitStatus.Approved ||
                 x.Status == VisitStatus.InPreparation ||
                 x.Status == VisitStatus.InExecution))
            .ToListAsync(cancellationToken);

        foreach (var visit in visits)
        {
            visit.Status = VisitStatus.ReportPending;
            db.AuditLogs.Add(new AuditLog
            {
                ActorId = "system",
                ActorName = "Sistema",
                Action = "visit.report_pending",
                EntityType = "Visit",
                EntityId = visit.Id.ToString(),
                VisitId = visit.Id,
                Details = "La visita finalizó y quedó pendiente de informe.",
                CreatedAt = now
            });
        }

        var reportPending = await db.Visits
            .Where(x => x.Status == VisitStatus.ReportPending)
            .Join(db.Users, visit => visit.SellerId, seller => seller.Id, (visit, seller) => new { Visit = visit, Seller = seller })
            .ToListAsync(cancellationToken);

        foreach (var item in reportPending)
        {
            var deduplicationKey = $"visit-report-reminder:{item.Visit.Id}:{businessDate:yyyy-MM-dd}";
            if (await db.EmailOutbox.AnyAsync(x => x.DeduplicationKey == deduplicationKey, cancellationToken))
                continue;

            var title = "Informe de visita pendiente";
            var message = $"La visita #{item.Visit.Id} finalizó y debes completar y cerrar su informe.";
            db.Notifications.Add(new Notification
            {
                RecipientUserId = item.Seller.Id,
                Type = "visit_report_pending",
                Title = title,
                Message = message,
                Link = $"/calendario?visita={item.Visit.Id}",
                CreatedAt = now
            });
            db.EmailOutbox.Add(new EmailOutbox
            {
                RecipientUserId = item.Seller.Id,
                RecipientEmail = item.Seller.Email,
                DeduplicationKey = deduplicationKey,
                Subject = title,
                Body = message,
                NextAttemptAt = now,
                CreatedAt = now
            });
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
