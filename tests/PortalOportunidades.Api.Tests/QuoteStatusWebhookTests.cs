using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class QuoteStatusWebhookTests
{
    [Fact]
    public async Task Applies_valid_signed_event_once_and_ignores_duplicate()
    {
        using var factory = new ApiFactory();
        var opportunityId = await SeedOpportunity(factory, 123, "correlation-44");
        var client = factory.CreateClient();
        var body = JsonSerializer.Serialize(new
        {
            contractVersion = "1.0",
            eventId = "event-44-1",
            eventType = "quote.status.changed",
            internalId = 123,
            number = "ITS-SOL-001234",
            correlationId = "correlation-44",
            status = "in_preparation",
            sourceStatus = "en_cotizacion/borrador",
            reason = (string?)null,
            changedAt = "2026-12-13T12:00:00Z",
            version = 1,
            url = "https://cotizaciones.example.test/quote/123"
        });

        var first = await Send(client, body, "webhook-secret");
        var duplicate = await Send(client, body, "webhook-secret");

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, duplicate.StatusCode);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var opportunity = await db.Opportunities.SingleAsync(x => x.Id == opportunityId);
        Assert.Equal("in_preparation", opportunity.QuoteStatus);
        Assert.Equal(1, opportunity.QuoteRemoteVersion);
        Assert.Single(await db.QuoteStatusSyncEvents.ToListAsync());
    }

    [Fact]
    public async Task Rejects_invalid_signature_without_changing_opportunity()
    {
        using var factory = new ApiFactory();
        var opportunityId = await SeedOpportunity(factory, 123, "correlation-44");
        var client = factory.CreateClient();
        var body = "{\"contractVersion\":\"1.0\",\"eventId\":\"invalid\"}";

        var response = await Send(client, body, "wrong-secret");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Null((await db.Opportunities.SingleAsync(x => x.Id == opportunityId)).QuoteRemoteVersion);
        Assert.Empty(await db.QuoteStatusSyncEvents.ToListAsync());
    }

    [Theory]
    [InlineData(long.MaxValue)]
    [InlineData(long.MinValue)]
    public async Task Rejects_timestamp_outside_calendar(long timestamp)
    {
        using var factory = new ApiFactory();
        using var response = await Send(factory.CreateClient(), "{}", "webhook-secret", timestamp.ToString());
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Rejects_oversized_event()
    {
        using var factory = new ApiFactory();
        using var response = await Send(factory.CreateClient(), new string(' ', 65537), "webhook-secret");
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    private static async Task<HttpResponseMessage> Send(HttpClient client, string body, string secret, string? timestamp = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/integration/v1/quote-status-events")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json")
        };
        timestamp ??= DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
        request.Headers.Add("X-Webhook-Timestamp", timestamp);
        request.Headers.Add("X-Webhook-Signature", Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(body))));
        return await client.SendAsync(request);
    }

    private static async Task<long> SeedOpportunity(ApiFactory factory, long quoteId, string correlationId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit = new Visit
        {
            ClientId = 1, SellerId = 1, CreatedById = 1,
            StartsAt = DateTimeOffset.UtcNow, EndsAt = DateTimeOffset.UtcNow.AddHours(1),
            Location = "Cliente", Objective = "Revisar", PlannedActivities = "Validar",
            Status = VisitStatus.Closed
        };
        db.Visits.Add(visit);
        await db.SaveChangesAsync();
        var opportunity = new Opportunity
        {
            VisitId = visit.Id, ClientId = 1, SellerId = 1, CreatedById = 1,
            Title = "Proyecto", Description = "Descripción", Needs = "Necesidad",
            NextAction = "Transferida", FollowUpAt = DateTimeOffset.UtcNow,
            QuoteRequestId = quoteId, QuoteNumber = "ITS-SOL-001234",
            QuoteStatus = "received", QuoteCorrelationId = correlationId
        };
        db.Opportunities.Add(opportunity);
        await db.SaveChangesAsync();
        return opportunity.Id;
    }
}
