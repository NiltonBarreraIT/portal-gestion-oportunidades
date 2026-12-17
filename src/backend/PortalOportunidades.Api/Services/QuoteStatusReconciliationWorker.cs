using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;

namespace PortalOportunidades.Api.Services;

public sealed class QuoteStatusReconciliationProcessor(
    AppDbContext db,
    QuotesPortalCatalog quotes,
    QuoteStatusSynchronizer synchronizer,
    ILogger<QuoteStatusReconciliationProcessor> logger)
{
    private static readonly string[] Terminal=["issued","rejected","cancelled"];

    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        if(!quotes.IsConfigured)return 0;
        var opportunities=await db.Opportunities.AsNoTracking()
            .Where(x=>x.QuoteRequestId!=null&&x.QuoteCorrelationId!=null
                &&(x.QuoteStatus==null||!Terminal.Contains(x.QuoteStatus)))
            .OrderBy(x=>x.UpdatedAt).Take(50).ToListAsync(cancellationToken);
        var applied=0;
        foreach(var opportunity in opportunities)
        {
            try
            {
                var remote=await quotes.GetQuoteStatusAsync(opportunity.QuoteRequestId!.Value,cancellationToken);
                var request=new QuoteStatusEvent(remote.ContractVersion,$"reconciliation:{remote.InternalId}:{remote.Version}","quote.status.changed",remote.InternalId,remote.Number,opportunity.QuoteCorrelationId!,remote.Status,remote.SourceStatus,remote.Reason,remote.ChangedAt,remote.Version,remote.Url);
                var result=await synchronizer.ApplyAsync(request,QuoteStatusSource.Reconciliation,cancellationToken);
                if(result.Applied)applied++;
            }
            catch(Exception exception) when(!cancellationToken.IsCancellationRequested && exception is (HttpRequestException or TaskCanceledException or System.Text.Json.JsonException or QuotePortalRequestException or ArgumentException or KeyNotFoundException))
            {
                logger.LogWarning("Falló la conciliación de la oportunidad {OpportunityId}, solicitud {RequestId}. Causa {ErrorType}, estado HTTP {Status}.", opportunity.Id, opportunity.QuoteRequestId, exception.GetType().Name, (exception as HttpRequestException)?.StatusCode);
            }
        }
        return applied;
    }
}

public sealed class QuoteStatusReconciliationWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<QuoteStatusReconciliationWorker> logger):BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds=Math.Max(60,configuration.GetValue<int?>("QuoteStatusReconciliation:IntervalSeconds")??300);
        using var timer=new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        do
        {
            try
            {
                await using var scope=scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<QuoteStatusReconciliationProcessor>().RunAsync(stoppingToken);
            }
            catch(OperationCanceledException) when(stoppingToken.IsCancellationRequested){break;}
            catch(Exception exception){logger.LogError(exception,"Falló la conciliación de estados de cotización.");}
        }
        while(await timer.WaitForNextTickAsync(stoppingToken));
    }
}
