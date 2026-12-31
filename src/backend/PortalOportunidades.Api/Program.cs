using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Identity.Web;
using System.Security.Claims;
using static PortalOportunidades.Api.Domain.UserRole;
using System.Text.Json.Serialization;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Errors;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;
using PortalOportunidades.Api.Contracts;
using Microsoft.AspNetCore.Http.Features;
using System.Text.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails(options => options.CustomizeProblemDetails = context =>
{
    var (code, title) = context.ProblemDetails.Status switch
    {
        StatusCodes.Status400BadRequest => ("bad_request", "La solicitud no es válida."),
        StatusCodes.Status401Unauthorized => ("unauthorized", "Debes iniciar sesión para continuar."),
        StatusCodes.Status403Forbidden => ("forbidden", "No tienes permiso para realizar esta acción."),
        StatusCodes.Status404NotFound => ("not_found", "No se encontró el recurso solicitado."),
        StatusCodes.Status409Conflict => ("conflict", "La solicitud entra en conflicto con el estado actual."),
        _ => ("internal_error", "Ocurrió un error interno al procesar la solicitud.")
    };
    context.ProblemDetails.Title ??= title;
    if (!context.ProblemDetails.Extensions.ContainsKey("code"))
        context.ProblemDetails.Extensions["code"] = code;
});
builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles);
var developmentAuth = builder.Environment.IsDevelopment() && builder.Configuration["Authentication:Mode"] == "Development";
if (developmentAuth)
    builder.Services.AddAuthentication(DevelopmentAuthHandler.AuthenticationScheme)
        .AddScheme<AuthenticationSchemeOptions, DevelopmentAuthHandler>(DevelopmentAuthHandler.AuthenticationScheme, null)
        .AddCookie("PortalSession", ConfigurePortalCookie);
else
{
    var authentication=builder.Services.AddAuthentication(options=>
    {
        options.DefaultScheme="PortalAuthentication";
        options.DefaultChallengeScheme="PortalAuthentication";
    });
    authentication.AddPolicyScheme("PortalAuthentication",null,options=>options.ForwardDefaultSelector=context=>
        context.Request.Headers.Authorization.ToString().StartsWith("Bearer ",StringComparison.OrdinalIgnoreCase)?"Bearer":"PortalSession");
    authentication.AddCookie("PortalSession",ConfigurePortalCookie);
    authentication.AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"),jwtBearerScheme:"Bearer");
}
builder.Services.AddAuthorization();
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<ICurrentActorAccessor, CurrentActorAccessor>();
builder.Services.AddScoped<EventRecorder>();
builder.Services.AddScoped<AuditRecorder>();
builder.Services.AddScoped<IdempotencyService>();
builder.Services.AddScoped<VisitDetailQuery>();
builder.Services.AddScoped<VisitTaskService>();
builder.Services.AddScoped<VisitInteractionService>();
builder.Services.AddScoped<VisitReportService>();
builder.Services.AddScoped<VisitAttachmentService>();
builder.Services.AddScoped<VisitDeadlineProcessor>();
builder.Services.AddScoped<OpportunityFollowUpProcessor>();
builder.Services.AddScoped<IntegrationOutboxProcessor>();
builder.Services.AddScoped<QuoteStatusSynchronizer>();
builder.Services.AddScoped<QuoteStatusReconciliationProcessor>();
builder.Services.AddScoped<IQuoteTransferFileBuilder,QuoteTransferFileBuilder>();
builder.Services.AddScoped<VisitClosureService>();
builder.Services.AddHostedService<VisitDeadlineWorker>();
builder.Services.AddHostedService<OpportunityFollowUpWorker>();
builder.Services.AddHostedService<IntegrationOutboxWorker>();
builder.Services.AddHostedService<DirectorySyncWorker>();
builder.Services.AddHostedService<QuoteStatusReconciliationWorker>();
builder.Services.Configure<AttachmentStorageOptions>(builder.Configuration.GetSection("AttachmentStorage"));
builder.Services.Configure<FormOptions>(options => options.MultipartBodyLengthLimit = 11 * 1024 * 1024);
builder.Services.Configure<QuotesPortalOptions>(builder.Configuration.GetSection("QuotesPortal"));
builder.Services.Configure<QuoteStatusWebhookOptions>(builder.Configuration.GetSection("QuoteStatusWebhook"));
builder.Services.AddSingleton<QuotesPortalSyncGate>();
builder.Services.AddHttpClient<QuotesPortalCatalog>(client => client.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build();
if (builder.Configuration.GetValue<bool>("Database:ApplyMigrations"))
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}
if (developmentAuth)
{
    using var scope = app.Services.CreateScope();
    await EnsureDevelopmentActorsAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>());
}
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.UseWhen(context => context.Request.Path.StartsWithSegments("/api"), api =>
{
    api.UseExceptionHandler(errorApp => errorApp.Run(async context =>
    {
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await ApiProblem.Create(StatusCodes.Status500InternalServerError, "internal_error", "Ocurrió un error interno al procesar la solicitud.").ExecuteAsync(context);
    }));
    api.UseStatusCodePages(async context =>
    {
        var (code, title) = context.HttpContext.Response.StatusCode switch
        {
            StatusCodes.Status400BadRequest => ("bad_request", "La solicitud no es válida."),
            StatusCodes.Status401Unauthorized => ("unauthorized", "Debes iniciar sesión para continuar."),
            StatusCodes.Status403Forbidden => ("forbidden", "No tienes permiso para realizar esta acción."),
            StatusCodes.Status404NotFound => ("not_found", "No se encontró el recurso solicitado."),
            StatusCodes.Status409Conflict => ("conflict", "La solicitud entra en conflicto con el estado actual."),
            _ => ("request_failed", "No fue posible completar la solicitud.")
        };
        await ApiProblem.Create(context.HttpContext.Response.StatusCode, code, title).ExecuteAsync(context.HttpContext);
    });
});
app.UseCors();
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/api/health", () => Results.Ok(new { status = "ok", service = "PortalOportunidades.Api" }));
app.MapPost("/api/integration/v1/quote-status-events", async (
    HttpRequest httpRequest,
    QuoteStatusSynchronizer synchronizer,
    IOptions<QuoteStatusWebhookOptions> configuration,
    CancellationToken cancellationToken) =>
{
    var options = configuration.Value;
    if (string.IsNullOrWhiteSpace(options.Secret))
        return ApiProblem.Create(503,"webhook_not_configured","La recepción de estados no está configurada.");
    if (!long.TryParse(httpRequest.Headers["X-Webhook-Timestamp"],out var unixTime) ||
        unixTime < DateTimeOffset.MinValue.ToUnixTimeSeconds() || unixTime > DateTimeOffset.MaxValue.ToUnixTimeSeconds())
        return ApiProblem.Create(401,"invalid_webhook_timestamp","La marca temporal del webhook no es válida.");
    var sentAt = DateTimeOffset.FromUnixTimeSeconds(unixTime);
    if (Math.Abs((DateTimeOffset.UtcNow-sentAt).TotalMinutes)>options.MaxAgeMinutes)
        return ApiProblem.Create(401,"expired_webhook","El webhook está fuera de la ventana temporal permitida.");
    const int maxBodyBytes = 64 * 1024;
    IResult TooLarge() => ApiProblem.Create(413, "webhook_payload_too_large", "El evento supera el máximo de 64 KiB.");
    if (httpRequest.ContentLength > maxBodyBytes) return TooLarge();
    var bytes = new byte[maxBodyBytes + 1];
    var count = await httpRequest.Body.ReadAtLeastAsync(bytes, bytes.Length, throwOnEndOfStream: false, cancellationToken);
    if (count > maxBodyBytes) return TooLarge();
    using var reader = new StreamReader(new MemoryStream(bytes, 0, count), Encoding.UTF8);
    var body = await reader.ReadToEndAsync(cancellationToken);
    var expected = HMACSHA256.HashData(Encoding.UTF8.GetBytes(options.Secret),Encoding.UTF8.GetBytes(body));
    byte[] supplied;
    try { supplied=Convert.FromHexString(httpRequest.Headers["X-Webhook-Signature"].ToString()); }
    catch (FormatException) { return ApiProblem.Create(401,"invalid_webhook_signature","La firma del webhook no es válida."); }
    if (supplied.Length!=expected.Length || !CryptographicOperations.FixedTimeEquals(supplied,expected))
        return ApiProblem.Create(401,"invalid_webhook_signature","La firma del webhook no es válida.");
    QuoteStatusEvent? payload;
    try { payload=JsonSerializer.Deserialize<QuoteStatusEvent>(body,new JsonSerializerOptions { PropertyNameCaseInsensitive=true }); }
    catch (JsonException) { return ApiProblem.Create(400,"invalid_webhook_payload","El contenido del webhook no es válido."); }
    if (payload is null || payload.ContractVersion!="1.0" || payload.EventType!="quote.status.changed" || string.IsNullOrWhiteSpace(payload.EventId))
        return ApiProblem.Create(400,"invalid_webhook_payload","El contrato del webhook no es válido.");
    try
    {
        var result=await synchronizer.ApplyAsync(payload,QuoteStatusSource.Webhook,cancellationToken);
        return Results.Ok(new { applied=result.Applied, duplicate=result.Duplicate, ignored=result.Ignored });
    }
    catch (KeyNotFoundException) { return ApiProblem.Create(404,"quote_correlation_not_found","No existe una oportunidad para la solicitud recibida."); }
    catch (ArgumentException error) { return ApiProblem.Create(400,"invalid_webhook_payload",error.Message); }
});
app.MapPost("/api/auth/login", async (ManualLogin request,HttpContext http,AppDbContext db,QuotesPortalCatalog quotes) =>
{
    if(!http.Request.Headers.TryGetValue("X-Requested-With",out var requestedWith)||requestedWith!="PortalOportunidades")
        return ApiProblem.Create(400,"invalid_request","La solicitud no es válida.");
    var email=request.Email?.Trim().ToLowerInvariant()??"";
    if(email.Length is < 3 or > 254||string.IsNullOrEmpty(request.Password))
        return ApiProblem.Create(401,"invalid_credentials","Correo o contraseña incorrectos.");
    try
    {
        var authenticated=await quotes.AuthenticateAsync(email,request.Password,http.RequestAborted);
        if(!UserRoleMapper.TryMap(authenticated.AccessRole,out var mappedRole))
            return ApiProblem.Create(403,"role_not_allowed","Tu cuenta no tiene un rol habilitado para este portal.");
        var normalizedEmail=authenticated.Email.Trim().ToLowerInvariant();
        var user=await db.Users.SingleOrDefaultAsync(x=>x.Email.ToLower()==normalizedEmail,http.RequestAborted);
        if(user is null)
        {
            user=new AppUser { EntraObjectId=$"quotes-{authenticated.UserId}",Email=normalizedEmail,DisplayName=authenticated.DisplayName,Role=mappedRole,IsActive=true };
            db.Users.Add(user);
        }
        else
        {
            if(!user.IsActive)return ApiProblem.Create(403,"inactive_user","Tu cuenta no está habilitada en este portal.");
            user.DisplayName=authenticated.DisplayName;
            user.Role=mappedRole;
        }
        await db.SaveChangesAsync(http.RequestAborted);
        var claims=new[] { new Claim(ClaimTypes.NameIdentifier,user.Id.ToString()),new Claim(ClaimTypes.Email,user.Email),new Claim(ClaimTypes.Name,user.DisplayName),new Claim(ClaimTypes.Role,user.Role.ToString()) };
        await http.SignInAsync("PortalSession",new ClaimsPrincipal(new ClaimsIdentity(claims,"PortalSession")));
        return Results.Ok(new { id=user.Id,name=user.DisplayName,roles=new[]{user.Role.ToString()} });
    }
    catch(QuotePortalRequestException exception) when(exception.StatusCode is 401 or 403 or 429)
    {
        var message=exception.Code=="password_change_required"?"Debes cambiar tu contraseña inicial en el Portal de Cotizaciones.":exception.StatusCode==429?"Demasiados intentos. Inténtalo más tarde.":"Correo o contraseña incorrectos.";
        return ApiProblem.Create(exception.StatusCode,exception.Code??"invalid_credentials",message);
    }
});
app.MapPost("/api/auth/change-initial-password",async(InitialPasswordChange request,HttpContext http,AppDbContext db,QuotesPortalCatalog quotes)=>
{
    if(!http.Request.Headers.TryGetValue("X-Requested-With",out var requestedWith)||requestedWith!="PortalOportunidades")
        return ApiProblem.Create(400,"invalid_request","La solicitud no es válida.");
    try
    {
        var authenticated=await quotes.ChangeInitialPasswordAsync(request.Email.Trim().ToLowerInvariant(),request.CurrentPassword,request.NewPassword,request.Confirmation,http.RequestAborted);
        if(!UserRoleMapper.TryMap(authenticated.AccessRole,out var mappedRole))
            return ApiProblem.Create(403,"role_not_allowed","Tu cuenta no tiene un rol habilitado para este portal.");
        var normalizedEmail=authenticated.Email.Trim().ToLowerInvariant();
        var user=await db.Users.SingleOrDefaultAsync(x=>x.Email.ToLower()==normalizedEmail,http.RequestAborted);
        if(user is null)
        {
            user=new AppUser { EntraObjectId=$"quotes-{authenticated.UserId}",Email=normalizedEmail,DisplayName=authenticated.DisplayName,Role=mappedRole,IsActive=true };
            db.Users.Add(user);
        }
        else
        {
            if(!user.IsActive)return ApiProblem.Create(403,"inactive_user","Tu cuenta no está habilitada en este portal.");
            user.DisplayName=authenticated.DisplayName;user.Role=mappedRole;
        }
        await db.SaveChangesAsync(http.RequestAborted);
        var claims=new[] { new Claim(ClaimTypes.NameIdentifier,user.Id.ToString()),new Claim(ClaimTypes.Email,user.Email),new Claim(ClaimTypes.Name,user.DisplayName),new Claim(ClaimTypes.Role,user.Role.ToString()) };
        await http.SignInAsync("PortalSession",new ClaimsPrincipal(new ClaimsIdentity(claims,"PortalSession")));
        return Results.Ok(new { id=user.Id,name=user.DisplayName,roles=new[]{user.Role.ToString()} });
    }
    catch(QuotePortalRequestException exception) when(exception.StatusCode is 400 or 401 or 409 or 429)
    {
        return ApiProblem.Create(exception.StatusCode,exception.Code??"password_change_failed",string.IsNullOrWhiteSpace(exception.Message)?"No fue posible cambiar la contraseña.":exception.Message);
    }
});
app.MapPost("/api/auth/logout",async(HttpContext http)=>{await http.SignOutAsync("PortalSession");return Results.NoContent();});
var secured = app.MapGroup("/api").RequireActiveActor();
secured.MapActionPlans();
secured.MapActionImports();
secured.MapGet("/planes/seguimiento",ActionReviewService.Dashboard).AllowRoles(CommercialManager,Board,Administrator);
secured.MapPost("/tareas/planes/{id:long}/revision",ActionReviewService.Decide).AllowRoles(CommercialManager,Administrator);
secured.MapGet("/inicio", HomeQuery.Get);
secured.MapGet("/tareas", TaskListQuery.Get);
secured.MapGet("/tareas/planes/{id:long}", AssignmentTasks.Detail).AllowRoles(Seller,CommercialManager,Board,Administrator);
secured.MapPost("/tareas/planes/{id:long}", AssignmentTasks.Save).AllowRoles(Seller);
secured.MapGet("/me", IResult (HttpContext http) => {
    var actor = http.Actor();
    return Results.Ok(new { id = actor.Id, name = actor.DisplayName, roles = new[] { actor.Role.ToString() } });
});
secured.MapGet("/actores/vendedores", async (AppDbContext db) => Results.Ok(await db.Users.AsNoTracking()
    .Where(x => x.IsActive && !x.Email.EndsWith("@local"))
    .OrderBy(x => x.DisplayName)
    .Select(x => new { x.Id, x.DisplayName })
    .ToListAsync())).AllowRoles(CommercialManager, Administrator, Board);
