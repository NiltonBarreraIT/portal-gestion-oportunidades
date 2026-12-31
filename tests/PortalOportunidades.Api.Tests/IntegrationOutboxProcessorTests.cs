using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Services;

namespace PortalOportunidades.Api.Tests;

public sealed class IntegrationOutboxProcessorTests
{
    [Fact]
    public async Task Successful_delivery_marks_outbox_received_and_updates_opportunity()
    {
        await using var db=Database("outbox-success");
        var opportunity=Opportunity();
        db.Opportunities.Add(opportunity);
        db.IntegrationOutbox.Add(Outbox(opportunity));
        await db.SaveChangesAsync();
        using var http=new HttpClient(new Handler(request=>new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content=new StringContent(request.RequestUri!.AbsolutePath.EndsWith("/attachments")
                ?"{\"contractVersion\":\"1.0\",\"attachmentId\":7,\"originalName\":\"informe.pdf\",\"replayed\":false}"
                :"{\"contractVersion\":\"1.0\",\"internalId\":44,\"number\":\"ITS-SOL-004016\",\"status\":\"pendiente_asignacion\",\"receivedAt\":\"Sun, 13 Dec 2026 03:02:05 GMT\",\"correlationId\":\"corr-1\",\"replayed\":false}",Encoding.UTF8,"application/json")
        }));
        var processor=Processor(db,http);

        Assert.True(await processor.ProcessNextAsync(CancellationToken.None));

