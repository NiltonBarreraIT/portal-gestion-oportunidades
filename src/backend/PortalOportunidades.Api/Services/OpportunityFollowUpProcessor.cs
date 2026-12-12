using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;

public sealed class OpportunityFollowUpProcessor(AppDbContext db)
{
    public async Task RunAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var due = await db.Opportunities
            .Include(x => x.Seller)
            .Where(x => x.Stage != OpportunityStage.Lost &&
                x.FollowUpAt <= now &&
                (x.FollowUpNotifiedAt == null || x.FollowUpNotifiedAt < x.FollowUpAt))
            .ToListAsync(cancellationToken);

        foreach (var opportunity in due)
        {
            db.Notifications.Add(new Notification
            {
                RecipientUserId = opportunity.SellerId,
                Type = "opportunity_follow_up_overdue",
                Title = "Seguimiento de oportunidad vencido",
                Message = $"{opportunity.Title}: {opportunity.NextAction}",
                Link = $"/oportunidades/{opportunity.Id}",
                CreatedAt = now
            });
            opportunity.FollowUpNotifiedAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