var directory=secured.MapGroup("/directorio").AllowRoles(Seller,CommercialManager,Administrator,Board);
directory.MapGet("/usuarios",async(AppDbContext db,HttpContext http)=>{
    return Results.Ok(await db.DirectoryUsers.AsNoTracking().Where(x=>x.IsActive).OrderBy(x=>x.DisplayName).Select(x=>new { id=x.Id,externalId=x.ExternalId,displayName=x.DisplayName,email=x.Email,phone=x.Phone,role=x.AccessRole??x.Role }).ToListAsync(http.RequestAborted));
});
var notifications = secured.MapGroup("/notificaciones");
notifications.MapGet("/", async (HttpContext http, AppDbContext db) =>
    Results.Ok(await RecipientNotifications(db, http.Actor()).AsNoTracking().OrderByDescending(x => x.CreatedAt).Take(50).ToListAsync()));
notifications.MapPost("/{id:long}/leer", async (long id, HttpContext http, AppDbContext db) => {
    var item = await RecipientNotifications(db, http.Actor()).SingleOrDefaultAsync(x => x.Id == id);
    if (item is null) return Results.NotFound();
    item.ReadAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync();
    return Results.NoContent();
});

var clients = secured.MapGroup("/clientes").AllowRoles(Seller, CommercialManager, Administrator, Board);
clients.MapGet("/", async (HttpContext http, AppDbContext db, string? search, long? responsibleId) => {
    var actor = http.Actor();
    var query = db.Clients.AsNoTracking().Include(x => x.Contacts).AsQueryable();
    var effectiveUserId = actor.Role == Seller ? actor.Id : responsibleId;
    if(effectiveUserId.HasValue)
    {
        var responsible=await db.Users.Where(x=>x.Id==effectiveUserId&&x.IsActive).Select(x=>new{x.Id,x.Email,x.Role}).SingleOrDefaultAsync();
        if(responsible is null)query=query.Where(_=>false);
        else if(responsible.Role==Seller&&!responsible.Email.EndsWith("@local"))query=query.Where(x=>x.ExternalId==null||db.ClientPortfolios.Any(p=>p.ClientId==x.Id&&p.SellerId==responsible.Id));
    }
    if (!string.IsNullOrWhiteSpace(search)) query = query.Where(x => x.BusinessName.ToLower().Contains(search.ToLower()) || x.TaxId.Contains(search));
    return await query.OrderBy(x => x.BusinessName).ToListAsync();
});
clients.MapGet("/{id:long}", async (long id, HttpContext http, AppDbContext db) => {
    var actor = http.Actor();
    if (actor.Role == Seller && !await CanUseClientAsync(id, actor, db)) return Results.NotFound();
    var client = await db.Clients.AsNoTracking().Include(x => x.Contacts).SingleOrDefaultAsync(x => x.Id == id);
    return client is null ? Results.NotFound() : Results.Ok(client);
});
clients.MapPost("/", async (ClientRequest request, AppDbContext db) => {
    var errors = ValidateClient(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    if (await db.Clients.AnyAsync(x => x.TaxId == request.TaxId.Trim())) return ClientTaxIdConflict();
    var client = new Client { TaxId = request.TaxId.Trim(), BusinessName = request.BusinessName.Trim(), TradeName = request.TradeName?.Trim(), Industry = request.Industry?.Trim(), Address = request.Address?.Trim(), OwnerSellerId = request.OwnerSellerId };
    db.Clients.Add(client); if (!await SaveClient(db)) return ClientTaxIdConflict(); return Results.Created($"/api/clientes/{client.Id}", client);
}).AllowRoles(Seller, CommercialManager, Administrator);
clients.MapPut("/{id:long}", async (long id, ClientRequest request, AppDbContext db) => {
    var errors = ValidateClient(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var client = await db.Clients.FindAsync(id); if (client is null) return Results.NotFound();
    if (await db.Clients.AnyAsync(x => x.Id != id && x.TaxId == request.TaxId.Trim())) return ClientTaxIdConflict();
    client.TaxId = request.TaxId.Trim(); client.BusinessName = request.BusinessName.Trim(); client.TradeName = request.TradeName?.Trim(); client.Industry = request.Industry?.Trim(); client.Address = request.Address?.Trim(); client.OwnerSellerId = request.OwnerSellerId;
    if (!await SaveClient(db)) return ClientTaxIdConflict(); return Results.Ok(client);
}).AllowRoles(Seller, CommercialManager, Administrator);
clients.MapDelete("/{id:long}", async (long id, AppDbContext db) => {
    var client = await db.Clients.FindAsync(id); if (client is null) return Results.NotFound();
    client.IsActive = false; await db.SaveChangesAsync(); return Results.NoContent();
}).AllowRoles(Seller, CommercialManager, Administrator);
clients.MapPost("/{clientId:long}/contactos", async (long clientId, ContactRequest request, HttpContext http, AppDbContext db, QuotesPortalCatalog catalog) => {
    var actor = http.Actor();
    var client = await db.Clients.SingleOrDefaultAsync(x => x.Id == clientId); if (client is null) return Results.NotFound();
    if (actor.Role == Seller && !await CanUseClientAsync(clientId, actor, db)) return Results.NotFound();
    var errors = ValidateContact(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    MasterContact? master = null;
    if (client.ExternalId.HasValue)
    {
        try { master = await catalog.CreateContactAsync(client.ExternalId.Value, new MasterContactInput(request.FullName.Trim(), request.Position?.Trim(), request.Email?.Trim(), request.Phone?.Trim()), http.RequestAborted); }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException) { return ApiProblem.Create(StatusCodes.Status503ServiceUnavailable, "quotes_portal_unavailable", "No fue posible guardar el contacto en el portal de cotizaciones."); }
    }
    var contact = new Contact { ClientId = clientId, ExternalId=master?.Id, FullName = master?.FullName ?? request.FullName.Trim(), Position = master?.Position ?? request.Position?.Trim(), Email = master?.Email ?? request.Email?.Trim(), Phone = master?.Phone ?? request.Phone?.Trim() };
    db.Contacts.Add(contact); await db.SaveChangesAsync();
    return Results.Created($"/api/clientes/{clientId}/contactos/{contact.Id}", contact);
}).AllowRoles(Seller, CommercialManager, Administrator);
clients.MapPut("/{clientId:long}/contactos/{id:long}", async (long clientId, long id, ContactRequest request, AppDbContext db) => {
    var errors = ValidateContact(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var contact = await db.Contacts.SingleOrDefaultAsync(x => x.Id == id && x.ClientId == clientId); if (contact is null) return Results.NotFound();
    contact.FullName = request.FullName.Trim(); contact.Position = request.Position?.Trim(); contact.Email = request.Email?.Trim(); contact.Phone = request.Phone?.Trim();
    await db.SaveChangesAsync(); return Results.Ok(contact);
}).AllowRoles(Seller, CommercialManager, Administrator);
clients.MapDelete("/{clientId:long}/contactos/{id:long}", async (long clientId, long id, AppDbContext db) => {
    var contact = await db.Contacts.SingleOrDefaultAsync(x => x.Id == id && x.ClientId == clientId); if (contact is null) return Results.NotFound();
    contact.IsActive = false; await db.SaveChangesAsync(); return Results.NoContent();
}).AllowRoles(Seller, CommercialManager, Administrator);

var visits = secured.MapGroup("/visitas").AllowRoles(Seller, CommercialManager, Administrator, Board);
visits.MapGet("/", async (HttpContext http, AppDbContext db, VisitStatus? status, bool? calendar, long? clientId) => {
    var actor = http.Actor();
    var query=db.Visits.AsNoTracking().ScopeToActor(actor).Include(v=>v.PlanLinks).Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Tasks).Include(x=>x.Attendees).AsQueryable();
    if(status.HasValue)query=query.Where(x=>x.Status==status.Value);
    if (clientId.HasValue) query = query.Where(v => v.ClientId == clientId.Value);
    if (calendar == true)
    {
        var entries = await query.OrderBy(v => v.StartsAt).ThenBy(v => v.Id)
            .Select(v => new {
                v.Id, v.Status, v.StartsAt, v.EndsAt, v.ClientId, v.ContactId,
                v.Location, v.Objective, v.PlannedActivities, v.SellerId,
                Client = new { v.Client!.Id, v.Client.BusinessName, v.Client.TradeName },
                IsAttendee = actor.Role == Seller && v.SellerId != actor.Id,
                SellerName = db.Users.Where(u => u.Id == v.SellerId)
                    .Select(u => u.DisplayName).FirstOrDefault()
            }).ToListAsync(http.RequestAborted);
        return Results.Ok(entries);
    }
    return Results.Ok(await query.OrderBy(x=>x.StartsAt).ToListAsync());
});
visits.MapGet("/acciones",async(long clientId,long? sellerId,HttpContext http,AppDbContext db)=>{
    var actor=http.Actor();
    var owner=actor.Role==Seller?actor.Id:sellerId.GetValueOrDefault();
    if(owner<=0 || !await CanSellerUseClientAsync(clientId,owner,db))return Results.NotFound();
    return Results.Ok(await VisitActions.Options(db,owner,clientId));
}).AllowRoles(Seller,Board,CommercialManager,Administrator);
visits.MapGet("/{id:long}", async (long id, HttpContext http, VisitDetailQuery query) => {
    var visit = await query.GetAsync(id, http.Actor(), http.RequestAborted);
    return visit is null ? Results.NotFound() : Results.Ok(visit);
});
visits.MapPost("/{id:long}/iniciar",async(long id,HttpContext http,AppDbContext db,VisitDetailQuery query)=>{
    var actor=http.Actor();
    var visit=await db.Visits.SingleOrDefaultAsync(x=>x.Id==id,http.RequestAborted);
    if(visit is null||actor.Role!=Seller||visit.SellerId!=actor.Id)return Results.NotFound();
    if(visit.Status==VisitStatus.InExecution)return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
    if(visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation))return ApiProblem.Create(409,"visit_not_startable","La visita no se puede iniciar en su estado actual.");
    var now=DateTimeOffset.UtcNow;
    if(now<visit.StartsAt)return ApiProblem.Create(409,"visit_too_early","La visita podrá iniciarse desde su hora programada.");
    if(now>=visit.EndsAt)return ApiProblem.Create(409,"visit_time_ended","El horario terminó. Actualiza para completar el informe pendiente.");
    visit.Status=VisitStatus.InExecution;
    db.AuditLogs.Add(new AuditLog { ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,Action="visit.execution_started",EntityType="Visit",EntityId=visit.Id.ToString(),VisitId=visit.Id,Details="El vendedor inició la visita.",CreatedAt=now });
    await db.SaveChangesAsync(http.RequestAborted);
    return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
});
visits.MapPost("/{id:long}/finalizar",async(long id,HttpContext http,AppDbContext db,VisitDetailQuery query)=>{
    var actor=http.Actor();
    var visit=await db.Visits.SingleOrDefaultAsync(x=>x.Id==id,http.RequestAborted);
    if(visit is null||actor.Role!=Seller||visit.SellerId!=actor.Id)return Results.NotFound();
    if(visit.Status==VisitStatus.ReportPending)return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
    if(visit.Status!=VisitStatus.InExecution)return ApiProblem.Create(409,"visit_not_finishable","Primero debes iniciar la visita.");
    var now=DateTimeOffset.UtcNow;visit.Status=VisitStatus.ReportPending;
    db.AuditLogs.Add(new AuditLog { ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,Action="visit.execution_finished",EntityType="Visit",EntityId=visit.Id.ToString(),VisitId=visit.Id,Details="El vendedor finalizó la visita y debe completar el informe.",CreatedAt=now });
    await db.SaveChangesAsync(http.RequestAborted);
    return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
});
visits.MapPost("/{id:long}/anular",async(long id,DecisionRequest request,HttpContext http,AppDbContext db,VisitDetailQuery query)=>{
    var actor=http.Actor();
    var visit=await db.Visits.SingleOrDefaultAsync(x=>x.Id==id,http.RequestAborted);
    if(visit is null||actor.Role!=Seller||visit.SellerId!=actor.Id)return Results.NotFound();
    var reason=request.Reason?.Trim();
    if(string.IsNullOrWhiteSpace(reason)||reason.Length>2000)
        return Results.ValidationProblem(new Dictionary<string,string[]> { ["reason"]=["Explica por qué se suspendió la visita (máximo 2000 caracteres)."] });
    if(visit.Status==VisitStatus.Cancelled)return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
    if(visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution) &&
        !await IsMissedVisit(db,visit,http.RequestAborted))
        return ApiProblem.Create(409,"visit_not_cancellable","La visita no se puede anular en su estado actual.");
    var now=DateTimeOffset.UtcNow;
    visit.Status=VisitStatus.Cancelled;
    visit.DecisionNote=reason;
    visit.DecidedAt=now;
    db.VisitComments.Add(new VisitComment { VisitId=id, AuthorUserId=actor.Id, Text=reason, CreatedAt=now });
    db.AuditLogs.Add(new AuditLog { ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,Action="Visita anulada",EntityType="Visit",EntityId=visit.Id.ToString(),VisitId=visit.Id,Details=$"Motivo: {reason}",CreatedAt=now });
    try { await db.SaveChangesAsync(http.RequestAborted); }
    catch (DbUpdateConcurrencyException) { return ApiProblem.Create(409,"visit_changed","La visita cambió. Actualiza el detalle."); }
    return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
});
visits.MapPost("/{id:long}/reagendar",async(long id, RescheduleVisitRequest request,HttpContext http,AppDbContext db,VisitDetailQuery query,EventRecorder events)=>{
    var actor = http.Actor();
    var visit = await db.Visits.SingleOrDefaultAsync(x=>x.Id==id,http.RequestAborted);
    if (visit is null || actor.Role != Seller || visit.SellerId != actor.Id) return Results.NotFound();
    if (!await IsMissedVisit(db,visit,http.RequestAborted))
        return ApiProblem.Create(409,"visit_not_reschedulable","Solo puedes reagendar una visita vencida sin inicio ni informe registrados.");
    var now = DateTimeOffset.UtcNow;
    if (request.StartsAt <= now || request.EndsAt <= request.StartsAt)
        return Results.ValidationProblem(new Dictionary<string,string[]> {
            ["startsAt"] = ["Selecciona un horario futuro y un término posterior al inicio."]
        });
    var previousStart = visit.StartsAt;
    var previousEnd = visit.EndsAt;
    visit.StartsAt = request.StartsAt.ToUniversalTime();
    visit.EndsAt = request.EndsAt.ToUniversalTime();
    visit.Status = VisitStatus.PendingApproval;
    visit.SubmittedAt = now;
    visit.ApprovedAt = null;
    visit.ApprovedById = null;
    visit.DecidedAt = null;
    visit.DecisionNote = null;
    events.Record(actor,"visit.rescheduled","Visit",id,"Visita reagendada",
        $"El vendedor cambió el horario de {previousStart:dd/MM/yyyy HH:mm zzz}–{previousEnd:HH:mm zzz} " +
        $"a {request.StartsAt:dd/MM/yyyy HH:mm zzz}–{request.EndsAt:HH:mm zzz} y lo envió para aprobación.","CommercialManager");
    try { await db.SaveChangesAsync(http.RequestAborted); }
    catch (DbUpdateConcurrencyException) { return ApiProblem.Create(409,"visit_changed","La visita cambió. Actualiza el detalle."); }
    return Results.Ok(await query.GetAsync(id,actor,http.RequestAborted));
});
visits.MapPost("/{visitId:long}/asistentes",async(long visitId,DirectoryAttendeeRequest request,HttpContext http,AppDbContext db,EventRecorder events)=>{
    var actor=http.Actor(); var visit=await db.Visits.Include(x=>x.Attendees).SingleOrDefaultAsync(x=>x.Id==visitId);
    if(visit is null||actor.Role!=Seller||visit.SellerId!=actor.Id)return Results.NotFound();
    if(visit.Status is VisitStatus.Closed or VisitStatus.Cancelled or VisitStatus.Rejected)return ApiProblem.Create(409,"visit_attendees_locked","La lista de asistentes ya no puede modificarse.");
    var user=await db.DirectoryUsers.SingleOrDefaultAsync(x=>x.Id==request.DirectoryUserId&&x.IsActive); if(user is null)return Results.ValidationProblem(new Dictionary<string,string[]>{{"directoryUserId",["Selecciona un asistente activo."]}});
    if(visit.Attendees.Any(x=>x.DirectoryUserId==user.Id))return Results.Ok(new { id=user.Id,user.DisplayName,user.Email,user.Phone,role=user.AccessRole??user.Role });
    visit.Attendees.Add(new VisitAttendee { DirectoryUserId=user.Id,AddedById=actor.Id });
    if(user.AppUserId.HasValue)
        events.Record(actor,"visit.attendee_added","Visit",visit.Id,"Te agregaron a una visita",$"Fuiste agregado como asistente a la visita #{visit.Id}.",recipientUserId:user.AppUserId,sendEmail:true);
    await db.SaveChangesAsync(); return Results.Created($"/api/visitas/{visit.Id}/asistentes/{user.Id}",new { id=user.Id,user.DisplayName,user.Email,user.Phone,role=user.AccessRole??user.Role });
});
visits.MapDelete("/{visitId:long}/asistentes/{directoryUserId:long}",async(long visitId,long directoryUserId,HttpContext http,AppDbContext db)=>{
    var actor=http.Actor(); var visit=await db.Visits.SingleOrDefaultAsync(x=>x.Id==visitId);
    if(visit is null||actor.Role!=Seller||visit.SellerId!=actor.Id)return Results.NotFound();
    if(visit.Status is VisitStatus.Closed or VisitStatus.Cancelled or VisitStatus.Rejected)return ApiProblem.Create(409,"visit_attendees_locked","La lista de asistentes ya no puede modificarse.");
    var item=await db.VisitAttendees.SingleOrDefaultAsync(x=>x.VisitId==visitId&&x.DirectoryUserId==directoryUserId); if(item is null)return Results.NoContent();
    db.VisitAttendees.Remove(item); await db.SaveChangesAsync(); return Results.NoContent();
});
visits.MapPost("/{visitId:long}/adjuntos", async (long visitId, HttpContext http, VisitAttachmentService service, IHostApplicationLifetime lifetime) => {
    using var upload = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted, lifetime.ApplicationStopping);
    try
    {
        if (!http.Request.HasFormContentType) return Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["Selecciona un archivo para adjuntar."] });
        var form=await http.Request.ReadFormAsync(upload.Token); var file=form.Files.GetFile("file");
        if(file is null)return Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["Selecciona un archivo para adjuntar."] });
        var result=await service.UploadAsync(visitId,file,form["description"].FirstOrDefault(),http.Actor(),upload.Token);
        return result.Error switch {
            AttachmentError.NotFound=>Results.NotFound(), AttachmentError.Forbidden=>Results.Forbid(),
            AttachmentError.TooEarly=>ApiProblem.Create(409,"visit_not_started","Podrás adjuntar evidencias cuando comience la visita."),
            AttachmentError.VisitNotOperable=>ApiProblem.Create(409,"visit_not_operable","La visita no permite adjuntar archivos en su estado actual."),
            AttachmentError.Empty=>Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["El archivo está vacío."] }),
            AttachmentError.TooLarge=>Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["El archivo supera el máximo de 10 MB."] }),
            AttachmentError.UnsupportedType=>Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["Solo se permiten imágenes JPEG, PNG y documentos PDF."] }),
            AttachmentError.PhotoLimitReached=>Results.ValidationProblem(new Dictionary<string,string[]> { ["file"]=["La visita admite un máximo de 10 fotografías."] }),
            AttachmentError.InvalidDescription=>Results.ValidationProblem(new Dictionary<string,string[]> { ["description"]=["La descripción no puede superar 500 caracteres."] }),
            AttachmentError.StorageFailure=>ApiProblem.Create(503,"attachment_storage_unavailable","No fue posible guardar el archivo. Inténtalo nuevamente."),
            _=>Results.Created($"/api/visitas/{visitId}/adjuntos/{result.Attachment!.Id}",new VisitAttachmentDto(result.Attachment.Id,result.Attachment.OriginalName,result.Attachment.ContentType,result.Attachment.SizeBytes,result.Attachment.Description,new VisitActorDto(http.Actor().Id,http.Actor().DisplayName),result.Attachment.CreatedAt))
        };
    }
    catch (OperationCanceledException) when (lifetime.ApplicationStopping.IsCancellationRequested && !http.RequestAborted.IsCancellationRequested)
    {
        return ApiProblem.Create(503, "service_stopping", "El servicio se está reiniciando. Inténtalo nuevamente.");
    }
}).DisableAntiforgery();
visits.MapGet("/{visitId:long}/adjuntos/{attachmentId:long}",async(long visitId,long attachmentId,HttpContext http,VisitAttachmentService service)=>{
    var result=await service.OpenAsync(visitId,attachmentId,http.Actor(),http.RequestAborted);
    return result.Error switch { AttachmentError.NotFound=>Results.NotFound(), AttachmentError.StorageFailure=>ApiProblem.Create(503,"attachment_storage_unavailable","El archivo no está disponible."), _=>Results.File(result.Path!,result.Attachment!.ContentType,result.Attachment.OriginalName,enableRangeProcessing:true) };
});
visits.MapDelete("/{visitId:long}/adjuntos/{attachmentId:long}",async(long visitId,long attachmentId,HttpContext http,VisitAttachmentService service)=>{
    var result=await service.DeleteAsync(visitId,attachmentId,http.Actor(),http.RequestAborted);
    return result.Error switch { AttachmentError.NotFound=>Results.NotFound(), AttachmentError.Forbidden=>Results.Forbid(), AttachmentError.VisitNotOperable=>ApiProblem.Create(409,"visit_not_operable","La visita ya no permite eliminar evidencias."), _=>Results.NoContent() };
});
visits.MapPost("/{visitId:long}/tareas/{taskId:long}/seguimiento",
    (long visitId, long taskId, TaskFollowUp request, HttpContext http, VisitTaskService service) =>
        service.ScheduleFollowUp(visitId, taskId, request, http.Actor(), http.RequestAborted)).AllowRoles(Seller);
