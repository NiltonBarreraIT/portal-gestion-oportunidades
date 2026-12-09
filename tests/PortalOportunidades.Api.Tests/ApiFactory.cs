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

namespace PortalOportunidades.Api.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string databaseName = $"portal-tests-{Guid.NewGuid()}";
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string,string?> { ["Authentication:Mode"]="Development" }));
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
            services.RemoveAll<IDatabaseProvider>();
            services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(databaseName));
            using var scope=services.BuildServiceProvider().CreateScope();
            var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Database.EnsureCreated();
            db.Clients.Add(new Client { Id=1, TaxId="76.000.000-1", BusinessName="Cliente Prueba", IsActive=true, Contacts=[new Contact { Id=1, FullName="Contacto Prueba", IsActive=true }] });
            db.SaveChanges();
        });
    }
}
