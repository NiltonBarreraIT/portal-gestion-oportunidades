using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public sealed class QuotesPortalOptions { public string BaseUrl { get; set; } = ""; public string ApiToken { get; set; } = ""; }
public sealed record MasterClient(long Id, string Name, string TaxId, bool IsActive);
public sealed record MasterContact(long Id, long ClientId, string FullName, string? Position, string? Email, string? Phone, bool IsPrimary, bool IsActive);
public sealed record MasterContactInput(string FullName,string? Position,string? Email,string? Phone);

public sealed class QuotesPortalCatalog(HttpClient http, IOptions<QuotesPortalOptions> configuration, ILogger<QuotesPortalCatalog> logger)
{
    private readonly QuotesPortalOptions options = configuration.Value;
    public bool IsConfigured => Uri.TryCreate(options.BaseUrl, UriKind.Absolute, out _) && !string.IsNullOrWhiteSpace(options.ApiToken);

    public async Task<bool> SynchronizeAsync(CurrentActor actor, AppDbContext db, CancellationToken cancellationToken)
    {
        if (!IsConfigured) return false;
        try
        {
            var email = await db.Users.Where(x => x.Id == actor.Id).Select(x => x.Email).SingleOrDefaultAsync(cancellationToken);
            var hasRegisteredSeller = actor.Role == UserRole.Seller && !string.IsNullOrWhiteSpace(email);
            var isDemoSeller = hasRegisteredSeller && email!.EndsWith("@local", StringComparison.OrdinalIgnoreCase);
            var query = hasRegisteredSeller && !isDemoSeller ? $"?sellerEmail={Uri.EscapeDataString(email!)}" : "";
            var masters = await GetAsync<List<MasterClient>>($"clients{query}", cancellationToken) ?? [];
            if(hasRegisteredSeller)
                db.ClientPortfolios.RemoveRange(await db.ClientPortfolios.Where(x=>x.SellerId==actor.Id).ToListAsync(cancellationToken));
            foreach (var master in masters)
            {
                var client = await db.Clients.Include(x => x.Contacts).SingleOrDefaultAsync(x => x.ExternalId == master.Id, cancellationToken);
                client ??= await FindExistingClientAsync(master, db, cancellationToken);
                if (client is null)
                {
                    client = new Client { ExternalId=master.Id, TaxId=ExternalTaxId(master), BusinessName=master.Name, IsActive=master.IsActive };
                    db.Clients.Add(client);
                }
                else { client.ExternalId=master.Id; client.BusinessName=master.Name; client.TaxId=ExternalTaxId(master); client.IsActive=master.IsActive; }
                var contacts = await GetAsync<List<MasterContact>>($"clients/{master.Id}/contacts", cancellationToken) ?? [];
                foreach (var item in contacts)
                {
                    var contact = client.Contacts.SingleOrDefault(x => x.ExternalId == item.Id) ?? FindExistingContact(client, item);
                    if (contact is null) client.Contacts.Add(new Contact { ExternalId=item.Id, FullName=item.FullName, Position=item.Position, Email=item.Email, Phone=item.Phone, IsActive=item.IsActive });
                    else { contact.ExternalId=item.Id; contact.FullName=item.FullName; contact.Position=item.Position; contact.Email=item.Email; contact.Phone=item.Phone; contact.IsActive=item.IsActive; }
                }
                var activeContactIds=contacts.Select(x=>x.Id).ToHashSet();
                foreach(var contact in client.Contacts.Where(x=>x.ExternalId.HasValue&&!activeContactIds.Contains(x.ExternalId.Value))) contact.IsActive=false;
                if(hasRegisteredSeller) db.ClientPortfolios.Add(new ClientPortfolio { Client=client,SellerId=actor.Id });
            }
            if (actor.Role != UserRole.Seller)
            {
                var activeExternalIds = masters.Select(x => x.Id).ToHashSet();
                var missingClients = await db.Clients.Where(x => x.ExternalId.HasValue && !activeExternalIds.Contains(x.ExternalId.Value)).ToListAsync(cancellationToken);
                foreach (var client in missingClients) client.IsActive = false;
            }
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            logger.LogWarning("No fue posible sincronizar el catálogo maestro de Cotizaciones: {ErrorType}", exception.GetType().Name);
            return false;
        }
    }

    public async Task<MasterContact?> CreateContactAsync(long externalClientId, MasterContactInput request, CancellationToken cancellationToken)
    {
        if (!IsConfigured) return null;
        using var message = Request(HttpMethod.Post, $"clients/{externalClientId}/contacts");
        message.Content = JsonContent.Create(new { request.FullName, request.Position, request.Email, request.Phone });
        using var response = await http.SendAsync(message, cancellationToken);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<MasterContact>(cancellationToken);
    }

    private async Task<T?> GetAsync<T>(string path, CancellationToken cancellationToken)
    {
        using var response = await http.SendAsync(Request(HttpMethod.Get,path), cancellationToken);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(cancellationToken);
    }
    private HttpRequestMessage Request(HttpMethod method,string path)
    {
        var root=options.BaseUrl.TrimEnd('/')+"/";
        var request=new HttpRequestMessage(method,new Uri(new Uri(root),path));
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",options.ApiToken);
        return request;
    }
    private static string ExternalTaxId(MasterClient client)=>string.IsNullOrWhiteSpace(client.TaxId)?$"EXT-{client.Id}":client.TaxId.Trim();
    private static async Task<Client?> FindExistingClientAsync(MasterClient master, AppDbContext db, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(master.TaxId))
        {
            var taxId = master.TaxId.Trim();
            var byTaxId = await db.Clients.Include(x => x.Contacts).SingleOrDefaultAsync(x => x.TaxId == taxId, cancellationToken);
            if (byTaxId is not null) return byTaxId;
        }
        var name = master.Name.Trim().ToLower();
        return await db.Clients.Include(x => x.Contacts).FirstOrDefaultAsync(x => x.BusinessName.ToLower() == name && x.ExternalId == null, cancellationToken);
    }
    private static Contact? FindExistingContact(Client client, MasterContact master)
    {
        if (!string.IsNullOrWhiteSpace(master.Email))
            return client.Contacts.FirstOrDefault(x => x.ExternalId == null && x.Email != null && x.Email.ToLower() == master.Email.Trim().ToLower());
        return client.Contacts.FirstOrDefault(x => x.ExternalId == null && x.FullName.ToLower() == master.FullName.Trim().ToLower());
    }
}