visits.MapPatch("/{visitId:long}/tareas/{taskId:long}/estado", async (long visitId, long taskId, UpdateTaskStatusRequest request, HttpContext http, VisitTaskService service) => {
    var result = await service.UpdateStatusAsync(visitId, taskId, request, http.Actor(), http.RequestAborted);
    return result.Error switch {
        TaskMutationError.NotFound => Results.NotFound(),
        TaskMutationError.Forbidden => Results.Forbid(),
        TaskMutationError.InvalidStatus => Results.ValidationProblem(new Dictionary<string,string[]> { ["status"] = ["Selecciona un estado de tarea válido."] }),
        TaskMutationError.InvalidTransition => Results.ValidationProblem(new Dictionary<string,string[]> { ["status"] = ["Ese cambio no está permitido desde el estado actual. Actualiza el detalle de la visita e inténtalo nuevamente."] }),
        TaskMutationError.VisitNotOperable => ApiProblem.Create(409, "visit_not_operable", "La visita no permite actualizar tareas en su estado actual."),
        TaskMutationError.Conflict => ApiProblem.Create(409, "concurrent_change", "La tarea cambió. Actualiza la vista antes de continuar."),
        _ => Results.Ok(new { result.Task!.Id, status=result.Task.Status.ToString(), result.Task.Version, visitStatus=result.VisitStatus!.Value.ToString() })
    };
});
visits.MapPost("/{visitId:long}/comentarios", async (long visitId, AddCommentRequest request, HttpContext http, VisitInteractionService service) => {
    var key = http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(key)) return Results.ValidationProblem(new Dictionary<string,string[]> { ["Idempotency-Key"] = ["La clave de idempotencia es obligatoria."] });
    return InteractionHttpResult(await service.AddVisitCommentAsync(visitId, request, key, http.Actor(), http.RequestAborted));
});
visits.MapPost("/{visitId:long}/tareas/{taskId:long}/comentarios", async (long visitId, long taskId, AddCommentRequest request, HttpContext http, VisitInteractionService service) => {
    var key = http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(key)) return Results.ValidationProblem(new Dictionary<string,string[]> { ["Idempotency-Key"] = ["La clave de idempotencia es obligatoria."] });
    return InteractionHttpResult(await service.AddTaskCommentAsync(visitId, taskId, request, key, http.Actor(), http.RequestAborted));
});
visits.MapPost("/{visitId:long}/tareas", async (long visitId, AddBoardTaskRequest request, HttpContext http, VisitInteractionService service) => {
    var key = http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(key)) return Results.ValidationProblem(new Dictionary<string,string[]> { ["Idempotency-Key"] = ["La clave de idempotencia es obligatoria."] });
    return InteractionHttpResult(await service.AddBoardTaskAsync(visitId, request, key, http.Actor(), http.RequestAborted));
});
visits.MapPost("/{visitId:long}/tareas-terreno", async (long visitId, AddBoardTaskRequest request, HttpContext http, VisitInteractionService service) => {
    var key=http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if(string.IsNullOrWhiteSpace(key))return Results.ValidationProblem(new Dictionary<string,string[]> { ["Idempotency-Key"]=["La clave de idempotencia es obligatoria."] });
    return InteractionHttpResult(await service.AddFieldTaskAsync(visitId,request,key,http.Actor(),http.RequestAborted));
});
visits.MapPut("/{visitId:long}/informe", async (long visitId, SaveVisitReportRequest request, HttpContext http, VisitReportService service) => {
    var result=await service.SaveAsync(visitId,request,http.Actor(),http.RequestAborted);
    return result.Error switch {
        ReportMutationError.NotFound=>Results.NotFound(),
        ReportMutationError.Forbidden=>Results.Forbid(),
        ReportMutationError.TooEarly=>ApiProblem.Create(409,"report_too_early","El informe se habilita cuando comienza la visita."),
        ReportMutationError.VisitNotOperable=>ApiProblem.Create(409,"visit_not_operable","La visita no permite registrar un informe en su estado actual."),
        ReportMutationError.Invalid=>Results.ValidationProblem(new Dictionary<string,string[]> { ["report"]=["El informe contiene campos demasiado extensos."] }),
        _=>Results.Ok(new { report=result.Report,status=result.VisitStatus!.Value.ToString() })
    };
});
visits.MapPost("/{visitId:long}/cerrar", async (long visitId, CloseVisitRequest request, HttpContext http, VisitClosureService service) => {
    var key=http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if(string.IsNullOrWhiteSpace(key)||key.Trim().Length>200)return Results.ValidationProblem(new Dictionary<string,string[]> { ["Idempotency-Key"]=["La clave de idempotencia es obligatoria y no puede superar 200 caracteres."] });
    var result=await service.CloseAsync(visitId,request,key,http.Actor(),http.RequestAborted);
    return result.Error switch {
        ClosureError.NotFound=>Results.NotFound(),
        ClosureError.Forbidden=>Results.Forbid(),
        ClosureError.Invalid=>Results.ValidationProblem(result.ValidationErrors?.ToDictionary(x=>x.Key,x=>x.Value)??new Dictionary<string,string[]>()),
        ClosureError.InvalidState=>ApiProblem.Create(409,"visit_not_closable","La visita debe estar pendiente de informe para poder cerrarse."),
        ClosureError.Conflict=>ApiProblem.Create(409,"concurrent_change","La visita o sus tareas cambiaron. Actualiza el detalle antes de continuar."),
        _=>Results.Ok(result.Response)
    };
});
var planning = visits.MapGroup("").AllowRoles(Seller, CommercialManager, Administrator, Board);
planning.MapPost("/", async (CreateVisitRequest request, HttpContext http, AppDbContext db, IdempotencyService idempotency) => {
    var actor = http.Actor();
    var errors = new Dictionary<string,string[]>();
    var sellerId = await ResolveSellerId(request, actor, db, errors); if (errors.Count > 0) return Results.ValidationProblem(errors);
    errors = await ValidateVisit(request, sellerId, db); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var visit = new Visit { ClientId = request.ClientId, ContactId = request.ContactId, SellerId = sellerId, CreatedById = actor.Id, StartsAt = request.StartsAt.ToUniversalTime(), EndsAt = request.EndsAt.ToUniversalTime(), Location = request.Location.Trim(), Objective = request.Objective.Trim(), PlannedActivities = request.PlannedActivities.Trim() };
    if(!await VisitActions.SetLinks(db,visit,sellerId,request.ClientId,request.AssignmentIds))
        return Results.ValidationProblem(new Dictionary<string,string[]> { ["assignmentIds"]=["Selecciona acciones pendientes de un mismo plan para este vendedor y cliente."] });
    foreach(var attendeeId in request.AttendeeIds?.Distinct()??[])visit.Attendees.Add(new VisitAttendee { DirectoryUserId=attendeeId,AddedById=actor.Id });
    foreach (var item in request.Tasks) visit.Tasks.Add(new VisitTask { Title = item.Title.Trim(), AssigneeId = sellerId, CreatedById = actor.Id, DueAt = item.DueAt?.ToUniversalTime() });
    var key = http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(key))
    {
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        return Results.Created($"/api/visitas/{visit.Id}", visit);
    }
    if (key.Length > 200) return Results.BadRequest();
    try
    {
        var result = await idempotency.ExecutePersistedAsync(actor.Id, "visit.create", key, request,
            async ct => {
                db.Visits.Add(visit);
                await db.SaveChangesAsync(ct);
                return new IdempotentResource<long>(visit.Id, visit.Id, null);
            }, record => record.ResourceId, http.RequestAborted);
        if (!result.Replayed) return Results.Created($"/api/visitas/{visit.Id}", visit);
        var original = await db.Visits.AsNoTracking().Include(v=>v.PlanLinks).Include(v => v.Tasks).Include(v => v.Attendees)
            .SingleOrDefaultAsync(v => v.Id == result.Value && v.CreatedById == actor.Id);
        if (original is null) return Results.NotFound();
        return Results.Ok(original);
    }
    catch (IdempotencyConflictException)
    {
        return ApiProblem.Create(409, "draft_changed", "Ya se guardó una versión de esta visita. Revisa el borrador en el calendario antes de continuar.");
    }
});
planning.MapPut("/{id:long}", async (long id, CreateVisitRequest request, HttpContext http, AppDbContext db) => {
    var actor = http.Actor();
    var visit = await db.Visits.Include(v=>v.PlanLinks).Include(x => x.Tasks).Include(x=>x.Attendees).SingleOrDefaultAsync(x => x.Id == id); if (visit is null) return Results.NotFound();
    if (!VisitAccess.CanManageDraft(actor, visit)) return Results.NotFound();
    if (visit.Status is not VisitStatus.Draft and not VisitStatus.ChangesRequested) return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_editable", "La visita no se puede editar en su estado actual.");
    var errors = new Dictionary<string,string[]>();
    var sellerId = await ResolveSellerId(request, actor, db, errors); if (errors.Count > 0) return Results.ValidationProblem(errors);
    errors = await ValidateVisit(request, sellerId, db); if (errors.Count > 0) return Results.ValidationProblem(errors);
    if(!await VisitActions.SetLinks(db,visit,sellerId,request.ClientId,request.AssignmentIds))
        return Results.ValidationProblem(new Dictionary<string,string[]> { ["assignmentIds"]=["Selecciona acciones pendientes de un mismo plan para este vendedor y cliente."] });
    visit.ClientId=request.ClientId; visit.ContactId=request.ContactId; visit.SellerId=sellerId; visit.StartsAt=request.StartsAt.ToUniversalTime(); visit.EndsAt=request.EndsAt.ToUniversalTime(); visit.Location=request.Location.Trim(); visit.Objective=request.Objective.Trim(); visit.PlannedActivities=request.PlannedActivities.Trim();
    // A tasks-only edit must also check the visit state during SaveChanges.
    db.Entry(visit).Property(x => x.Objective).IsModified = true;
    db.VisitTasks.RemoveRange(visit.Tasks.Where(x => x.Origin == TaskOrigin.Seller));
    foreach (var item in request.Tasks) visit.Tasks.Add(new VisitTask { Title=item.Title.Trim(), AssigneeId=visit.SellerId, CreatedById=actor.Id, DueAt=item.DueAt?.ToUniversalTime() });
    db.VisitAttendees.RemoveRange(visit.Attendees); foreach(var attendeeId in request.AttendeeIds?.Distinct()??[])visit.Attendees.Add(new VisitAttendee { DirectoryUserId=attendeeId,AddedById=actor.Id });
    await db.SaveChangesAsync(); return Results.Ok(visit);
});
planning.MapDelete("/{id:long}", async (long id, HttpContext http, AppDbContext db) => {
    var actor = http.Actor();
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound();
    if (!VisitAccess.CanManageDraft(actor, visit)) return Results.NotFound();
    if(visit.Status!=VisitStatus.Draft)return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_deletable", "Solo se pueden eliminar visitas en borrador.");
    db.Visits.Remove(visit); await db.SaveChangesAsync(); return Results.NoContent();
});
planning.MapPost("/{id:long}/enviar", async (long id, HttpContext http, AppDbContext db, EventRecorder events) => {
    var actor = http.Actor();
    var visit = await db.Visits.FindAsync(id); if (visit is null) return Results.NotFound();
    if (!VisitAccess.CanManageDraft(actor, visit)) return Results.NotFound();
    if (visit.Status is not VisitStatus.Draft and not VisitStatus.ChangesRequested) return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_submittable", "La visita no se puede enviar en su estado actual.");
    visit.Status = VisitStatus.PendingApproval; visit.SubmittedAt = DateTimeOffset.UtcNow; events.Record(actor,"visit.submitted","Visit",visit.Id,"Nueva visita pendiente",$"Se solicitó una visita para {visit.StartsAt:dd-MM-yyyy HH:mm}.","CommercialManager"); await db.SaveChangesAsync(); return Results.Ok(visit);
});
visits.MapPost("/{id:long}/aprobar", async (long id, ApprovalRequest request, HttpContext http, AppDbContext db, EventRecorder events) => {
    var actor = http.Actor();
    var visit = await db.Visits.Include(x => x.PlanLinks).Include(x => x.Tasks).Include(x=>x.Attendees).ThenInclude(x=>x.DirectoryUser).SingleOrDefaultAsync(x => x.Id == id); if (visit is null) return Results.NotFound();
    if (visit.Status != VisitStatus.PendingApproval) return VisitNotPending();
    if (request.AdditionalAssignmentIds is { Length: > 0 } assignmentIds)
    {
        var newIds = assignmentIds.Except(visit.PlanLinks.Select(link => link.AssignmentId)).ToHashSet();
        if (newIds.Count > 0)
        {
            var options = await CanSellerUseClientAsync(visit.ClientId, visit.SellerId, db)
                ? await VisitActions.Options(db, visit.SellerId, visit.ClientId)
                : [];
            var added = options.Where(action => newIds.Contains(action.AssignmentId)).ToList();
            if (added.Count != newIds.Count)
                return Results.ValidationProblem(new Dictionary<string, string[]> {
                    ["additionalAssignmentIds"] = ["Selecciona acciones pendientes de los planes disponibles para este cliente y vendedor."]
                });
            visit.PlanLinks.AddRange(added.Select(action => new VisitActionLink { AssignmentId = action.AssignmentId }));
            db.AuditLogs.Add(new AuditLog {
                ActorId = actor.Id.ToString(), ActorName = actor.DisplayName, Action = "visit.plan_actions_added",
                EntityType = "Visit", EntityId = visit.Id.ToString(), VisitId = visit.Id,
                Details = "Acciones incorporadas al aprobar la visita: " + string.Join(", ", added.Select(action => $"{action.PlanName} · {action.Title}")),
                MetadataJson = JsonSerializer.Serialize(added.Select(action => new { assignmentId = action.AssignmentId, planId = action.PlanId }))
            });
        }
    }
    foreach (var item in request.AdditionalTasks) visit.Tasks.Add(new VisitTask { Title = item.Title, AssigneeId = visit.SellerId, CreatedById = actor.Id, Origin = TaskOrigin.Manager, DueAt = item.DueAt?.ToUniversalTime(), IsRequired = true });
    visit.Status = VisitStatus.Approved; visit.ApprovedAt = DateTimeOffset.UtcNow; visit.ApprovedById = actor.Id; visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(actor,"visit.approved","Visit",visit.Id,"Visita aprobada",$"Tu visita del {visit.StartsAt:dd-MM-yyyy HH:mm} fue aprobada.","Seller",visit.SellerId); events.Record(actor,"visit.approved.board","Visit",visit.Id,"Visita comercial aprobada",$"Se aprobó una visita para el {visit.StartsAt:dd-MM-yyyy}.","Board",null,false);
    foreach(var attendeeUserId in visit.Attendees.Select(x=>x.DirectoryUser?.AppUserId).Where(x=>x.HasValue&&x!=visit.SellerId).Select(x=>x!.Value))
        events.Record(actor,"visit.approved.attendee","Visit",visit.Id,"Visita confirmada",$"Participas como asistente en la visita del {visit.StartsAt:dd-MM-yyyy HH:mm}.",recipientUserId:attendeeUserId,sendEmail:true);
    return await SaveDecision(db, visit);
}).AllowRoles(CommercialManager, Administrator, Board);
visits.MapPost("/{id:long}/solicitar-correccion", async (long id, DecisionRequest request, HttpContext http, AppDbContext db, EventRecorder events) => {
    var actor = http.Actor();
    if(string.IsNullOrWhiteSpace(request.Reason))return Results.ValidationProblem(new Dictionary<string,string[]>{{"reason",["La observación es obligatoria."]}});
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound(); if(visit.Status!=VisitStatus.PendingApproval)return VisitNotPending();
    visit.Status=VisitStatus.ChangesRequested; visit.DecisionNote=request.Reason.Trim(); visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(actor,"visit.changes_requested","Visit",visit.Id,"Correcciones solicitadas",request.Reason.Trim(),"Seller",visit.SellerId); return await SaveDecision(db, visit);
}).AllowRoles(CommercialManager, Administrator, Board);
visits.MapPost("/{id:long}/rechazar", async (long id, DecisionRequest request, HttpContext http, AppDbContext db, EventRecorder events) => {
    var actor = http.Actor();
    if(string.IsNullOrWhiteSpace(request.Reason))return Results.ValidationProblem(new Dictionary<string,string[]>{{"reason",["El motivo de rechazo es obligatorio."]}});
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound(); if(visit.Status!=VisitStatus.PendingApproval)return VisitNotPending();
    visit.Status=VisitStatus.Rejected; visit.DecisionNote=request.Reason.Trim(); visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(actor,"visit.rejected","Visit",visit.Id,"Visita rechazada",request.Reason.Trim(),"Seller",visit.SellerId); return await SaveDecision(db, visit);
}).AllowRoles(CommercialManager, Administrator, Board);

