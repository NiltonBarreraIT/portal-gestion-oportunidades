using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;

namespace PortalOportunidades.Api.Services;

public sealed class DirectorySyncWorker(
    IServiceScopeFactory scopeFactory,
    IOptions<QuotesPortalOptions> configuration,
    ILogger<DirectorySyncWorker> logger) : BackgroundService
{
    private readonly TimeSpan interval = TimeSpan.FromMinutes(Math.Clamp(configuration.Value.RefreshMinutes, 1, 60));

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await scope.ServiceProvider.GetRequiredService<QuotesPortalCatalog>().SynchronizeSnapshotAsync(db, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Falló la actualización del directorio. Próximo ciclo en {Interval}.", interval);
            }

            await Task.Delay(interval, stoppingToken);
        }
    }
}
