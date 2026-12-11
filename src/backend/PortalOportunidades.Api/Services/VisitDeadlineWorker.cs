namespace PortalOportunidades.Api.Services;

public sealed class VisitDeadlineWorker(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<VisitDeadlineWorker> logger) : BackgroundService
{
    private static readonly TimeZoneInfo BusinessTimeZone = ResolveBusinessTimeZone();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var seconds = Math.Max(10, configuration.GetValue<int?>("VisitAutomation:IntervalSeconds") ?? 60);
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(seconds));

        do
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var processor = scope.ServiceProvider.GetRequiredService<VisitDeadlineProcessor>();
                var now = DateTimeOffset.UtcNow;
                var businessDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, BusinessTimeZone).DateTime);
                await processor.RunAsync(now, businessDate, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "No fue posible procesar las visitas vencidas.");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private static TimeZoneInfo ResolveBusinessTimeZone()
    {
        var id = OperatingSystem.IsWindows() ? "Pacific SA Standard Time" : "America/Santiago";
        return TimeZoneInfo.FindSystemTimeZoneById(id);
    }
}