var opportunities=secured.MapGroup("/oportunidades").AllowRoles(Seller,CommercialManager,Administrator,Board);
opportunities.MapGet("/",async(HttpContext http,AppDbContext db,long? visitId,long? clientId)=>{
    var actor=http.Actor();
    var query=db.Opportunities.AsNoTracking().Include(x=>x.Visit).Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Seller).Include(x=>x.Attachments).ThenInclude(x=>x.VisitAttachment).Include(x=>x.StageHistory).ThenInclude(x=>x.ChangedBy).Include(x=>x.QuoteStatusHistory).AsQueryable();
    if(actor.Role==Seller)query=query.Where(x=>x.SellerId==actor.Id);
    if(visitId.HasValue)query=query.Where(x=>x.VisitId==visitId);
    if(clientId.HasValue)query=query.Where(x=>x.ClientId==clientId);
    return Results.Ok((await query.OrderByDescending(x=>x.CreatedAt).ToListAsync(http.RequestAborted)).Select(ToOpportunityDto));
});
opportunities.MapGet("/{id:long}",async(long id,HttpContext http,AppDbContext db)=>{
    var actor=http.Actor();
    var item=await db.Opportunities.AsNoTracking().Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Seller).Include(x=>x.Attachments).ThenInclude(x=>x.VisitAttachment).Include(x=>x.StageHistory).ThenInclude(x=>x.ChangedBy).Include(x=>x.QuoteStatusHistory).SingleOrDefaultAsync(x=>x.Id==id&&(actor.Role!=Seller||x.SellerId==actor.Id),http.RequestAborted);
    if(item is null)return Results.NotFound();
    var dto=ToOpportunityDto(item);
    dto=dto with {PlanActions=await OpportunityActions.Detail(db,item,http.RequestAborted)};
    return Results.Ok(dto);
});
opportunities.MapPut("/{id:long}/acciones",OpportunityActions.Update).AllowRoles(Seller,CommercialManager,Administrator);
opportunities.MapPost("/desde-visita/{visitId:long}",async(long visitId,CreateOpportunityRequest request,HttpContext http,AppDbContext db,IdempotencyService idempotency,EventRecorder events)=>{
    var actor=http.Actor();
    var key=http.Request.Headers["Idempotency-Key"].FirstOrDefault();
    if(string.IsNullOrWhiteSpace(key)||key.Trim().Length>200)return Results.ValidationProblem(new Dictionary<string,string[]>{{"Idempotency-Key",["La clave de idempotencia es obligatoria y no puede superar 200 caracteres."]}});
    var visit=await db.Visits.Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Report).Include(x=>x.Attachments).SingleOrDefaultAsync(x=>x.Id==visitId,http.RequestAborted);
    if(visit is null||(actor.Role==Seller&&visit.SellerId!=actor.Id))return Results.NotFound();
    if(visit.Status!=VisitStatus.Closed)return ApiProblem.Create(409,"visit_not_closed","La oportunidad solo puede crearse desde una visita cerrada.");
    var errors=ValidateOpportunity(request,visit);
    if(errors.Count>0)return Results.ValidationProblem(errors);
    var assignmentIds=request.AssignmentIds??[];
    if(!await OpportunityActions.Valid(db,visit.Id,visit.SellerId,assignmentIds,http.RequestAborted))
        return OpportunityActions.Invalid();
    try
    {
        var result=await idempotency.ExecutePersistedAsync(actor.Id,$"opportunity.create.visit.{visitId}",key,request,async token=>{
            var selected=(request.AttachmentIds??[]).Distinct().ToHashSet();
            var opportunity=new Opportunity { VisitId=visit.Id,ClientId=visit.ClientId,ContactId=visit.ContactId,SellerId=visit.SellerId,CreatedById=actor.Id,Title=request.Title.Trim(),Description=request.Description.Trim(),Needs=visit.Report?.Needs?.Trim()??"",EstimatedAmount=request.EstimatedAmount,Priority=request.Priority,EstimatedCloseDate=request.EstimatedCloseDate,NextAction=request.NextAction.Trim(),FollowUpAt=request.FollowUpAt };
            foreach(var attachment in visit.Attachments.Where(x=>selected.Contains(x.Id)))opportunity.Attachments.Add(new OpportunityAttachment { VisitAttachmentId=attachment.Id,VisitAttachment=attachment });
            db.Opportunities.Add(opportunity);
            OpportunityActions.Add(db,opportunity,assignmentIds,actor.Id);
            await db.SaveChangesAsync(token);
            events.Record(actor,"opportunity.created","Opportunity",opportunity.Id,"Nueva oportunidad",$"Se creó la oportunidad “{opportunity.Title}” desde la visita #{visit.Id}.","CommercialManager",null,false);
            var seller=await db.Users.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==visit.SellerId,token);
            var dto=BuildOpportunityDto(opportunity,visit.Client!,visit.Contact,seller);
            if(assignmentIds.Length>0)
                dto=dto with {PlanActions=await OpportunityActions.Detail(db,opportunity,token)};
            return new IdempotentResource<OpportunityDto>(dto,opportunity.Id,JsonSerializer.Serialize(dto));
        },record=>JsonSerializer.Deserialize<OpportunityDto>(record.ResponseJson!)!,http.RequestAborted);
        return result.Replayed?Results.Ok(result.Value):Results.Created($"/api/oportunidades/{result.Value.Id}",result.Value);
    }
    catch(IdempotencyConflictException){return ApiProblem.Create(409,"idempotency_conflict","La clave de idempotencia ya fue utilizada con datos diferentes.");}
}).AllowRoles(Seller,CommercialManager,Administrator);
opportunities.MapPatch("/{id:long}/seguimiento",async(long id,UpdateOpportunityTrackingRequest request,HttpContext http,AppDbContext db)=>{
    var actor=http.Actor();
    var item=await db.Opportunities.Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Seller).Include(x=>x.Attachments).ThenInclude(x=>x.VisitAttachment).Include(x=>x.StageHistory).ThenInclude(x=>x.ChangedBy).SingleOrDefaultAsync(x=>x.Id==id&&(actor.Role!=Seller||x.SellerId==actor.Id),http.RequestAborted);
    if(item is null)return Results.NotFound();
    var issued = item.QuoteStatus == "issued";
    if ((!string.IsNullOrWhiteSpace(item.QuoteStatus) && !issued) ||
        (issued && (item.Stage != request.Stage || item.Stage == OpportunityStage.Lost)))
        return ApiProblem.Create(409, "opportunity_tracking_closed",
            "La cotización debe estar emitida para actualizar el seguimiento sin cambiar la etapa.");
    if (issued) request = request with { Reason = item.OutcomeReason };
    var errors=ValidateTracking(item,request);
    if(errors.Count>0)return Results.ValidationProblem(errors);
    var from=item.Stage;
    item.Stage=request.Stage; if(request.Stage!=OpportunityStage.Lost){item.NextAction=request.NextAction.Trim();item.FollowUpAt=request.FollowUpAt!.Value;} item.OutcomeReason=string.IsNullOrWhiteSpace(request.Reason)?null:request.Reason.Trim(); item.FollowUpNotifiedAt=null; item.UpdatedAt=DateTimeOffset.UtcNow; item.Version++;
    item.StageHistory.Add(new OpportunityStageChange { FromStage=from,ToStage=item.Stage,NextAction=item.NextAction,FollowUpAt=item.FollowUpAt,Reason=item.OutcomeReason,ChangedById=actor.Id });
    db.AuditLogs.Add(new AuditLog { ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,Action="opportunity.stage_changed",EntityType="Opportunity",EntityId=item.Id.ToString(),VisitId=item.VisitId,Details=$"Etapa {from} → {item.Stage}. Próxima acción: {item.NextAction}",CreatedAt=DateTimeOffset.UtcNow });
    try{await db.SaveChangesAsync(http.RequestAborted);return Results.Ok(ToOpportunityDto(item));}
    catch(DbUpdateConcurrencyException){return ApiProblem.Create(409,"opportunity_concurrent_update","La oportunidad cambió mientras la editabas. Actualiza la ficha e inténtalo nuevamente.");}
}).AllowRoles(Seller,CommercialManager,Administrator);
opportunities.MapPost("/{id:long}/revisar-envio", async (long id, HttpContext http, AppDbContext db, QuotesPortalCatalog quotes) =>
{
    var actor = http.Actor();
    var outbox = await db.IntegrationOutbox.Include(entry => entry.Opportunity)
        .SingleOrDefaultAsync(entry => entry.OpportunityId == id &&
            (actor.Role != Seller || entry.Opportunity!.SellerId == actor.Id), http.RequestAborted);
    if (outbox?.Opportunity is not { } item) return Results.NotFound();
    if (outbox.Status != IntegrationDeliveryStatus.PermanentError || outbox.LastErrorCode == "contact_not_found")
        return ApiProblem.Create(409, "quote_review_unavailable", "El envío no está disponible para corrección. Actualiza su estado.");

    try
    {
        var remote = await quotes.FindQuoteRequestAsync(outbox.IdempotencyKey, http.RequestAborted);
        if (remote is null)
        {
            if (item.QuoteRequestId.HasValue || !string.IsNullOrWhiteSpace(item.QuoteNumber))
                return ApiProblem.Create(409, "quote_already_linked", "La oportunidad ya tiene un folio vinculado. Revisa la solicitud en Cotizaciones.");
            var payload = JsonSerializer.Deserialize<QuotePortalRequest>(outbox.PayloadJson)
                ?? throw new System.Text.Json.JsonException("Empty quote payload.");
            return Results.Ok(new
            {
                draft = new { payload.QuoteType, payload.DueDate, payload.Description,
                    contactName = payload.Contact.Name, contactPosition = payload.Contact.Position,
                    contactEmail = payload.Contact.Email, contactPhone = payload.Contact.Phone },
                reason = outbox.LastError
            });
        }

        QueueRecoveredQuote(item, outbox, remote);
        await db.SaveChangesAsync(http.RequestAborted);
        return Results.Ok(new { recovered = true });
    }
    catch (DbUpdateConcurrencyException)
    {
        return ApiProblem.Create(409, "quote_review_changed", "El envío cambió mientras lo revisabas. Actualiza su estado.");
    }
    catch (Exception ex) when (!http.RequestAborted.IsCancellationRequested && IsQuoteLookupFailure(ex))
    {
        return ApiProblem.Create(503, "quote_review_unavailable", "No se pudo verificar la solicitud en Cotizaciones. Reintenta la revisión.");
    }
}).AllowRoles(Seller, CommercialManager, Administrator);

