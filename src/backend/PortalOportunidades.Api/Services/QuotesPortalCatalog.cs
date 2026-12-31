using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using System.Collections.Concurrent;
using System.Globalization;

namespace PortalOportunidades.Api.Services;

public sealed class QuotesPortalOptions { public string BaseUrl { get; set; } = ""; public string ApiToken { get; set; } = ""; public int RefreshMinutes { get; set; } = 5; }
public sealed record MasterClient(long Id, string Name, string TaxId, bool IsActive);
public sealed record MasterContact(long Id, long ClientId, string FullName, string? Position, string? Email, string? Phone, bool IsPrimary, bool IsActive);
public sealed record MasterCatalogClient(long Id, string Name, string TaxId, bool IsActive, List<MasterContact> Contacts);
public sealed record MasterContactInput(string FullName,string? Position,string? Email,string? Phone);
public sealed record MasterDirectoryUser(long Id,string DisplayName,string Email,string? Phone,string? Role,string? AccessRole,bool IsActive);
public sealed record MasterPortfolio(string SellerEmail,List<long> ClientIds);
public sealed record MasterSnapshot(string ContractVersion,DateTimeOffset GeneratedAt,List<MasterCatalogClient> Clients,List<MasterDirectoryUser> Users,List<MasterPortfolio> Portfolios);
public sealed record QuotePortalContact(long? Id,string Name,string Position,string Email,string? Phone);
public sealed record QuotePortalRequest(string ContractVersion,long OpportunityId,long ClientId,string QuoteType,DateOnly? DueDate,string SellerEmail,string Description,QuotePortalContact Contact);
public sealed record QuotePortalResponse(string ContractVersion,long InternalId,string Number,string Status,DateTimeOffset ReceivedAt,string CorrelationId,bool Replayed);
public sealed record QuotePortalWireResponse(string ContractVersion,long InternalId,string Number,string Status,string ReceivedAt,string CorrelationId,bool Replayed);
public sealed record QuotePortalAttachmentResponse(string ContractVersion,long AttachmentId,string OriginalName,bool Replayed);
public sealed record QuotePortalStatusResponse(string ContractVersion,long InternalId,string Number,string Status,string SourceStatus,long Version,DateTimeOffset ChangedAt,string? Reason,string? Url);
public sealed record PortalAuthentication(string ContractVersion,long UserId,string DisplayName,string Email,string AccessRole);

public sealed class QuotesPortalSyncGate
{
    private readonly ConcurrentDictionary<string,DateTimeOffset> refreshed = new();
    private readonly ConcurrentDictionary<string,SemaphoreSlim> locks = new();
    public bool IsFresh(string key,TimeSpan duration)=>refreshed.TryGetValue(key,out var value)&&DateTimeOffset.UtcNow-value<duration;
    public SemaphoreSlim LockFor(string key)=>locks.GetOrAdd(key,_=>new SemaphoreSlim(1,1));
    public void MarkFresh(string key)=>refreshed[key]=DateTimeOffset.UtcNow;
}

public sealed class QuotesPortalCatalog(HttpClient http, IOptions<QuotesPortalOptions> configuration, ILogger<QuotesPortalCatalog> logger, QuotesPortalSyncGate gate)
{
    private readonly QuotesPortalOptions options = configuration.Value;
    public bool IsConfigured => Uri.TryCreate(options.BaseUrl, UriKind.Absolute, out _) && !string.IsNullOrWhiteSpace(options.ApiToken);

    public async Task<PortalAuthentication> AuthenticateAsync(string email,string password,CancellationToken cancellationToken)
    {
        if(!IsConfigured)throw new InvalidOperationException("Quotes portal integration is not configured.");
        using var message=Request(HttpMethod.Post,"v1/authenticate");
        message.Content=JsonContent.Create(new { email,password });
        using var response=await http.SendAsync(message,cancellationToken);
        if(!response.IsSuccessStatusCode)
        {
            var detail=await response.Content.ReadFromJsonAsync<QuotePortalProblem>(cancellationToken);
            throw new QuotePortalRequestException((int)response.StatusCode,detail?.Code,detail?.Detail);
        }
        return await response.Content.ReadFromJsonAsync<PortalAuthentication>(cancellationToken)
            ?? throw new System.Text.Json.JsonException("Empty authentication response.");
    }

