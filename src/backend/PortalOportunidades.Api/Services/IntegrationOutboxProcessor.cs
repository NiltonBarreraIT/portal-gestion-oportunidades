using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Services;

public sealed class IntegrationOutboxProcessor(AppDbContext db,QuotesPortalCatalog quotes,IQuoteTransferFileBuilder files,ILogger<IntegrationOutboxProcessor> logger)
{
    public async Task<bool> ProcessNextAsync(CancellationToken cancellationToken)
    {
        var now=DateTimeOffset.UtcNow;
        var abandonedBefore=now-TimeSpan.FromMinutes(5);
        var item=await db.IntegrationOutbox.Include(x=>x.Opportunity)
            .Where(x=>((x.Status==IntegrationDeliveryStatus.Pending||x.Status==IntegrationDeliveryStatus.TemporaryError)&&x.NextAttemptAt<=now)||(x.Status==IntegrationDeliveryStatus.Processing&&x.UpdatedAt<abandonedBefore)||(x.Status==IntegrationDeliveryStatus.Received&&x.LastErrorCode!="attachments_transferred"))
            .OrderBy(x=>x.NextAttemptAt).ThenBy(x=>x.Id).FirstOrDefaultAsync(cancellationToken);
        if(item is null)return false;
        item.Status=IntegrationDeliveryStatus.Processing;item.Attempts++;item.UpdatedAt=now;
        await db.SaveChangesAsync(cancellationToken);
        try
        {
            var payload=JsonSerializer.Deserialize<QuotePortalRequest>(item.PayloadJson)??throw new JsonException("Invalid outbox payload.");
            var response=await quotes.CreateQuoteRequestAsync(payload,item.IdempotencyKey,item.CorrelationId,cancellationToken);
            foreach(var file in await files.BuildAsync(item.OpportunityId,cancellationToken))await quotes.UploadQuoteAttachmentAsync(response.InternalId,file,cancellationToken);
            item.Status=IntegrationDeliveryStatus.Received;item.LastError=null;item.LastErrorCode="attachments_transferred";item.UpdatedAt=DateTimeOffset.UtcNow;
            if(item.Opportunity is not null)
            {
                item.Opportunity.QuoteRequestId=response.InternalId;item.Opportunity.QuoteNumber=response.Number;item.Opportunity.QuoteStatus="received";item.Opportunity.QuoteCorrelationId=response.CorrelationId;item.Opportunity.QuoteRequestedAt=response.ReceivedAt;item.Opportunity.QuoteLastError=null;item.Opportunity.UpdatedAt=DateTimeOffset.UtcNow;item.Opportunity.Version++;
                db.AuditLogs.Add(new AuditLog { ActorId="integration",ActorName="Integración Cotizaciones",Action="opportunity.quote_received",EntityType="Opportunity",EntityId=item.OpportunityId.ToString(),VisitId=item.Opportunity.VisitId,Details=$"Solicitud {response.Number} recibida por Cotizaciones." });
            }
        }
        catch(QuotePortalRequestException exception) when(exception.StatusCode is 400 or 409 or 422)
        {
            item.Status=IntegrationDeliveryStatus.PermanentError;item.LastErrorCode=exception.Code??"quotes_request_rejected";item.LastError=SafeError(exception.Message);item.UpdatedAt=DateTimeOffset.UtcNow;
            if(item.Opportunity is not null){item.Opportunity.QuoteStatus="validation_error";item.Opportunity.QuoteLastError=item.LastError;}
        }
        catch(Exception exception) when(exception is QuotePortalRequestException or HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
        {
            item.Status=IntegrationDeliveryStatus.TemporaryError;item.LastErrorCode="quotes_portal_unavailable";item.LastError="Cotizaciones no respondió. El envío se reintentará automáticamente.";item.NextAttemptAt=DateTimeOffset.UtcNow+RetryDelay(item.Attempts);item.UpdatedAt=DateTimeOffset.UtcNow;
            if(item.Opportunity is not null){item.Opportunity.QuoteStatus="temporary_error";item.Opportunity.QuoteLastError=item.LastError;}
            logger.LogWarning("Falló el envío de outbox {OutboxId}: {ErrorType}",item.Id,exception.GetType().Name);
        }
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    private static TimeSpan RetryDelay(int attempts)=>TimeSpan.FromSeconds(Math.Min(900,Math.Pow(2,Math.Clamp(attempts,1,9))*15));
    private static string SafeError(string? value)=>string.IsNullOrWhiteSpace(value)?"Cotizaciones rechazó la solicitud.":value.Length<=500?value:value[..500];
}

public sealed class IntegrationOutboxWorker(IServiceScopeFactory scopes,ILogger<IntegrationOutboxWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(10),stoppingToken);
        while(!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope=scopes.CreateScope();
                var processed=await scope.ServiceProvider.GetRequiredService<IntegrationOutboxProcessor>().ProcessNextAsync(stoppingToken);
                if(!processed)await Task.Delay(TimeSpan.FromSeconds(15),stoppingToken);
            }
            catch(OperationCanceledException) when(stoppingToken.IsCancellationRequested){break;}
            catch(Exception exception){logger.LogError(exception,"Falló el trabajador de integración.");await Task.Delay(TimeSpan.FromSeconds(30),stoppingToken);}
        }
    }
}
