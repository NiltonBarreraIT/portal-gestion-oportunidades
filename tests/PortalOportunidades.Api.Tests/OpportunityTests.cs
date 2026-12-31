using System.Text.Json;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class OpportunityTests
{
    [Fact]
    public async Task Seller_creates_idempotent_opportunity_from_closed_visit_with_selected_evidence()
    {
        await using var factory=new ApiFactory(); var seeded=await Seed(factory,VisitStatus.Closed);
        var seller=As(factory,"Seller","opportunity-1");
        var payload=new { title="Modernización de bombeo",description="Preparar solución técnica y comercial",estimatedAmount=12500000m,priority=2,estimatedCloseDate="2027-02-15",nextAction="Coordinar levantamiento",followUpAt=DateTimeOffset.UtcNow.AddDays(2),attachmentIds=new[]{seeded.AttachmentId} };

        var first=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload);
        var replay=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload);

        Assert.True(first.StatusCode==HttpStatusCode.Created,await first.Content.ReadAsStringAsync()); Assert.Equal(HttpStatusCode.OK,replay.StatusCode);
        var created=await first.Content.ReadFromJsonAsync<OpportunityResponse>(); Assert.NotNull(created);
        Assert.Equal("Cambio de impulsión",created.Needs); Assert.Single(created.Attachments);
        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Single(await db.Opportunities.ToListAsync()); Assert.Single(await db.OpportunityAttachments.ToListAsync());
        Assert.Single(await db.AuditLogs.Where(x=>x.Action=="opportunity.created").ToListAsync());
    }

    [Fact]
    public async Task Creation_requires_closed_owned_visit_and_rejects_foreign_evidence()
    {
        await using var factory=new ApiFactory(); var seeded=await Seed(factory,VisitStatus.ReportPending);
        var seller=As(factory,"Seller","opportunity-2");
        var payload=new { title="Oportunidad",description="Detalle",estimatedAmount=(decimal?)null,priority=1,estimatedCloseDate=(string?)null,nextAction="Llamar al cliente",followUpAt=DateTimeOffset.UtcNow.AddDays(2),attachmentIds=Array.Empty<long>() };
        var early=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload); Assert.True(early.StatusCode==HttpStatusCode.Conflict,await early.Content.ReadAsStringAsync());

        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var visit=await db.Visits.FindAsync(seeded.VisitId);visit!.Status=VisitStatus.Closed;await db.SaveChangesAsync();}
        var invalid=payload with { attachmentIds=new[]{9999L} };
        Assert.Equal(HttpStatusCode.BadRequest,(await As(factory,"Seller","opportunity-3").PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",invalid)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,(await As(factory,"Board","opportunity-4").PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",payload)).StatusCode);
    }

    [Fact]
    public async Task Tracking_requires_valid_transition_next_action_and_reason_for_postponement()
    {
        await using var factory=new ApiFactory();var seeded=await Seed(factory,VisitStatus.Closed);var seller=As(factory,"Seller","opportunity-tracking-create");
        var created=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",new { title="Automatización",description="Evaluar solución",estimatedAmount=(decimal?)null,priority=1,estimatedCloseDate=(string?)null,nextAction="Agendar reunión",followUpAt=DateTimeOffset.UtcNow.AddDays(2),attachmentIds=Array.Empty<long>() });
        var opportunity=(await created.Content.ReadFromJsonAsync<TrackingResponse>())!;

        var invalid=await As(factory,"Seller","unused").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=3,nextAction="Evaluar",followUpAt=DateTimeOffset.UtcNow.AddDays(3),reason=(string?)null,version=opportunity.Version });
        Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
        var advanced=await As(factory,"Seller","unused-2").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=1,nextAction="Levantar especificaciones",followUpAt=DateTimeOffset.UtcNow.AddDays(3),reason=(string?)null,version=opportunity.Version });
        Assert.Equal(HttpStatusCode.OK,advanced.StatusCode);
        var updated=(await advanced.Content.ReadFromJsonAsync<TrackingResponse>())!;Assert.Equal(1,updated.Stage);Assert.Single(updated.StageHistory);
        var postponedWithoutReason=await As(factory,"Seller","unused-3").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=5,nextAction="Retomar conversación",followUpAt=DateTimeOffset.UtcNow.AddDays(10),reason="",version=updated.Version });
        Assert.Equal(HttpStatusCode.BadRequest,postponedWithoutReason.StatusCode);
    }

    [Fact]
    public async Task Board_cannot_modify_tracking_and_lost_opportunity_is_terminal()
    {
        await using var factory=new ApiFactory();var seeded=await Seed(factory,VisitStatus.Closed);var seller=As(factory,"Seller","opportunity-lost-create");
        var created=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",new { title="Proyecto",description="Evaluar",estimatedAmount=(decimal?)null,priority=1,estimatedCloseDate=(string?)null,nextAction="Contactar",followUpAt=DateTimeOffset.UtcNow.AddDays(2),attachmentIds=Array.Empty<long>() });
        var opportunity=(await created.Content.ReadFromJsonAsync<TrackingResponse>())!;
        Assert.Equal(HttpStatusCode.Forbidden,(await As(factory,"Board","board-track").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=1,nextAction="Levantar",followUpAt=DateTimeOffset.UtcNow.AddDays(2),reason=(string?)null,version=opportunity.Version })).StatusCode);
        var lost=await As(factory,"Seller","lost-track").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=6,nextAction="",followUpAt=(DateTimeOffset?)null,reason="Cliente canceló el proyecto",version=opportunity.Version });
        var lostItem=(await lost.Content.ReadFromJsonAsync<TrackingResponse>())!;Assert.Equal(6,lostItem.Stage);
        Assert.Equal(HttpStatusCode.BadRequest,(await As(factory,"Seller","lost-reopen").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=1,nextAction="Reabrir",followUpAt=DateTimeOffset.UtcNow.AddDays(2),reason=(string?)null,version=lostItem.Version })).StatusCode);
    }

    [Fact]
    public async Task Detected_opportunity_can_move_directly_to_ready_to_quote()
    {
        using var remote = new QuoteValidationStub();
        await using var factory = new ApiFactory(configureServices: services =>
        {
            services.Configure<QuotesPortalOptions>(options =>
            {
                options.BaseUrl = "https://cotizaciones.test/api/integration";
                options.ApiToken = "test-token";
            });
            services.AddHttpClient<QuotesPortalCatalog>().ConfigurePrimaryHttpMessageHandler(() => remote);
        });
        var seeded = await Seed(factory, VisitStatus.Closed);
        var seller = As(factory, "Seller", "direct-quote-create");
        var created=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",new { title="Repuesto urgente",description="Cliente solicita cotización",estimatedAmount=(decimal?)null,priority=2,estimatedCloseDate=(string?)null,nextAction="Contactar",followUpAt=DateTimeOffset.UtcNow.AddDays(1),attachmentIds=Array.Empty<long>() });
        var opportunity=(await created.Content.ReadFromJsonAsync<TrackingResponse>())!;

        var response=await As(factory,"Seller","direct-quote-stage").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=4,nextAction="Preparar solicitud de cotización",followUpAt=DateTimeOffset.UtcNow.AddDays(1),reason=(string?)null,version=opportunity.Version });

        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        var updated=(await response.Content.ReadFromJsonAsync<TrackingResponse>())!;
        Assert.Equal(4,updated.Stage);
        Assert.Contains(updated.StageHistory,x=>x.FromStage==0&&x.ToStage==4);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Clients.SingleAsync(x=>x.Id==1)).ExternalId = 48;
            await db.SaveChangesAsync();
        }
        var quote = new { quoteType="Comercial", description="Repuesto urgente", contactName="Pedro Soto",
            contactPosition="Compras", contactEmail="pedro@example.test", version=updated.Version };
        var path = $"/api/oportunidades/{updated.Id}/solicitar-cotizacion";
        var unavailable = await seller.PostAsJsonAsync(path,quote);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        remote.Status = HttpStatusCode.OK;
        var unassigned = await seller.PostAsJsonAsync(path,quote);
        Assert.Equal(HttpStatusCode.Conflict, unassigned.StatusCode);
        var invalidContact = await seller.PostAsJsonAsync(path,new { quote.quoteType, quote.description, quote.contactName,
            quote.contactPosition, contactEmail="pedro@cliente", quote.version });
        Assert.Equal(HttpStatusCode.BadRequest, invalidContact.StatusCode);
        using (var before = factory.Services.CreateScope())
            Assert.Empty(await before.ServiceProvider.GetRequiredService<AppDbContext>().IntegrationOutbox.ToListAsync());
        remote.Assigned = true;
        var first = await seller.PostAsJsonAsync(path,quote);
        var repeated = await seller.PostAsJsonAsync(path,quote);
        Assert.Equal(HttpStatusCode.Accepted,first.StatusCode);
        Assert.Equal(HttpStatusCode.OK,repeated.StatusCode);
        var result = await repeated.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.True(result.GetProperty("replayed").GetBoolean());
        var reviewPath = $"/api/oportunidades/{updated.Id}/revisar-envio";
        async Task MarkRejected()
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var outbox = await db.IntegrationOutbox.Include(x => x.Opportunity).SingleAsync();
            outbox.Status = IntegrationDeliveryStatus.PermanentError;
            outbox.LastErrorCode = "idempotency_conflict";
            outbox.Opportunity!.QuoteStatus = "validation_error";
            await db.SaveChangesAsync();
        }

        await MarkRejected();
        var review = await seller.PostAsync(reviewPath, null);
        var draft = await review.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Repuesto urgente", draft.GetProperty("draft").GetProperty("description").GetString());
        var corrected = await seller.PostAsJsonAsync(path, new { quote.quoteType, description = "Repuesto corregido",
            quote.contactName, quote.contactPosition, quote.contactEmail, version = updated.Version + 1 });
        Assert.Equal(HttpStatusCode.Accepted, corrected.StatusCode);

        await MarkRejected();
        remote.Found = true;
        var recovery = await seller.PostAsync(reviewPath, null);
        Assert.True((await recovery.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("recovered").GetBoolean());

        using var check = factory.Services.CreateScope();
        Assert.Equal(1,await check.ServiceProvider.GetRequiredService<AppDbContext>()
            .IntegrationOutbox.CountAsync(x=>x.OpportunityId==updated.Id));
    }

    [Fact]
    public async Task Opportunity_transferred_to_quotes_rejects_new_tracking_actions()
    {
        await using var factory=new ApiFactory();var seeded=await Seed(factory,VisitStatus.Closed);var seller=As(factory,"Seller","closed-tracking-create");
        var created=await seller.PostAsJsonAsync($"/api/oportunidades/desde-visita/{seeded.VisitId}",new { title="Equipo",description="Cotizar equipo",estimatedAmount=(decimal?)null,priority=1,estimatedCloseDate=(string?)null,nextAction="Preparar solicitud",followUpAt=DateTimeOffset.UtcNow.AddDays(1),attachmentIds=Array.Empty<long>() });
        var opportunity=(await created.Content.ReadFromJsonAsync<TrackingResponse>())!;
        using(var scope=factory.Services.CreateScope()){var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();var item=await db.Opportunities.FindAsync(opportunity.Id);item!.QuoteStatus="received";item.QuoteNumber="ITS-SOL-000001";await db.SaveChangesAsync();}

        var response=await As(factory,"Seller","closed-tracking-update").PatchAsJsonAsync($"/api/oportunidades/{opportunity.Id}/seguimiento",new { stage=3,nextAction="Insistir al cliente",followUpAt=DateTimeOffset.UtcNow.AddDays(2),reason=(string?)null,version=opportunity.Version });

        Assert.Equal(HttpStatusCode.Conflict,response.StatusCode);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var item = (await db.Opportunities.FindAsync(opportunity.Id))!;
            item.QuoteStatus = "issued";
            await db.SaveChangesAsync();
        }
        var url = $"/api/oportunidades/{opportunity.Id}/seguimiento";
        var next = new { stage = 0, nextAction = "Confirmar recepción de la oferta",
            followUpAt = DateTimeOffset.UtcNow.AddDays(2), version = opportunity.Version };
        Assert.Equal(HttpStatusCode.Conflict, (await seller.PatchAsJsonAsync(url, next with { stage = 3 })).StatusCode);
        var saved = await seller.PatchAsJsonAsync(url, next);
        saved.EnsureSuccessStatusCode();
        using var payload = JsonDocument.Parse(await saved.Content.ReadAsStringAsync());
        Assert.Equal("issued", payload.RootElement.GetProperty("quoteStatus").GetString());
        Assert.Equal(next.nextAction, payload.RootElement.GetProperty("nextAction").GetString());

    }

    private static async Task<(long VisitId,long AttachmentId)> Seed(ApiFactory factory,VisitStatus status)
    {
        using var scope=factory.Services.CreateScope();var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit { ClientId=1,ContactId=1,SellerId=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-2),EndsAt=DateTimeOffset.UtcNow.AddHours(-1),Location="Faena",Objective="Revisar",PlannedActivities="Inspeccionar",Status=status };
        visit.Report=new VisitReport { Summary="Visita realizada",ActivitiesPerformed="Inspección",Needs="Cambio de impulsión",UpdatedById=1 };
        var attachment=new VisitAttachment { UploadedById=1,StoredName=$"{Guid.NewGuid():N}.pdf",OriginalName="levantamiento.pdf",ContentType="application/pdf",SizeBytes=120,Sha256=new string('A',64) };
        visit.Attachments.Add(attachment);db.Visits.Add(visit);await db.SaveChangesAsync();return(visit.Id,attachment.Id);
    }

    private static HttpClient As(ApiFactory factory,string role,string key){var client=factory.CreateClient();client.DefaultRequestHeaders.Add("X-Demo-Role",role);client.DefaultRequestHeaders.Add("Idempotency-Key",key);return client;}
    private sealed record OpportunityResponse(long Id,string Needs,List<AttachmentResponse> Attachments);
    private sealed record TrackingResponse(long Id,int Stage,long Version,List<StageHistoryResponse> StageHistory);
    private sealed record StageHistoryResponse(long Id,int FromStage,int ToStage);
    private sealed record AttachmentResponse(long Id,string OriginalName);

    private sealed class QuoteValidationStub : HttpMessageHandler
    {
        public HttpStatusCode Status { get; set; } = HttpStatusCode.ServiceUnavailable;
        public bool Assigned { get; set; }
        public bool Found { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (request.RequestUri!.AbsolutePath == "/api/integration/v1/quote-requests/by-key")
            {
                Assert.Contains("key=opportunity-", request.RequestUri.Query);
                return Task.FromResult(Found
                    ? new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new {
                        contractVersion = "1.0", internalId = 44, number = "ITS-SOL-004016",
                        status = "received", receivedAt = DateTimeOffset.UtcNow.ToString("O"),
                        correlationId = "corr-1", replayed = true }) }
                    : new HttpResponseMessage(HttpStatusCode.NotFound) { Content = JsonContent.Create(new {
                        code = "quote_request_not_found" }) });
            }
            Assert.Equal("/api/integration/v1/snapshot", request.RequestUri.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(Status)
            {
                Content = JsonContent.Create(new MasterSnapshot("1.0", DateTimeOffset.UtcNow,
                    [new(48, "Cliente Prueba", "", true, [])],
                    [new(1, "Vendedor Prueba", "seller@example.test", null, null, null, true)],
                    Assigned ? [new("seller@example.test", [48])] : []))
            });
        }
    }
}
