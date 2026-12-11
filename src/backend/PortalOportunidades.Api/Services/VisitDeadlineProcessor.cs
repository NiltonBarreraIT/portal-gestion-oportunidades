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
            .ToListAsync(cancellationToken);
        reportPending.AddRange(visits.Where(visit => reportPending.All(existing => existing.Id != visit.Id)));
        var sellerIds = reportPending.Select(x => x.SellerId).Distinct().ToList();
        var sellers = await db.Users.Where(x => sellerIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, cancellationToken);

        foreach (var visit in reportPending)
        {
            if (!sellers.TryGetValue(visit.SellerId, out var seller))
                continue;
            var deduplicationKey = $"visit-report-reminder:{visit.Id}:{businessDate:yyyy-MM-dd}";
            if (await db.EmailOutbox.AnyAsync(x => x.DeduplicationKey == deduplicationKey, cancellationToken))
                continue;

            var title = "Informe de visita pendiente";
            var message = $"La visita #{visit.Id} finalizó y debes completar y cerrar su informe.";
            db.Notifications.Add(new Notification
            {
                RecipientUserId = seller.Id,
                Type = "visit_report_pending",
                Title = title,
                Message = message,
                Link = $"/visitas/{visit.Id}",
                CreatedAt = now
            });
            db.EmailOutbox.Add(new EmailOutbox
            {
                RecipientUserId = seller.Id,
                RecipientEmail = seller.Email,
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
