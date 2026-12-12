namespace PortalOportunidades.Api.Services;

public sealed class OpportunityFollowUpWorker(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<OpportunityFollowUpWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Max(30, configuration.GetValue<int?>("OpportunityAutomation:IntervalSeconds") ?? 60);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));
        do
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<OpportunityFollowUpProcessor>()
                    .RunAsync(DateTimeOffset.UtcNow, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                logger.LogError(exception, "No fue posible procesar los seguimientos de oportunidades vencidos.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
