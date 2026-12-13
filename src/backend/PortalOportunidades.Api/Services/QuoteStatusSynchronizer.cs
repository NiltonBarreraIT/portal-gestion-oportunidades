using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;

public enum QuoteStatusSource { Webhook, Reconciliation }
public sealed record QuoteStatusApplyResult(bool Applied, bool Duplicate, bool Ignored);
public sealed class QuoteStatusWebhookOptions
{
    public string Secret { get; set; } = "";
    public string AllowedBaseUrl { get; set; } = "";
    public int MaxAgeMinutes { get; set; } = 5;
}

public sealed class QuoteStatusSynchronizer(
    AppDbContext db,
    IOptions<QuoteStatusWebhookOptions> configuration)
{
    private static readonly HashSet<string> AllowedStatuses =
    ["received", "in_preparation", "requires_information", "issued", "rejected", "cancelled"];
    private static readonly HashSet<string> TerminalStatuses = ["issued", "rejected", "cancelled"];
    private readonly QuoteStatusWebhookOptions options = configuration.Value;

    public async Task<QuoteStatusApplyResult> ApplyAsync(
        QuoteStatusEvent request,
        QuoteStatusSource source,
        CancellationToken cancellationToken = default)
    {
        if (!AllowedStatuses.Contains(request.Status))
            throw new ArgumentException("Estado de cotización no soportado.");
        if (request.Reason?.Length > 1000)
            throw new ArgumentException("El motivo excede 1000 caracteres.");
        if (!ValidUrl(request.Url))
            throw new ArgumentException("El enlace de Cotizaciones no es válido.");

        var duplicate = await db.QuoteStatusSyncEvents
            .AnyAsync(x => x.EventId == request.EventId, cancellationToken);
        if (duplicate) return new(false, true, false);

        var opportunity = await db.Opportunities.SingleOrDefaultAsync(
            x => x.QuoteRequestId == request.InternalId
                && x.QuoteCorrelationId == request.CorrelationId,
            cancellationToken) ?? throw new KeyNotFoundException("No existe la oportunidad correlacionada.");

        var ignored = opportunity.QuoteRemoteVersion >= request.Version
            || (opportunity.QuoteStatus is not null
                && TerminalStatuses.Contains(opportunity.QuoteStatus)
                && !TerminalStatuses.Contains(request.Status));
        var record = new QuoteStatusSyncEvent
        {
            OpportunityId = opportunity.Id,
            EventId = request.EventId,
            RemoteVersion = request.Version,
            PreviousStatus = opportunity.QuoteStatus,
            NewStatus = request.Status,
            SourceStatus = request.SourceStatus,
            Reason = request.Reason,
            RemoteChangedAt = request.ChangedAt,
            Source = source.ToString().ToLowerInvariant(),
            Result = ignored ? "ignored" : "applied",
            ReceivedAt = DateTimeOffset.UtcNow
        };
        db.QuoteStatusSyncEvents.Add(record);
        if (!ignored)
        {
            opportunity.QuoteStatus = request.Status;
            opportunity.QuoteNumber = request.Number;
            opportunity.QuoteRemoteVersion = request.Version;
            opportunity.QuoteRemoteChangedAt = request.ChangedAt;
            opportunity.QuoteStatusReason = request.Reason;
            opportunity.QuoteUrl = request.Url;
            opportunity.QuoteLastError = null;
            opportunity.UpdatedAt = DateTimeOffset.UtcNow;
            opportunity.Version++;
            AddNotifications(opportunity, request);
        }
        await db.SaveChangesAsync(cancellationToken);
        return new(!ignored, false, ignored);
    }

    private void AddNotifications(Opportunity opportunity, QuoteStatusEvent request)
    {
        var title = request.Status switch
        {
            "requires_information" => "Cotización requiere información",
            "issued" => "Cotización emitida",
            "rejected" => "Cotización rechazada",
            "cancelled" => "Cotización cancelada",
            _ => null
        };
        if (title is null) return;
        var message = $"Solicitud {request.Number}: {title.ToLowerInvariant()}.";
        if (!string.IsNullOrWhiteSpace(request.Reason)) message += $" Motivo: {request.Reason}";
        db.Notifications.AddRange(
            new Notification { RecipientUserId=opportunity.SellerId,Type=$"quote.{request.Status}",Title=title,Message=message,Link=request.Url },
            new Notification { RecipientRole="CommercialManager",Type=$"quote.{request.Status}",Title=title,Message=message,Link=request.Url });
        db.EmailOutbox.AddRange(
            new EmailOutbox { RecipientUserId=opportunity.SellerId,DeduplicationKey=$"quote-status:{request.EventId}:seller",Subject=title,Body=message,NextAttemptAt=DateTimeOffset.UtcNow },
            new EmailOutbox { RecipientRole="CommercialManager",DeduplicationKey=$"quote-status:{request.EventId}:manager",Subject=title,Body=message,NextAttemptAt=DateTimeOffset.UtcNow });
    }

    private bool ValidUrl(string? value)
    {
        if (value is null) return true;
        if (!Uri.TryCreate(value, UriKind.Absolute, out var candidate)) return false;
        if (!Uri.TryCreate(options.AllowedBaseUrl, UriKind.Absolute, out var allowed)) return false;
        return candidate.Scheme == allowed.Scheme
            && candidate.Host.Equals(allowed.Host, StringComparison.OrdinalIgnoreCase)
            && candidate.Port == allowed.Port;
    }
}