opportunities.MapPost("/{id:long}/solicitar-cotizacion",async(long id,SubmitQuoteRequest request,HttpContext http,AppDbContext db,QuotesPortalCatalog quotes)=>{
    var actor=http.Actor();
    var item=await db.Opportunities.Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Seller).Include(x=>x.Attachments).ThenInclude(x=>x.VisitAttachment).Include(x=>x.StageHistory).ThenInclude(x=>x.ChangedBy).SingleOrDefaultAsync(x=>x.Id==id&&(actor.Role!=Seller||x.SellerId==actor.Id),http.RequestAborted);
    if(item is null)return Results.NotFound();
    var existing=await db.IntegrationOutbox.SingleOrDefaultAsync(x=>x.OpportunityId==item.Id,http.RequestAborted);
    var correcting = existing?.Status == IntegrationDeliveryStatus.PermanentError &&
        existing.LastErrorCode != "contact_not_found" && item.QuoteStatus == "validation_error";
    if(existing is not null && !correcting)return Results.Ok(new QuoteRequestDto(item.QuoteRequestId,item.QuoteNumber,item.QuoteStatus??"pending",item.QuoteRequestedAt,item.QuoteCorrelationId??existing.CorrelationId,true,item.QuoteLastError));
    if(item.QuoteRequestId.HasValue || item.QuoteRequestedAt.HasValue || !string.IsNullOrWhiteSpace(item.QuoteNumber) || (!correcting && !string.IsNullOrWhiteSpace(item.QuoteStatus)))
        return ApiProblem.Create(409,"quote_already_linked","Esta oportunidad ya tiene una solicitud. Actualiza la ficha para consultar su estado.");
    if(item.Stage!=OpportunityStage.ReadyToQuote)return ApiProblem.Create(409,"opportunity_not_ready_to_quote","La oportunidad debe estar en la etapa Lista para cotizar.");
    var errors=ValidateQuoteRequest(item,request);
    if(errors.Count>0)return Results.ValidationProblem(errors);
    if(!item.Client!.ExternalId.HasValue)return ApiProblem.Create(409,"client_not_synchronized","El cliente aún no está sincronizado con Cotizaciones.");
    if(string.IsNullOrWhiteSpace(item.Seller?.Email)||item.Seller.Email.EndsWith("@local",StringComparison.OrdinalIgnoreCase))return ApiProblem.Create(409,"seller_identity_not_linked","Vincula el vendedor con su usuario real de Cotizaciones antes de enviar la solicitud.");
    var sellerEmail = item.Seller.Email.Trim();
    MasterSnapshot snapshot;
    try
    {
        snapshot = await quotes.GetQuoteValidationSnapshotAsync(http.RequestAborted);
    }
    catch (Exception ex) when (!http.RequestAborted.IsCancellationRequested &&
        ex is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException or InvalidOperationException)
    {
        return ApiProblem.Create(503, "quote_validation_unavailable",
            "No se pudo validar con Cotizaciones. Reintenta la validación.");
    }

    if (!snapshot.Users.Any(user => user.IsActive && string.Equals(user.Email, sellerEmail, StringComparison.OrdinalIgnoreCase)))
        return ApiProblem.Create(409, "seller_not_found",
            "El vendedor no está activo en Cotizaciones. Revisa la vinculación de su correo.");
    var clientId = item.Client.ExternalId.Value;
    if (!snapshot.Clients.Any(client => client.Id == clientId && client.IsActive))
        return ApiProblem.Create(409, "quote_client_inactive",
            "El cliente no está activo en Cotizaciones. Revisa su ficha y sincronización.");
    if (!snapshot.Portfolios.Any(portfolio => string.Equals(portfolio.SellerEmail, sellerEmail, StringComparison.OrdinalIgnoreCase)
        && portfolio.ClientIds.Contains(clientId)))
        return ApiProblem.Create(409, "client_outside_portfolio",
            "Asigna el cliente a la cartera del vendedor en Cotizaciones antes de enviar.");

    if (correcting && existing is not null)
    {
        try
        {
            var remote = await quotes.FindQuoteRequestAsync(existing.IdempotencyKey, http.RequestAborted);
            if (remote is not null)
            {
                QueueRecoveredQuote(item, existing, remote);
                await db.SaveChangesAsync(http.RequestAborted);
                return Results.Ok(new QuoteRequestDto(remote.InternalId, remote.Number, item.QuoteStatus!,
                    remote.ReceivedAt, existing.CorrelationId, true));
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            return ApiProblem.Create(409, "quote_review_changed", "El envío cambió mientras lo revisabas. Actualiza su estado.");
        }
        catch (Exception ex) when (!http.RequestAborted.IsCancellationRequested && IsQuoteLookupFailure(ex))
        {
            return ApiProblem.Create(503, "quote_review_unavailable", "No se pudo verificar la solicitud en Cotizaciones. Reintenta la validación.");
        }
    }

    var correlationId=existing?.CorrelationId??item.QuoteCorrelationId??Guid.NewGuid().ToString("N");
    var payload=new QuotePortalRequest("1.0",item.Id,item.Client.ExternalId.Value,request.QuoteType.Trim(),request.DueDate,sellerEmail,request.Description.Trim(),new QuotePortalContact(null,request.ContactName.Trim(),request.ContactPosition.Trim(),request.ContactEmail.Trim(),request.ContactPhone?.Trim()));
    item.QuoteStatus="pending";item.QuoteCorrelationId=correlationId;item.QuoteLastError=null;item.UpdatedAt=DateTimeOffset.UtcNow;item.Version++;
    if (existing is null)
        db.IntegrationOutbox.Add(new IntegrationOutbox { OpportunityId=item.Id,PayloadJson=JsonSerializer.Serialize(payload),IdempotencyKey=$"opportunity-{item.Id}-v1",CorrelationId=correlationId,NextAttemptAt=DateTimeOffset.UtcNow });
    else
    {
        existing.PayloadJson = JsonSerializer.Serialize(payload);
        ResetQuoteDelivery(existing);
    }
    db.AuditLogs.Add(new AuditLog { ActorId=actor.Id.ToString(),ActorName=actor.DisplayName,Action="opportunity.quote_queued",EntityType="Opportunity",EntityId=item.Id.ToString(),VisitId=item.VisitId,Details="Solicitud guardada y pendiente de envío a Cotizaciones.",CreatedAt=DateTimeOffset.UtcNow });
    try{await db.SaveChangesAsync(http.RequestAborted);return Results.Accepted($"/api/oportunidades/{item.Id}",new QuoteRequestDto(null,null,"pending",null,correlationId,false));}
    catch(DbUpdateConcurrencyException){return ApiProblem.Create(409,"opportunity_concurrent_update","La oportunidad cambió mientras preparabas la solicitud. Actualiza e inténtalo nuevamente.");}
}).AllowRoles(Seller,CommercialManager,Administrator);