    public async Task<PortalAuthentication> ChangeInitialPasswordAsync(string email,string currentPassword,string newPassword,string confirmation,CancellationToken cancellationToken)
    {
        if(!IsConfigured)throw new InvalidOperationException("Quotes portal integration is not configured.");
        using var message=Request(HttpMethod.Post,"v1/change-initial-password");
        message.Content=JsonContent.Create(new { email,currentPassword,newPassword,confirmation });
        using var response=await http.SendAsync(message,cancellationToken);
        if(!response.IsSuccessStatusCode)
        {
            var detail=await response.Content.ReadFromJsonAsync<QuotePortalProblem>(cancellationToken);
            throw new QuotePortalRequestException((int)response.StatusCode,detail?.Code,detail?.Detail);
        }
        return await response.Content.ReadFromJsonAsync<PortalAuthentication>(cancellationToken)
            ?? throw new System.Text.Json.JsonException("Empty password change response.");
    }

    public async Task<MasterSnapshot> GetQuoteValidationSnapshotAsync(CancellationToken cancellationToken)
    {
        if (!IsConfigured) throw new InvalidOperationException("Quotes portal integration is not configured.");
        var snapshot = await GetAsync<MasterSnapshot>("v1/snapshot", cancellationToken);
        if (snapshot is not { ContractVersion: "1.0", Clients: not null, Users: not null, Portfolios: not null })
            throw new System.Text.Json.JsonException("Invalid master snapshot.");
        return snapshot;
    }

    public async Task<QuotePortalResponse> CreateQuoteRequestAsync(QuotePortalRequest payload,string idempotencyKey,string correlationId,CancellationToken cancellationToken)
    {
        if(!IsConfigured)throw new InvalidOperationException("Quotes portal integration is not configured.");
        using var message=Request(HttpMethod.Post,"v1/quote-requests");
        message.Headers.Add("Idempotency-Key",idempotencyKey);
        message.Headers.Add("X-Correlation-Id",correlationId);
        message.Content=JsonContent.Create(payload);
        using var response=await http.SendAsync(message,cancellationToken);
        await CheckDeliveryResponseAsync(response, cancellationToken);
        return await ReadQuoteResponseAsync(response, cancellationToken);
    }

    public async Task<QuotePortalResponse?> FindQuoteRequestAsync(string key, CancellationToken cancellationToken)
    {
        if (!IsConfigured) throw new InvalidOperationException("Quotes portal integration is not configured.");
        using var message = Request(HttpMethod.Get, "v1/quote-requests/by-key?key=" + Uri.EscapeDataString(key));
        using var response = await http.SendAsync(message, cancellationToken);
        try { await CheckDeliveryResponseAsync(response, cancellationToken); }
        catch (QuotePortalRequestException error) when (error.StatusCode == 404 && error.Code == "quote_request_not_found")
        {
            return null;
        }
        return await ReadQuoteResponseAsync(response, cancellationToken);
    }

