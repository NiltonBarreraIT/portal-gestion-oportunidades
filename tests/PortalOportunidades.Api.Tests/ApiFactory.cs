using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.EntityFrameworkCore.Infrastructure;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string databaseName = $"portal-tests-{Guid.NewGuid()}";
    private readonly bool throwFromActorAccessor;
    private readonly Action<IServiceCollection>? configureServices;
    private readonly Microsoft.Data.Sqlite.SqliteConnection? sqlite;

    private readonly Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesInterceptor? interceptor;

    public ApiFactory(bool throwFromActorAccessor = false, Microsoft.EntityFrameworkCore.Diagnostics.SaveChangesInterceptor? interceptor = null, Action<IServiceCollection>? configureServices = null)
    {
        this.throwFromActorAccessor = throwFromActorAccessor;
        this.interceptor = interceptor;
        this.configureServices = configureServices;
        if (interceptor is not null)
        {
            sqlite = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={databaseName};Mode=Memory;Cache=Shared;Pooling=False");
            sqlite.Open();
        }
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) sqlite?.Dispose();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string,string?> { ["Authentication:Mode"]="Development", ["AttachmentStorage:RootPath"]=Path.Combine(Path.GetTempPath(),databaseName,"attachments"), ["QuoteStatusWebhook:Secret"]="webhook-secret", ["QuoteStatusWebhook:AllowedBaseUrl"]="https://cotizaciones.example.test", ["QuoteStatusWebhook:MaxAgeMinutes"]="5" }));
        builder.ConfigureServices(services =>
        {
            configureServices?.Invoke(services);
            if (throwFromActorAccessor)
            {
                services.RemoveAll<ICurrentActorAccessor>();
                services.AddScoped<ICurrentActorAccessor, ApiErrorTests.ThrowingActorAccessor>();
            }
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.RemoveAll<IDatabaseProvider>();
            services.AddDbContext<AppDbContext>(options =>
            {
                if (sqlite is null) options.UseInMemoryDatabase(databaseName);
                else options.UseSqlite(sqlite.ConnectionString);
                if (interceptor != null) options.AddInterceptors(interceptor);
            });
            using var scope=services.BuildServiceProvider().CreateScope();
            var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Database.EnsureCreated();
            db.Clients.Add(new Client { Id=1, TaxId="76.000.000-1", BusinessName="Cliente Prueba", IsActive=true, Contacts=[new Contact { Id=1, FullName="Contacto Prueba", IsActive=true }] });
            db.Users.AddRange(
                new AppUser
                {
                    Id = 1,
                    EntraObjectId = "10000000-0000-0000-0000-000000000001",
                    Email = "seller@example.test",
                    DisplayName = "Vendedor Prueba",
                    Role = UserRole.Seller,
                    IsActive = true
                },
                new AppUser
                {
                    Id = 2,
                    EntraObjectId = "10000000-0000-0000-0000-000000000002",
                    Email = "manager@example.test",
                    DisplayName = "Gerente Prueba",
                    Role = UserRole.CommercialManager,
                    IsActive = true
                },
                new AppUser
                {
                    Id = 3,
                    EntraObjectId = "10000000-0000-0000-0000-000000000003",
                    Email = "board@example.test",
                    DisplayName = "Directorio Prueba",
                    Role = UserRole.Board,
                    IsActive = true
                },
                new AppUser
                {
                    Id = 99,
                    EntraObjectId = "10000000-0000-0000-0000-000000000099",
                    Email = "admin@example.test",
                    DisplayName = "Administrador Prueba",
                    Role = UserRole.Administrator,
                    IsActive = true
                });
            db.SaveChanges();
        });
    }
}
