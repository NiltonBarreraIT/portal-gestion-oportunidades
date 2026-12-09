using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Identity.Web;
using System.Security.Claims;
using System.Text.Json.Serialization;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Errors;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;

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
    builder.Services.AddAuthentication(DevelopmentAuthHandler.AuthenticationScheme).AddScheme<AuthenticationSchemeOptions, DevelopmentAuthHandler>(DevelopmentAuthHandler.AuthenticationScheme, null);
else
    builder.Services.AddAuthentication().AddMicrosoftIdentityWebApi(builder.Configuration, "AzureAd");
builder.Services.AddAuthorization(options => {
    options.AddPolicy("SellerOrManager", policy => policy.RequireRole("Seller", "CommercialManager", "Administrator"));
    options.AddPolicy("Manager", policy => policy.RequireRole("CommercialManager", "Administrator"));
    options.AddPolicy("Administrator", policy => policy.RequireRole("Administrator"));
});
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<ICurrentActorAccessor, CurrentActorAccessor>();
builder.Services.AddScoped<EventRecorder>();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build();
if (builder.Configuration.GetValue<bool>("Database:ApplyMigrations"))
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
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
app.MapGet("/api/me", (System.Security.Claims.ClaimsPrincipal user) => Results.Ok(new { name=user.Identity?.Name, roles=user.FindAll(System.Security.Claims.ClaimTypes.Role).Select(x=>x.Value) })).RequireAuthorization();
var notifications=app.MapGroup("/api/notificaciones").RequireAuthorization();
notifications.MapGet("/", async (System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => { var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized(); var roles=user.FindAll(System.Security.Claims.ClaimTypes.Role).Select(x=>x.Value).ToArray(); return Results.Ok(await db.Notifications.AsNoTracking().Where(x=>(x.RecipientUserId==actor.Id)||(x.RecipientUserId==null&&x.RecipientRole!=null&&roles.Contains(x.RecipientRole))).OrderByDescending(x=>x.CreatedAt).Take(50).ToListAsync()); });
notifications.MapPost("/{id:long}/leer", async (long id, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => { var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized(); var roles=user.FindAll(System.Security.Claims.ClaimTypes.Role).Select(x=>x.Value).ToArray(); var item=await db.Notifications.SingleOrDefaultAsync(x=>x.Id==id&&((x.RecipientUserId==actor.Id)||(x.RecipientUserId==null&&x.RecipientRole!=null&&roles.Contains(x.RecipientRole)))); if(item is null)return Results.NotFound(); item.ReadAt=DateTimeOffset.UtcNow; await db.SaveChangesAsync(); return Results.NoContent(); });

var clients = app.MapGroup("/api/clientes").RequireAuthorization("SellerOrManager");
clients.MapGet("/", async (AppDbContext db, string? search) => {
    var query = db.Clients.AsNoTracking().Include(x => x.Contacts).AsQueryable();
    if (!string.IsNullOrWhiteSpace(search)) query = query.Where(x => x.BusinessName.ToLower().Contains(search.ToLower()) || x.TaxId.Contains(search));
    return await query.OrderBy(x => x.BusinessName).ToListAsync();
});
clients.MapGet("/{id:long}", async (long id, AppDbContext db) => {
    var client = await db.Clients.AsNoTracking().Include(x => x.Contacts).SingleOrDefaultAsync(x => x.Id == id);
    return client is null ? Results.NotFound() : Results.Ok(client);
});
clients.MapPost("/", async (ClientRequest request, AppDbContext db) => {
    var errors = ValidateClient(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    if (await db.Clients.AnyAsync(x => x.TaxId == request.TaxId.Trim())) return Results.Conflict("Ya existe un cliente con ese RUT.");
    var client = new Client { TaxId = request.TaxId.Trim(), BusinessName = request.BusinessName.Trim(), TradeName = request.TradeName?.Trim(), Industry = request.Industry?.Trim(), Address = request.Address?.Trim(), OwnerSellerId = request.OwnerSellerId };
    db.Clients.Add(client); await db.SaveChangesAsync(); return Results.Created($"/api/clientes/{client.Id}", client);
});
clients.MapPut("/{id:long}", async (long id, ClientRequest request, AppDbContext db) => {
    var errors = ValidateClient(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var client = await db.Clients.FindAsync(id); if (client is null) return Results.NotFound();
    if (await db.Clients.AnyAsync(x => x.Id != id && x.TaxId == request.TaxId.Trim())) return Results.Conflict("Ya existe un cliente con ese RUT.");
    client.TaxId = request.TaxId.Trim(); client.BusinessName = request.BusinessName.Trim(); client.TradeName = request.TradeName?.Trim(); client.Industry = request.Industry?.Trim(); client.Address = request.Address?.Trim(); client.OwnerSellerId = request.OwnerSellerId;
    await db.SaveChangesAsync(); return Results.Ok(client);
});
clients.MapDelete("/{id:long}", async (long id, AppDbContext db) => {
    var client = await db.Clients.FindAsync(id); if (client is null) return Results.NotFound();
    client.IsActive = false; await db.SaveChangesAsync(); return Results.NoContent();
});
clients.MapPost("/{clientId:long}/contactos", async (long clientId, ContactRequest request, AppDbContext db) => {
    if (!await db.Clients.AnyAsync(x => x.Id == clientId)) return Results.NotFound();
    var errors = ValidateContact(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var contact = new Contact { ClientId = clientId, FullName = request.FullName.Trim(), Position = request.Position?.Trim(), Email = request.Email?.Trim(), Phone = request.Phone?.Trim() };
    db.Contacts.Add(contact); await db.SaveChangesAsync();
    return Results.Created($"/api/clientes/{clientId}/contactos/{contact.Id}", contact);
});
clients.MapPut("/{clientId:long}/contactos/{id:long}", async (long clientId, long id, ContactRequest request, AppDbContext db) => {
    var errors = ValidateContact(request); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var contact = await db.Contacts.SingleOrDefaultAsync(x => x.Id == id && x.ClientId == clientId); if (contact is null) return Results.NotFound();
    contact.FullName = request.FullName.Trim(); contact.Position = request.Position?.Trim(); contact.Email = request.Email?.Trim(); contact.Phone = request.Phone?.Trim();
    await db.SaveChangesAsync(); return Results.Ok(contact);
});
clients.MapDelete("/{clientId:long}/contactos/{id:long}", async (long clientId, long id, AppDbContext db) => {
    var contact = await db.Contacts.SingleOrDefaultAsync(x => x.Id == id && x.ClientId == clientId); if (contact is null) return Results.NotFound();
    contact.IsActive = false; await db.SaveChangesAsync(); return Results.NoContent();
});

var visits = app.MapGroup("/api/visitas").RequireAuthorization("SellerOrManager");
visits.MapGet("/", async (System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db, VisitStatus? status) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var query=db.Visits.AsNoTracking().ScopeToActor(actor).Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Tasks).AsQueryable();
    if(status.HasValue)query=query.Where(x=>x.Status==status.Value);
    return Results.Ok(await query.OrderBy(x=>x.StartsAt).ToListAsync());
});
visits.MapGet("/{id:long}", async (long id, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var visit = await db.Visits.AsNoTracking().ScopeToActor(actor).Include(x => x.Client).Include(x => x.Contact).Include(x => x.Tasks).SingleOrDefaultAsync(x => x.Id == id);
    return visit is null ? Results.NotFound() : Results.Ok(visit);
});
visits.MapPost("/", async (CreateVisitRequest request, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var errors = await ValidateVisit(request, db); if (errors.Count > 0) return Results.ValidationProblem(errors);
    var visit = new Visit { ClientId = request.ClientId, ContactId = request.ContactId, SellerId = actor.Id, StartsAt = request.StartsAt.ToUniversalTime(), EndsAt = request.EndsAt.ToUniversalTime(), Location = request.Location, Objective = request.Objective, PlannedActivities = request.PlannedActivities };
    foreach (var item in request.Tasks) visit.Tasks.Add(new VisitTask { Title = item.Title, AssigneeId = actor.Id, CreatedById = actor.Id, DueAt = item.DueAt?.ToUniversalTime() });
    db.Visits.Add(visit); await db.SaveChangesAsync(); return Results.Created($"/api/visitas/{visit.Id}", visit);
});
visits.MapPut("/{id:long}", async (long id, CreateVisitRequest request, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var visit = await db.Visits.Include(x => x.Tasks).SingleOrDefaultAsync(x => x.Id == id); if (visit is null) return Results.NotFound();
    if(!VisitAccess.CanManageOwnVisit(actor,visit))return actor.Role==UserRole.CommercialManager?Results.Forbid():Results.NotFound();
    if (visit.Status is not VisitStatus.Draft and not VisitStatus.ChangesRequested) return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_editable", "La visita no se puede editar en su estado actual.");
    var errors = await ValidateVisit(request, db); if (errors.Count > 0) return Results.ValidationProblem(errors);
    visit.ClientId=request.ClientId; visit.ContactId=request.ContactId; visit.StartsAt=request.StartsAt.ToUniversalTime(); visit.EndsAt=request.EndsAt.ToUniversalTime(); visit.Location=request.Location.Trim(); visit.Objective=request.Objective.Trim(); visit.PlannedActivities=request.PlannedActivities.Trim();
    db.VisitTasks.RemoveRange(visit.Tasks.Where(x => x.Origin == TaskOrigin.Seller));
    foreach (var item in request.Tasks) visit.Tasks.Add(new VisitTask { Title=item.Title.Trim(), AssigneeId=actor.Id, CreatedById=actor.Id, DueAt=item.DueAt?.ToUniversalTime() });
    await db.SaveChangesAsync(); return Results.Ok(visit);
});
visits.MapDelete("/{id:long}", async (long id, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound();
    if(!VisitAccess.CanManageOwnVisit(actor,visit))return actor.Role==UserRole.CommercialManager?Results.Forbid():Results.NotFound();
    if(visit.Status!=VisitStatus.Draft)return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_deletable", "Solo se pueden eliminar visitas en borrador.");
    db.Visits.Remove(visit); await db.SaveChangesAsync(); return Results.NoContent();
});
visits.MapPost("/{id:long}/enviar", async (long id, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db, EventRecorder events) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var visit = await db.Visits.FindAsync(id); if (visit is null) return Results.NotFound();
    if(!VisitAccess.CanManageOwnVisit(actor,visit))return actor.Role==UserRole.CommercialManager?Results.Forbid():Results.NotFound();
    if (visit.Status is not VisitStatus.Draft and not VisitStatus.ChangesRequested) return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_submittable", "La visita no se puede enviar en su estado actual.");
    visit.Status = VisitStatus.PendingApproval; visit.SubmittedAt = DateTimeOffset.UtcNow; events.Record(user,"visit.submitted","Visit",visit.Id,"Nueva visita pendiente",$"Se solicitó una visita para {visit.StartsAt:dd-MM-yyyy HH:mm}.","CommercialManager"); await db.SaveChangesAsync(); return Results.Ok(visit);
});
visits.MapPost("/{id:long}/aprobar", async (long id, ApprovalRequest request, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db, EventRecorder events) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    var visit = await db.Visits.Include(x => x.Tasks).SingleOrDefaultAsync(x => x.Id == id); if (visit is null) return Results.NotFound();
    if (visit.Status != VisitStatus.PendingApproval) return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_pending", "La visita no está pendiente de aprobación.");
    foreach (var item in request.AdditionalTasks) visit.Tasks.Add(new VisitTask { Title = item.Title, AssigneeId = visit.SellerId, CreatedById = actor.Id, Origin = TaskOrigin.Manager, DueAt = item.DueAt?.ToUniversalTime(), IsRequired = true });
    visit.Status = VisitStatus.Approved; visit.ApprovedAt = DateTimeOffset.UtcNow; visit.ApprovedById = actor.Id; visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(user,"visit.approved","Visit",visit.Id,"Visita aprobada",$"Tu visita del {visit.StartsAt:dd-MM-yyyy HH:mm} fue aprobada.","Seller",visit.SellerId); events.Record(user,"visit.approved.board","Visit",visit.Id,"Visita comercial aprobada",$"Se aprobó una visita para el {visit.StartsAt:dd-MM-yyyy}.","Board",null,false); await db.SaveChangesAsync(); return Results.Ok(visit);
}).RequireAuthorization("Manager");
visits.MapPost("/{id:long}/solicitar-correccion", async (long id, DecisionRequest request, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db, EventRecorder events) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    if(string.IsNullOrWhiteSpace(request.Reason))return Results.ValidationProblem(new Dictionary<string,string[]>{{"reason",["La observación es obligatoria."]}});
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound(); if(visit.Status!=VisitStatus.PendingApproval)return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_pending", "La visita no está pendiente de aprobación.");
    visit.Status=VisitStatus.ChangesRequested; visit.DecisionNote=request.Reason.Trim(); visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(user,"visit.changes_requested","Visit",visit.Id,"Correcciones solicitadas",request.Reason.Trim(),"Seller",visit.SellerId); await db.SaveChangesAsync(); return Results.Ok(visit);
}).RequireAuthorization("Manager");
visits.MapPost("/{id:long}/rechazar", async (long id, DecisionRequest request, System.Security.Claims.ClaimsPrincipal user, ICurrentActorAccessor actors, AppDbContext db, EventRecorder events) => {
    var actor=await actors.GetAsync(user); if(actor is null)return Results.Unauthorized();
    if(string.IsNullOrWhiteSpace(request.Reason))return Results.ValidationProblem(new Dictionary<string,string[]>{{"reason",["El motivo de rechazo es obligatorio."]}});
    var visit=await db.Visits.FindAsync(id); if(visit is null)return Results.NotFound(); if(visit.Status!=VisitStatus.PendingApproval)return ApiProblem.Create(StatusCodes.Status409Conflict, "visit_not_pending", "La visita no está pendiente de aprobación.");
    visit.Status=VisitStatus.Rejected; visit.DecisionNote=request.Reason.Trim(); visit.DecidedAt=DateTimeOffset.UtcNow; events.Record(user,"visit.rejected","Visit",visit.Id,"Visita rechazada",request.Reason.Trim(),"Seller",visit.SellerId); await db.SaveChangesAsync(); return Results.Ok(visit);
}).RequireAuthorization("Manager");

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
static async Task<Dictionary<string,string[]>> ValidateVisit(CreateVisitRequest request, AppDbContext db) {
    var errors=new Dictionary<string,string[]>();
    if(!await db.Clients.AnyAsync(x=>x.Id==request.ClientId&&x.IsActive)) errors["clientId"]=["El cliente no existe o está inactivo."];
    if(request.ContactId.HasValue&&!await db.Contacts.AnyAsync(x=>x.Id==request.ContactId&&x.ClientId==request.ClientId&&x.IsActive)) errors["contactId"]=["El contacto no pertenece al cliente seleccionado."];
    if(request.EndsAt<=request.StartsAt) errors["endsAt"]=["La hora de término debe ser posterior al inicio."];
    if(string.IsNullOrWhiteSpace(request.Objective)) errors["objective"]=["El objetivo es obligatorio."];
    if(string.IsNullOrWhiteSpace(request.Location)) errors["location"]=["El lugar o modalidad es obligatorio."];
    if(request.Tasks.Any(x=>string.IsNullOrWhiteSpace(x.Title))) errors["tasks"]=["Todas las tareas deben tener una descripción."];
    return errors;
}
app.Run();

record CreateVisitRequest(long ClientId, long? ContactId, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string Location, string Objective, string PlannedActivities, List<TaskRequest> Tasks);
record TaskRequest(string Title, DateTimeOffset? DueAt);
record ApprovalTaskRequest(string Title, DateTimeOffset? DueAt);
record ApprovalRequest(List<ApprovalTaskRequest> AdditionalTasks);
record DecisionRequest(string Reason);
record ClientRequest(string TaxId, string BusinessName, string? TradeName, string? Industry, string? Address, long? OwnerSellerId);
record ContactRequest(string FullName, string? Position, string? Email, string? Phone);

public partial class Program;