    private static async Task<QuotePortalResponse> ReadQuoteResponseAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var received=await response.Content.ReadFromJsonAsync<QuotePortalWireResponse>(cancellationToken)
            ?? throw new System.Text.Json.JsonException("Empty quote request response.");
        if(!DateTimeOffset.TryParse(received.ReceivedAt,CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out var receivedAt))
            throw new System.Text.Json.JsonException("Invalid quote request receivedAt value.");
        return new QuotePortalResponse(received.ContractVersion,received.InternalId,received.Number,received.Status,receivedAt,received.CorrelationId,received.Replayed);
    }

    public async Task<QuotePortalAttachmentResponse> UploadQuoteAttachmentAsync(long quoteId,QuoteTransferFile file,CancellationToken cancellationToken)
    {
        if(!IsConfigured)throw new InvalidOperationException("Quotes portal integration is not configured.");
        using var message=Request(HttpMethod.Post,$"v1/quote-requests/{quoteId}/attachments");
        using var content=new MultipartFormDataContent();
        content.Add(new StringContent(file.SourceId),"sourceId");content.Add(new StringContent(file.Sha256),"sha256");
        var bytes=new ByteArrayContent(file.Content);bytes.Headers.ContentType=new MediaTypeHeaderValue(file.ContentType);content.Add(bytes,"file",file.FileName);message.Content=content;
        using var response=await http.SendAsync(message,cancellationToken);
        await CheckDeliveryResponseAsync(response, cancellationToken);
        return await response.Content.ReadFromJsonAsync<QuotePortalAttachmentResponse>(cancellationToken)??throw new System.Text.Json.JsonException("Empty attachment response.");
    }

    private static async Task CheckDeliveryResponseAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (response.IsSuccessStatusCode) return;
        QuotePortalProblem? detail = null;
        try { detail = await response.Content.ReadFromJsonAsync<QuotePortalProblem>(cancellationToken); }
        catch (System.Text.Json.JsonException) { /* A proxy may return an empty or plain text error. */ }
        throw new QuotePortalRequestException((int)response.StatusCode, detail?.Code, detail?.Detail);
    }

    public async Task<QuotePortalStatusResponse> GetQuoteStatusAsync(long quoteId,CancellationToken cancellationToken)
    {
        if(!IsConfigured)throw new InvalidOperationException("Quotes portal integration is not configured.");
        return await GetAsync<QuotePortalStatusResponse>($"v1/quote-requests/{quoteId}/status",cancellationToken)
            ?? throw new System.Text.Json.JsonException("Empty quote status response.");
    }

    public async Task<bool> SynchronizeSnapshotAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        if (!IsConfigured) return false;
        const string cacheKey = "master-snapshot-v1";
        var freshness = TimeSpan.FromMinutes(Math.Clamp(options.RefreshMinutes, 1, 60));
        if (gate.IsFresh(cacheKey, freshness)) return true;
        var syncLock = gate.LockFor(cacheKey);
        await syncLock.WaitAsync(cancellationToken);
        try
        {
            if (gate.IsFresh(cacheKey, freshness)) return true;
            var snapshot = await GetAsync<MasterSnapshot>("v1/snapshot", cancellationToken);
            if (snapshot is null || snapshot.ContractVersion != "1.0")
                throw new System.Text.Json.JsonException("Unsupported master snapshot contract.");
            await ApplyClientsAsync(snapshot.Clients, db, cancellationToken);
            await ApplyUsersAsync(snapshot.Users, db, cancellationToken);

            var appUsers = (await db.Users.AsNoTracking().Where(x => x.IsActive).ToListAsync(cancellationToken))
                .Where(x => !string.IsNullOrWhiteSpace(x.Email) && !x.Email.EndsWith("@local", StringComparison.OrdinalIgnoreCase))
                .GroupBy(x => x.Email.Trim().ToLowerInvariant())
                .ToDictionary(x => x.Key, x => x.First().Id);
            var clientsByExternalId = await db.Clients.Where(x => x.ExternalId.HasValue)
                .ToDictionaryAsync(x => x.ExternalId!.Value, x => x.Id, cancellationToken);
            var desiredPortfolios = new HashSet<(long ClientId, long SellerId)>();
            foreach (var portfolio in snapshot.Portfolios)
            {
                if (!appUsers.TryGetValue(portfolio.SellerEmail.Trim().ToLowerInvariant(), out var sellerId)) continue;
                foreach (var externalClientId in portfolio.ClientIds.Distinct())
                    if (clientsByExternalId.TryGetValue(externalClientId, out var clientId))
                        desiredPortfolios.Add((clientId, sellerId));
            }
            var existingPortfolios = await db.ClientPortfolios.ToListAsync(cancellationToken);
            db.ClientPortfolios.RemoveRange(existingPortfolios.Where(x => !desiredPortfolios.Contains((x.ClientId, x.SellerId))));
            var existingKeys = existingPortfolios.Select(x => (x.ClientId, x.SellerId)).ToHashSet();
            db.ClientPortfolios.AddRange(desiredPortfolios.Where(x => !existingKeys.Contains(x))
                .Select(x => new ClientPortfolio { ClientId = x.ClientId, SellerId = x.SellerId }));
            await db.SaveChangesAsync(cancellationToken);
            gate.MarkFresh(cacheKey);
            return true;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is (HttpRequestException or TaskCanceledException or System.Text.Json.JsonException))
        {
            logger.LogWarning(exception, "No fue posible sincronizar el snapshot maestro de Cotizaciones.");
            return false;
        }
        finally { syncLock.Release(); }
    }

    public async Task<bool> SynchronizeAsync(CurrentActor actor, AppDbContext db, CancellationToken cancellationToken)
    {
        if (!IsConfigured) return false;
        var email = await db.Users.Where(x => x.Id == actor.Id).Select(x => x.Email).SingleOrDefaultAsync(cancellationToken);
        var hasRegisteredSeller = actor.Role == UserRole.Seller && !string.IsNullOrWhiteSpace(email);
        var isDemoSeller = hasRegisteredSeller && email!.EndsWith("@local", StringComparison.OrdinalIgnoreCase);
        var hasPortfolioSeller = hasRegisteredSeller && !isDemoSeller;
        var query = hasRegisteredSeller && !isDemoSeller ? $"?sellerEmail={Uri.EscapeDataString(email!)}" : "";
        var cacheKey = string.IsNullOrEmpty(query) ? "all" : query;
        var freshness = TimeSpan.FromMinutes(Math.Clamp(options.RefreshMinutes,1,60));
        if (gate.IsFresh(cacheKey,freshness)) return true;
        var syncLock = gate.LockFor(cacheKey);
        await syncLock.WaitAsync(cancellationToken);
        try
        {
            if (gate.IsFresh(cacheKey,freshness)) return true;
            List<MasterCatalogClient> catalog;
            try { catalog = await GetAsync<List<MasterCatalogClient>>($"catalog{query}", cancellationToken) ?? []; }
            catch (HttpRequestException exception) when (exception.StatusCode == System.Net.HttpStatusCode.NotFound)
            {
                var legacyClients = await GetAsync<List<MasterClient>>($"clients{query}", cancellationToken) ?? [];
                catalog=[];
                foreach(var client in legacyClients)
                    catalog.Add(new MasterCatalogClient(client.Id,client.Name,client.TaxId,client.IsActive,await GetAsync<List<MasterContact>>($"clients/{client.Id}/contacts",cancellationToken)??[]));
            }
            if(hasPortfolioSeller)
                db.ClientPortfolios.RemoveRange(await db.ClientPortfolios.Where(x=>x.SellerId==actor.Id).ToListAsync(cancellationToken));
            foreach (var master in catalog)
            {
                var client = await db.Clients.Include(x => x.Contacts).SingleOrDefaultAsync(x => x.ExternalId == master.Id, cancellationToken);
                client ??= await FindExistingClientAsync(master, db, cancellationToken);
                if (client is null)
                {
                    client = new Client { ExternalId=master.Id, TaxId=ExternalTaxId(master), BusinessName=master.Name, IsActive=master.IsActive };
                    db.Clients.Add(client);
                }
                else { client.ExternalId=master.Id; client.BusinessName=master.Name; client.TaxId=ExternalTaxId(master); client.IsActive=master.IsActive; }
                foreach (var item in master.Contacts)
                {
                    var contact = client.Contacts.SingleOrDefault(x => x.ExternalId == item.Id) ?? FindExistingContact(client, item);
                    if (contact is null) client.Contacts.Add(new Contact { ExternalId=item.Id, FullName=item.FullName, Position=item.Position, Email=item.Email, Phone=item.Phone, IsActive=item.IsActive });
                    else { contact.ExternalId=item.Id; contact.FullName=item.FullName; contact.Position=item.Position; contact.Email=item.Email; contact.Phone=item.Phone; contact.IsActive=item.IsActive; }
                }
                var activeContactIds=master.Contacts.Select(x=>x.Id).ToHashSet();
                foreach(var contact in client.Contacts.Where(x=>x.ExternalId.HasValue&&!activeContactIds.Contains(x.ExternalId.Value))) contact.IsActive=false;
                if(hasPortfolioSeller) db.ClientPortfolios.Add(new ClientPortfolio { Client=client,SellerId=actor.Id });
            }
            if (actor.Role != UserRole.Seller)
            {
                var activeExternalIds = catalog.Select(x => x.Id).ToHashSet();
                var missingClients = await db.Clients.Where(x => x.ExternalId.HasValue && !activeExternalIds.Contains(x.ExternalId.Value)).ToListAsync(cancellationToken);
                foreach (var client in missingClients) client.IsActive = false;
            }
            await db.SaveChangesAsync(cancellationToken);
            gate.MarkFresh(cacheKey);
            return true;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is (HttpRequestException or TaskCanceledException or System.Text.Json.JsonException))
        {
            logger.LogWarning(exception, "No fue posible sincronizar el catálogo maestro de Cotizaciones.");
            return false;
        }
        finally { syncLock.Release(); }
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

    public async Task<bool> SynchronizeUsersAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        if (!IsConfigured) return false;
        const string cacheKey = "directory-users";
        var freshness = TimeSpan.FromMinutes(Math.Clamp(options.RefreshMinutes,1,60));
        if (gate.IsFresh(cacheKey,freshness)) return true;
        var syncLock=gate.LockFor(cacheKey);
        await syncLock.WaitAsync(cancellationToken);
        try
        {
            if (gate.IsFresh(cacheKey,freshness)) return true;
            var master=await GetAsync<List<MasterDirectoryUser>>("users",cancellationToken)??[];
            await ApplyUsersAsync(master,db,cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            gate.MarkFresh(cacheKey);
            return true;
        }
        catch(Exception exception) when (!cancellationToken.IsCancellationRequested && exception is (HttpRequestException or TaskCanceledException or System.Text.Json.JsonException))
        {
            logger.LogWarning(exception, "No fue posible sincronizar el directorio de usuarios de Cotizaciones.");
            return false;
        }
        finally { syncLock.Release(); }
    }

    private static async Task ApplyUsersAsync(List<MasterDirectoryUser> master, AppDbContext db, CancellationToken cancellationToken)
    {
        var appUsers=(await db.Users.ToListAsync(cancellationToken)).Where(x=>!string.IsNullOrWhiteSpace(x.Email)).GroupBy(x=>x.Email.Trim().ToLowerInvariant()).ToDictionary(x=>x.Key,x=>x.First());
        var existing=await db.DirectoryUsers.ToDictionaryAsync(x=>x.ExternalId,cancellationToken); var now=DateTimeOffset.UtcNow;
        foreach(var item in master) { if(!existing.TryGetValue(item.Id,out var user)) { user=new DirectoryUser { ExternalId=item.Id,DisplayName=item.DisplayName,Email=item.Email }; db.DirectoryUsers.Add(user); } user.DisplayName=item.DisplayName.Trim(); user.Email=item.Email.Trim().ToLowerInvariant(); user.Phone=item.Phone?.Trim(); user.Role=item.Role; user.AccessRole=item.AccessRole; user.IsActive=item.IsActive; user.SyncedAt=now;
            if(UserRoleMapper.TryMap(item.AccessRole??item.Role,out var mappedRole)) { if(!appUsers.TryGetValue(user.Email,out var appUser)) { appUser=new AppUser { EntraObjectId=$"directory-{item.Id}",Email=user.Email,DisplayName=user.DisplayName,Role=mappedRole,IsActive=item.IsActive }; db.Users.Add(appUser); appUsers[user.Email]=appUser; } else { appUser.DisplayName=user.DisplayName;appUser.Role=mappedRole;appUser.IsActive=item.IsActive; } user.AppUser=appUser; }
        }
        var activeIds=master.Select(x=>x.Id).ToHashSet(); foreach(var user in existing.Values.Where(x=>!activeIds.Contains(x.ExternalId))) { user.IsActive=false; user.SyncedAt=now; }
    }

    private static async Task ApplyClientsAsync(List<MasterCatalogClient> catalog, AppDbContext db, CancellationToken cancellationToken)
    {
        foreach(var master in catalog) { var client=await db.Clients.Include(x=>x.Contacts).SingleOrDefaultAsync(x=>x.ExternalId==master.Id,cancellationToken) ?? await FindExistingClientAsync(master,db,cancellationToken); if(client is null) { client=new Client { ExternalId=master.Id,TaxId=ExternalTaxId(master),BusinessName=master.Name,IsActive=master.IsActive }; db.Clients.Add(client); } else { client.ExternalId=master.Id; client.BusinessName=master.Name; client.TaxId=ExternalTaxId(master); client.IsActive=master.IsActive; } foreach(var item in master.Contacts) { var contact=client.Contacts.SingleOrDefault(x=>x.ExternalId==item.Id)??FindExistingContact(client,item); if(contact is null) client.Contacts.Add(new Contact { ExternalId=item.Id,FullName=item.FullName,Position=item.Position,Email=item.Email,Phone=item.Phone,IsActive=item.IsActive }); else { contact.ExternalId=item.Id; contact.FullName=item.FullName; contact.Position=item.Position; contact.Email=item.Email; contact.Phone=item.Phone; contact.IsActive=item.IsActive; } } var activeContactIds=master.Contacts.Select(x=>x.Id).ToHashSet(); foreach(var contact in client.Contacts.Where(x=>x.ExternalId.HasValue&&!activeContactIds.Contains(x.ExternalId.Value))) contact.IsActive=false; }
        var activeExternalIds=catalog.Select(x=>x.Id).ToHashSet(); foreach(var client in await db.Clients.Where(x=>x.ExternalId.HasValue&&!activeExternalIds.Contains(x.ExternalId.Value)).ToListAsync(cancellationToken)) client.IsActive=false;
        await db.SaveChangesAsync(cancellationToken);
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
    private static string ExternalTaxId(MasterCatalogClient client)=>string.IsNullOrWhiteSpace(client.TaxId)?$"EXT-{client.Id}":client.TaxId.Trim();
    private static async Task<Client?> FindExistingClientAsync(MasterCatalogClient master, AppDbContext db, CancellationToken cancellationToken)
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

public sealed record QuotePortalProblem(string? Code,string? Detail,int Status);
public sealed class QuotePortalRequestException(int statusCode,string? code,string? detail):Exception(detail)
{
    public int StatusCode { get; }=statusCode;
    public string? Code { get; }=code;
}