static bool IsQuoteLookupFailure(Exception error) =>
    error is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException
        or InvalidOperationException or QuotePortalRequestException;

static void ResetQuoteDelivery(IntegrationOutbox outbox)
{
    outbox.Status = IntegrationDeliveryStatus.Pending;
    outbox.LastError = null;
    outbox.LastErrorCode = null;
    outbox.UpdatedAt = outbox.NextAttemptAt = DateTimeOffset.UtcNow;
}

static void QueueRecoveredQuote(Opportunity item, IntegrationOutbox outbox, QuotePortalResponse remote)
{
    item.QuoteRequestId = remote.InternalId;
    item.QuoteNumber = remote.Number;
    item.QuoteRequestedAt = remote.ReceivedAt;
    item.QuoteCorrelationId = remote.CorrelationId;
    item.QuoteStatus = "pending";
    item.QuoteLastError = null;
    item.UpdatedAt = DateTimeOffset.UtcNow;
    item.Version++;
    ResetQuoteDelivery(outbox);
}

static IQueryable<Notification> RecipientNotifications(AppDbContext db, CurrentActor actor)
{
    var role = actor.Role.ToString();
    return db.Notifications.Where(x => x.RecipientUserId == actor.Id || (x.RecipientUserId == null && x.RecipientRole == role));
}
static async Task<bool> SaveClient(AppDbContext db)
{
    try { await db.SaveChangesAsync(); return true; }
    catch (DbUpdateException ex) when (ex.InnerException is Npgsql.PostgresException {
        SqlState: Npgsql.PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_clients_TaxId" }) { return false; }
}
static Dictionary<string,string[]> ValidateOpportunity(CreateOpportunityRequest request,Visit visit)
{
    var errors=new Dictionary<string,string[]>();
    if(string.IsNullOrWhiteSpace(request.Title)||request.Title.Trim().Length>200)errors["title"]=["El título es obligatorio y admite hasta 200 caracteres."];
    if(string.IsNullOrWhiteSpace(request.Description)||request.Description.Trim().Length>8000)errors["description"]=["La descripción es obligatoria y admite hasta 8.000 caracteres."];
    if(request.EstimatedAmount<0)errors["estimatedAmount"]=["El monto estimado no puede ser negativo."];
    if(!Enum.IsDefined(request.Priority))errors["priority"]=["La prioridad seleccionada no es válida."];
    if(string.IsNullOrWhiteSpace(request.NextAction)||request.NextAction.Trim().Length>500)errors["nextAction"]=["La próxima acción es obligatoria y admite hasta 500 caracteres."];
    if(request.FollowUpAt<=DateTimeOffset.UtcNow)errors["followUpAt"]=["La fecha de seguimiento debe ser futura."];
    var selected=request.AttachmentIds?.Distinct().ToArray()??[];
    if(selected.Length>20)errors["attachmentIds"]=["Puedes seleccionar hasta 20 evidencias."];
    else if(selected.Any(id=>visit.Attachments.All(x=>x.Id!=id)))errors["attachmentIds"]=["Una o más evidencias no pertenecen a la visita."];
    return errors;
}
static Dictionary<string,string[]> ValidateTracking(Opportunity item,UpdateOpportunityTrackingRequest request)
{
    var errors=new Dictionary<string,string[]>();
    if(request.Version!=item.Version)errors["version"]=["La oportunidad cambió mientras la editabas."];
    if(!Enum.IsDefined(request.Stage))errors["stage"]=["La etapa seleccionada no es válida."];
    else if(!CanTransition(item.Stage,request.Stage))errors["stage"]=["La transición de etapa no es válida."];
    if(request.Stage!=OpportunityStage.Lost&&(string.IsNullOrWhiteSpace(request.NextAction)||request.NextAction.Trim().Length>500))errors["nextAction"]=["La próxima acción es obligatoria y admite hasta 500 caracteres."];
    if(request.Stage!=OpportunityStage.Lost&&(!request.FollowUpAt.HasValue||request.FollowUpAt<=DateTimeOffset.UtcNow))errors["followUpAt"]=["La fecha de seguimiento debe ser futura."];
    if(request.Stage is OpportunityStage.Postponed or OpportunityStage.Lost&&string.IsNullOrWhiteSpace(request.Reason))errors["reason"]=["Debes registrar el motivo para postergar o perder una oportunidad."];
    if(request.Reason?.Trim().Length>2000)errors["reason"]=["El motivo admite hasta 2.000 caracteres."];
    return errors;
}
static Dictionary<string,string[]> ValidateQuoteRequest(Opportunity item,SubmitQuoteRequest request)
{
    var errors=new Dictionary<string,string[]>();
    if(request.Version!=item.Version)errors["version"]=["La oportunidad cambió mientras preparabas la solicitud."];
    if(string.IsNullOrWhiteSpace(request.QuoteType)||request.QuoteType.Trim().Length>100)errors["quoteType"]=["Selecciona un tipo de cotización válido."];
    if(string.IsNullOrWhiteSpace(request.Description)||request.Description.Trim().Length>5000)errors["description"]=["El requerimiento es obligatorio y admite hasta 5.000 caracteres."];
    if(string.IsNullOrWhiteSpace(request.ContactName)||request.ContactName.Trim().Split(' ',StringSplitOptions.RemoveEmptyEntries).Length<2||request.ContactName.Trim().Length>150)errors["contactName"]=["Ingresa nombre y apellido del contacto."];
    if(string.IsNullOrWhiteSpace(request.ContactPosition)||request.ContactPosition.Trim().Length>150)errors["contactPosition"]=["El cargo del contacto es obligatorio."];
    if(string.IsNullOrWhiteSpace(request.ContactEmail)||request.ContactEmail.Trim().Length>254||!System.Text.RegularExpressions.Regex.IsMatch(request.ContactEmail.Trim(), @"^[^\s@]+@[^\s@]+\.[^\s@]+$"))errors["contactEmail"]=["Ingresa un correo de contacto válido."];
    if(request.ContactPhone?.Trim().Length>50)errors["contactPhone"]=["El teléfono admite hasta 50 caracteres."];
    return errors;
}
static bool CanTransition(OpportunityStage from,OpportunityStage to)
{
    if(from==to)return true;
    if(from==OpportunityStage.Lost)return false;
    if(to is OpportunityStage.Postponed or OpportunityStage.Lost)return true;
    if(to==OpportunityStage.ReadyToQuote)return true;
    if(from==OpportunityStage.Postponed)return to is OpportunityStage.Detected or OpportunityStage.Discovery or OpportunityStage.AwaitingInformation or OpportunityStage.Evaluation or OpportunityStage.ReadyToQuote;
    return from switch { OpportunityStage.Detected=>to==OpportunityStage.Discovery,OpportunityStage.Discovery=>to is OpportunityStage.AwaitingInformation or OpportunityStage.Evaluation,OpportunityStage.AwaitingInformation=>to is OpportunityStage.Discovery or OpportunityStage.Evaluation,OpportunityStage.Evaluation=>to is OpportunityStage.AwaitingInformation or OpportunityStage.ReadyToQuote,OpportunityStage.ReadyToQuote=>to==OpportunityStage.Evaluation,_=>false };
}
static OpportunityDto ToOpportunityDto(Opportunity item)=>BuildOpportunityDto(item,item.Client!,item.Contact,item.Seller) with { VisitStartsAt = item.Visit?.StartsAt };
static OpportunityDto BuildOpportunityDto(Opportunity item,Client client,Contact? contact,AppUser? seller)=>new(item.Id,item.VisitId,item.ClientId,client.TradeName??client.BusinessName,item.ContactId,contact?.FullName,contact?.Position,contact?.Email,contact?.Phone,item.SellerId,seller?.DisplayName??"Vendedor",item.Title,item.Description,item.Needs,item.EstimatedAmount,item.Priority,item.EstimatedCloseDate,item.Stage,item.NextAction,item.FollowUpAt,item.OutcomeReason,item.QuoteRequestId,item.QuoteNumber,item.QuoteStatus,item.QuoteRequestedAt,item.QuoteLastError,item.QuoteRemoteVersion,item.QuoteRemoteChangedAt,item.QuoteStatusReason,item.QuoteUrl,item.Version,item.CreatedAt,item.UpdatedAt,item.Attachments.Select(x=>x.VisitAttachment).Where(x=>x is not null).Select(x=>new OpportunityAttachmentDto(x!.Id,x.OriginalName,x.ContentType,x.SizeBytes,x.Description)).ToList(),item.StageHistory.OrderByDescending(x=>x.CreatedAt).ThenByDescending(x=>x.Id).Select(x=>new OpportunityStageChangeDto(x.Id,x.FromStage,x.ToStage,x.NextAction,x.FollowUpAt,x.Reason,x.ChangedBy?.DisplayName??"Usuario",x.CreatedAt)).ToList(),item.QuoteStatusHistory.OrderByDescending(x=>x.RemoteVersion).ThenByDescending(x=>x.Id).Select(x=>new QuoteStatusHistoryDto(x.Id,x.PreviousStatus,x.NewStatus,x.SourceStatus,x.Reason,x.RemoteChangedAt,x.Source,x.Result,x.ReceivedAt)).ToList());
static IResult ClientTaxIdConflict() => ApiProblem.Create(409, "client_tax_id_conflict", "Ya existe un cliente con ese RUT.");
static async Task<bool> IsMissedVisit(AppDbContext db, Visit visit, CancellationToken ct)
{
    if (visit.Status != VisitStatus.ReportPending) return false;
    var history = await db.AuditLogs.Where(entry => entry.VisitId == visit.Id)
        .Select(entry => entry.Action).ToListAsync(ct);
    var hasReport = await db.VisitReports.AnyAsync(report => report.VisitId == visit.Id, ct);
    return VisitAccess.IsMissed(visit, hasReport, history);
}

static IResult VisitNotPending() => ApiProblem.Create(409, "visit_not_pending", "La visita no está pendiente de aprobación.");
static async Task<IResult> SaveDecision(AppDbContext db, Visit visit)
{
    // One relational SaveChanges transaction covers the guarded update, tasks and events.
    try { await db.SaveChangesAsync(); return Results.Ok(visit); }
    catch (DbUpdateConcurrencyException) { return VisitNotPending(); }
}

static Dictionary<string, string[]> ValidateClient(ClientRequest request) {
    var errors = new Dictionary<string, string[]>();
    if (string.IsNullOrWhiteSpace(request.TaxId)) errors["taxId"] = ["El RUT es obligatorio."];
    if (string.IsNullOrWhiteSpace(request.BusinessName)) errors["businessName"] = ["La razón social es obligatoria."];
    return errors;
}
static Dictionary<string, string[]> ValidateContact(ContactRequest request) {
    var errors = new Dictionary<string, string[]>();
    if (string.IsNullOrWhiteSpace(request.FullName)) errors["fullName"] = ["El nombre es obligatorio."];
    if (!string.IsNullOrWhiteSpace(request.Email) && !request.Email.Contains('@')) errors["email"] = ["Ingresa un correo válido."];
    return errors;
}
static async Task<Dictionary<string,string[]>> ValidateVisit(CreateVisitRequest request, long sellerId, AppDbContext db) {
    var errors=new Dictionary<string,string[]>();
    if(!await db.Clients.AnyAsync(x=>x.Id==request.ClientId&&x.IsActive)) errors["clientId"]=["El cliente no existe o está inactivo."];
    else if(!await CanSellerUseClientAsync(request.ClientId, sellerId, db)) errors["clientId"]=["El cliente no pertenece a la cartera del vendedor."];
    if (!request.ContactId.HasValue) errors["contactId"] = ["Selecciona un contacto del cliente."];
    else if(!await db.Contacts.AnyAsync(x=>x.Id==request.ContactId&&x.ClientId==request.ClientId&&x.IsActive)) errors["contactId"]=["El contacto no pertenece al cliente seleccionado."];
    if(request.EndsAt<=request.StartsAt) errors["endsAt"]=["La hora de término debe ser posterior al inicio."];
    if(string.IsNullOrWhiteSpace(request.Objective)) errors["objective"]=["El objetivo es obligatorio."];
    if(string.IsNullOrWhiteSpace(request.Location)) errors["location"]=["El lugar o modalidad es obligatorio."];
    if(request.Tasks.Any(x=>string.IsNullOrWhiteSpace(x.Title))) errors["tasks"]=["Todas las tareas deben tener una descripción."];
    var attendeeIds=request.AttendeeIds?.Distinct().ToArray()??[];
    if(attendeeIds.Length>20)errors["attendeeIds"]=["Una visita admite hasta 20 asistentes."];
    else if(attendeeIds.Length>0&&await db.DirectoryUsers.CountAsync(x=>attendeeIds.Contains(x.Id)&&x.IsActive)!=attendeeIds.Length)errors["attendeeIds"]=["Uno o más asistentes ya no están disponibles."];
    return errors;
}
static Task<bool> CanUseClientAsync(long clientId, CurrentActor actor, AppDbContext db) => CanSellerUseClientAsync(clientId, actor.Id, db);
static async Task<bool> CanSellerUseClientAsync(long clientId, long sellerId, AppDbContext db) {
    var assignee = await db.Users.Where(x => x.Id == sellerId).Select(x => new { x.Email,x.Role }).SingleOrDefaultAsync();
    if (assignee is null || assignee.Role != Seller || assignee.Email.EndsWith("@local")) return await db.Clients.AnyAsync(x => x.Id == clientId);
    return await db.Clients.AnyAsync(x => x.Id == clientId && (x.ExternalId == null || db.ClientPortfolios.Any(p => p.ClientId == clientId && p.SellerId == sellerId)));
}
static async Task<long> ResolveSellerId(CreateVisitRequest request, CurrentActor actor, AppDbContext db, Dictionary<string,string[]> errors) {
    if (actor.Role == Seller) return actor.Id;
    if (!request.SellerId.HasValue || !await db.Users.AnyAsync(x => x.Id == request.SellerId && x.IsActive && !x.Email.EndsWith("@local"))) {
        errors["sellerId"] = ["Selecciona un usuario activo."];
        return 0;
    }
    return request.SellerId.Value;
}
static async Task EnsureDevelopmentActorsAsync(AppDbContext db) {
    var actors = new[] {
        new AppUser { Id=1, EntraObjectId="demo-1", Email="demo-seller@local", DisplayName="Vendedor de demostración", Role=Seller },
        new AppUser { Id=2, EntraObjectId="demo-2", Email="demo-manager@local", DisplayName="Gerente de demostración", Role=CommercialManager },
        new AppUser { Id=3, EntraObjectId="demo-3", Email="demo-board@local", DisplayName="Directorio de demostración", Role=Board },
        new AppUser { Id=99, EntraObjectId="demo-99", Email="demo-admin@local", DisplayName="Administrador de demostración", Role=Administrator }
    };
    var existingIds = await db.Users.Where(x => actors.Select(a => a.Id).Contains(x.Id)).Select(x => x.Id).ToListAsync();
    db.Users.AddRange(actors.Where(x => !existingIds.Contains(x.Id)));
    if (db.ChangeTracker.HasChanges()) await db.SaveChangesAsync();
}
static IResult InteractionHttpResult(InteractionResult result) => result.Error switch {
    InteractionError.NotFound => Results.NotFound(),
    InteractionError.Forbidden => Results.Forbid(),
    InteractionError.Invalid => Results.ValidationProblem(new Dictionary<string,string[]> { ["request"] = ["Los datos ingresados no son válidos."] }),
    InteractionError.VisitNotOperable => ApiProblem.Create(409, "visit_not_operable", "La visita no permite esta operación en su estado actual."),
    InteractionError.Conflict => ApiProblem.Create(409, "idempotency_conflict", "La clave de idempotencia ya fue utilizada con datos diferentes."),
    _ => Results.Ok(result.Payload)
};
static void ConfigurePortalCookie(CookieAuthenticationOptions options)
{
    options.Cookie.Name="__Host-OportunidadesSession";
    options.Cookie.HttpOnly=true;
    options.Cookie.SecurePolicy=CookieSecurePolicy.Always;
    options.Cookie.SameSite=SameSiteMode.Strict;
    options.Cookie.Path="/";
    options.ExpireTimeSpan=TimeSpan.FromHours(8);
    options.SlidingExpiration=false;
    options.Events.OnRedirectToLogin=context=>{context.Response.StatusCode=401;return Task.CompletedTask;};
    options.Events.OnRedirectToAccessDenied=context=>{context.Response.StatusCode=403;return Task.CompletedTask;};
}
app.Run();

record CreateVisitRequest(long ClientId, long? ContactId, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string Location, string Objective, string PlannedActivities, List<TaskRequest> Tasks, long? SellerId = null,List<long>? AttendeeIds=null,long[]? AssignmentIds=null);
record DirectoryAttendeeRequest(long DirectoryUserId);
record TaskRequest(string Title, DateTimeOffset? DueAt);
record ApprovalTaskRequest(string Title, DateTimeOffset? DueAt);
record ApprovalRequest(List<ApprovalTaskRequest> AdditionalTasks, long[]? AdditionalAssignmentIds = null);
record DecisionRequest(string Reason);
record RescheduleVisitRequest(DateTimeOffset StartsAt, DateTimeOffset EndsAt);
record ClientRequest(string TaxId, string BusinessName, string? TradeName, string? Industry, string? Address, long? OwnerSellerId);
record ContactRequest(string FullName, string? Position, string? Email, string? Phone);
record ManualLogin(string Email,string Password);
record InitialPasswordChange(string Email,string CurrentPassword,string NewPassword,string Confirmation);

public partial class Program;