        var sent=await db.IntegrationOutbox.SingleAsync();
        Assert.Equal(IntegrationDeliveryStatus.Received,sent.Status);
        Assert.Equal("attachments_transferred",sent.LastErrorCode);
        Assert.Equal(1,sent.Attempts);
        Assert.Equal(44,opportunity.QuoteRequestId);
        Assert.Equal("ITS-SOL-004016",opportunity.QuoteNumber);
        Assert.Equal("received",opportunity.QuoteStatus);
        Assert.Null(opportunity.QuoteLastError);
        Assert.Single(db.AuditLogs);
    }

    [Fact]
    public async Task Rejected_contact_reference_is_recovered_and_both_documents_are_uploaded()
    {
        await using var db = Database("outbox-contact-recovery");
        var opportunity = Opportunity();
        var outbox = Outbox(opportunity);
        var payload = JsonSerializer.Deserialize<QuotePortalRequest>(outbox.PayloadJson)!;
        outbox.PayloadJson = JsonSerializer.Serialize(payload with { Contact = payload.Contact with { Id = 73 } });
        outbox.Status = IntegrationDeliveryStatus.PermanentError;
        outbox.LastErrorCode = "contact_not_found";
        db.IntegrationOutbox.Add(outbox);
        await db.SaveChangesAsync();
        var uploads = new List<string>();
        using var http = new HttpClient(new Handler(request =>
        {
            if (request.Content is MultipartFormDataContent multipart)
            {
                uploads.Add(Assert.Single(multipart, part => part.Headers.ContentDisposition?.FileName is not null)
                    .Headers.ContentDisposition!.FileName!.Trim('"'));
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("""{"contractVersion":"1.0","attachmentId":7,"originalName":"informe.pdf","replayed":false}""", Encoding.UTF8, "application/json")
                };
            }

            using var data = JsonDocument.Parse(request.Content!.ReadAsStringAsync().GetAwaiter().GetResult());
            var contact = data.RootElement.GetProperty("contact");
            Assert.True(!contact.TryGetProperty("id", out var contactId) || contactId.ValueKind == JsonValueKind.Null);
            Assert.Equal(49, data.RootElement.GetProperty("clientId").GetInt64());
            Assert.Equal("mario@cliente.cl", contact.GetProperty("email").GetString());
            Assert.Equal(outbox.IdempotencyKey, Assert.Single(request.Headers.GetValues("Idempotency-Key")));
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"contractVersion":"1.0","internalId":44,"number":"ITS-SOL-004016","status":"pendiente_asignacion","receivedAt":"Sun, 13 Dec 2026 03:02:05 GMT","correlationId":"corr-1","replayed":false}""", Encoding.UTF8, "application/json")
            };
        }));

        Assert.True(await Processor(db, http).ProcessNextAsync(CancellationToken.None));
        Assert.Equal(new[] { "informe.pdf", "evidencia.png" }, uploads);
        Assert.Equal(IntegrationDeliveryStatus.Received, outbox.Status);
        Assert.Equal("attachments_transferred", outbox.LastErrorCode);
        Assert.Equal(44, opportunity.QuoteRequestId);
    }

    [Fact]
    public async Task Recovered_folio_only_retries_attachment_transfers()
    {
        await using var db = Database("outbox-recovered-folio");
        var opportunity = Opportunity();
        opportunity.QuoteRequestId = 44;
        opportunity.QuoteNumber = "ITS-SOL-004016";
        opportunity.QuoteRequestedAt = DateTimeOffset.UtcNow;
        var outbox = Outbox(opportunity);
        db.IntegrationOutbox.Add(outbox);
        await db.SaveChangesAsync();
        var uploads = 0;
        using var http = new HttpClient(new Handler(request =>
        {
            Assert.EndsWith("/44/attachments", request.RequestUri!.AbsolutePath);
            uploads++;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"contractVersion":"1.0","attachmentId":7,"originalName":"informe.pdf","replayed":true}""", Encoding.UTF8, "application/json")
            };
        }));
        Assert.True(await Processor(db, http).ProcessNextAsync(CancellationToken.None));
        Assert.Equal(2, uploads);
        Assert.Equal("attachments_transferred", outbox.LastErrorCode);
    }

    [Fact]
    public async Task Temporary_failure_is_persisted_and_scheduled_for_retry()
    {
        await using var db=Database("outbox-retry");
        var opportunity=Opportunity();
        db.Opportunities.Add(opportunity);
        db.IntegrationOutbox.Add(Outbox(opportunity));
        await db.SaveChangesAsync();
        using var http=new HttpClient(new Handler(_=>throw new HttpRequestException("network unavailable")));
        var processor=Processor(db,http);
        var before=DateTimeOffset.UtcNow;

        Assert.True(await processor.ProcessNextAsync(CancellationToken.None));

        var failed=await db.IntegrationOutbox.SingleAsync();
        Assert.Equal(IntegrationDeliveryStatus.TemporaryError,failed.Status);
        Assert.Equal(1,failed.Attempts);
        Assert.True(failed.NextAttemptAt>before);
        Assert.Equal("temporary_error",opportunity.QuoteStatus);
        Assert.Equal("Cotizaciones no respondió. El envío se reintentará automáticamente.",opportunity.QuoteLastError);
    }

    [Theory]
    [InlineData(403, IntegrationDeliveryStatus.PermanentError)]
    [InlineData(422, IntegrationDeliveryStatus.PermanentError)]
    [InlineData(429, IntegrationDeliveryStatus.TemporaryError)]
    [InlineData(503, IntegrationDeliveryStatus.TemporaryError)]
    public async Task Remote_status_controls_retry(int status, IntegrationDeliveryStatus expected)
    {
        await using var db = Database("outbox-http");
        var opportunity = Opportunity();
        db.Opportunities.Add(opportunity);
        db.IntegrationOutbox.Add(Outbox(opportunity));
        await db.SaveChangesAsync();
        using var http = new HttpClient(new Handler(_ => new HttpResponseMessage((HttpStatusCode)status)
        {
            Content = new StringContent("Upstream error")
        }));
        var processor = Processor(db, http);
        Assert.True(await processor.ProcessNextAsync(CancellationToken.None));
        var item = await db.IntegrationOutbox.SingleAsync();
        Assert.Equal(expected, item.Status);
        if (expected == IntegrationDeliveryStatus.TemporaryError)
            Assert.True(item.NextAttemptAt > DateTimeOffset.UtcNow);
        Assert.False(await processor.ProcessNextAsync(CancellationToken.None));
    }

    private static AppDbContext Database(string prefix)=>new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase($"{prefix}-{Guid.NewGuid()}").Options);
    private static IntegrationOutboxProcessor Processor(AppDbContext db,HttpClient http)=>new(db,new QuotesPortalCatalog(http,Options.Create(new QuotesPortalOptions { BaseUrl="https://cotizaciones.test/api/integration",ApiToken="shared-token" }),NullLogger<QuotesPortalCatalog>.Instance,new QuotesPortalSyncGate()),new StubFiles(),NullLogger<IntegrationOutboxProcessor>.Instance);
    private static Opportunity Opportunity()=>new() { Id=9,VisitId=5,ClientId=4,SellerId=3,CreatedById=3,Title="Sensores",Description="Cotizar sensores",Needs="Sensores de presión",NextAction="Enviar cotización",FollowUpAt=DateTimeOffset.UtcNow.AddDays(1),Stage=OpportunityStage.ReadyToQuote };
    private static IntegrationOutbox Outbox(Opportunity opportunity)
    {
        var payload=new QuotePortalRequest("1.0",opportunity.Id,49,"Comercial",null,"seller@example.test","Cotizar sensores",new QuotePortalContact(null,"Mario Ahumada","Ingeniero","mario@cliente.cl",null));
        return new IntegrationOutbox { Opportunity=opportunity,PayloadJson=JsonSerializer.Serialize(payload),IdempotencyKey="opportunity-9-v1",CorrelationId="corr-1",NextAttemptAt=DateTimeOffset.UtcNow.AddSeconds(-1) };
    }

    private sealed class Handler(Func<HttpRequestMessage,HttpResponseMessage> response):HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancellationToken)=>Task.FromResult(response(request));
    }
    private sealed class StubFiles:IQuoteTransferFileBuilder
    {
        public Task<IReadOnlyList<QuoteTransferFile>> BuildAsync(long opportunityId,CancellationToken cancellationToken)=>Task.FromResult<IReadOnlyList<QuoteTransferFile>>([new("visit-report-5","informe.pdf","application/pdf","pdf"u8.ToArray(),"7692c3ad3540bb803c020b3aee66cd8887123234ea0c6e7143c0add73ff431ed"), new("visit-attachment-1","evidencia.png","image/png","image"u8.ToArray(),"test-sha")]);
    }
}
