using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Security;
using PortalOportunidades.Api.Services;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Tests;

public sealed class VisitAttachmentTests
{
    [Fact]
    public async Task Assigned_seller_uploads_real_png_and_authorized_roles_download_it()
    {
        await using var factory=new ApiFactory();
        var visitId=SeedStartedVisit(factory);
        var bytes=new byte[]{0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,1,2,3,4};
        using var form=new MultipartFormDataContent();
        var content=new ByteArrayContent(bytes); content.Headers.ContentType=new MediaTypeHeaderValue("image/png");
        form.Add(content,"file","placa-equipo.png"); form.Add(new StringContent("Placa del equipo inspeccionado"),"description");

        var upload=await As(factory,"Seller").PostAsync($"/api/visitas/{visitId}/adjuntos",form);

        Assert.Equal(HttpStatusCode.Created,upload.StatusCode);
        using var json=JsonDocument.Parse(await upload.Content.ReadAsStringAsync());
        var attachmentId=json.RootElement.GetProperty("id").GetInt64();
        Assert.Equal("image/png",json.RootElement.GetProperty("contentType").GetString());
        var download=await As(factory,"CommercialManager").GetAsync($"/api/visitas/{visitId}/adjuntos/{attachmentId}");
        Assert.Equal(HttpStatusCode.OK,download.StatusCode);
        Assert.Equal(bytes,await download.Content.ReadAsByteArrayAsync());
        Assert.Equal("image/png",download.Content.Headers.ContentType?.MediaType);
        using var detail=JsonDocument.Parse(await As(factory,"Board").GetStringAsync($"/api/visitas/{visitId}"));
        Assert.Single(detail.RootElement.GetProperty("attachments").EnumerateArray());
        Assert.Equal(HttpStatusCode.NoContent,(await As(factory,"Seller").DeleteAsync($"/api/visitas/{visitId}/adjuntos/{attachmentId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,(await As(factory,"Board").GetAsync($"/api/visitas/{visitId}/adjuntos/{attachmentId}")).StatusCode);
    }

    [Fact]
    public async Task Spoofed_file_is_rejected_and_manager_cannot_upload()
    {
        await using var factory=new ApiFactory();
        var visitId=SeedStartedVisit(factory);
        using var sellerForm=Form(new byte[]{1,2,3,4},"evidencia.png");
        Assert.Equal(HttpStatusCode.BadRequest,(await As(factory,"Seller").PostAsync($"/api/visitas/{visitId}/adjuntos",sellerForm)).StatusCode);
        using var managerForm=Form(new byte[]{0x25,0x50,0x44,0x46,0x2D,1},"informe.pdf");
        Assert.Equal(HttpStatusCode.Forbidden,(await As(factory,"CommercialManager").PostAsync($"/api/visitas/{visitId}/adjuntos",managerForm)).StatusCode);
    }

    [Fact]
    public async Task Visit_accepts_at_most_ten_photos()
    {
        await using var factory=new ApiFactory();
        var visitId=SeedStartedVisit(factory);
        using(var scope=factory.Services.CreateScope())
        {
            var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
            for(var index=0;index<10;index++)db.VisitAttachments.Add(new VisitAttachment { VisitId=visitId,UploadedById=1,StoredName=$"{Guid.NewGuid():N}.png",OriginalName=$"foto-{index}.png",ContentType="image/png",SizeBytes=12,Sha256=new string((char)('a'+index),64) });
            await db.SaveChangesAsync();
        }
        using var form=Form(new byte[]{0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,1},"foto-11.png");

        var response=await As(factory,"Seller").PostAsync($"/api/visitas/{visitId}/adjuntos",form);

        Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode);
    }

    [Fact]
    public async Task Cancellation_during_copy_removes_partial_upload()
    {
        await using var factory = new ApiFactory();
        var visitId = SeedStartedVisit(factory);
        using var scope = factory.Services.CreateScope();
        using var cancellation = new CancellationTokenSource();
        using var stream = new CancellingStream(cancellation);
        var file = new FormFile(stream, 0, 10, "file", "foto.png");
        var service = scope.ServiceProvider.GetRequiredService<VisitAttachmentService>();
        var actor = new CurrentActor(1, "seller", "Seller", UserRole.Seller);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            service.UploadAsync(visitId, file, null, actor, cancellation.Token));
        var storage = scope.ServiceProvider.GetRequiredService<IOptions<AttachmentStorageOptions>>();
        Assert.Empty(Directory.GetFiles(storage.Value.RootPath));
        Assert.Empty(scope.ServiceProvider.GetRequiredService<AppDbContext>().VisitAttachments);
    }

    private sealed class CancellingStream(CancellationTokenSource source) : MemoryStream(new byte[10])
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            source.Cancel();
            return ValueTask.FromCanceled<int>(source.Token);
        }
        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        {
            source.Cancel();
            return Task.FromCanceled<int>(source.Token);
        }
    }

    private static MultipartFormDataContent Form(byte[] bytes,string name){var form=new MultipartFormDataContent();form.Add(new ByteArrayContent(bytes),"file",name);return form;}
    private static HttpClient As(ApiFactory factory,string role){var client=factory.CreateClient();client.DefaultRequestHeaders.Add("X-Demo-Role",role);return client;}
    private static long SeedStartedVisit(ApiFactory factory)
    {
        using var scope=factory.Services.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var visit=new Visit{ClientId=1,SellerId=1,CreatedById=1,StartsAt=DateTimeOffset.UtcNow.AddHours(-1),EndsAt=DateTimeOffset.UtcNow.AddHours(1),Location="Faena",Objective="Levantar información",PlannedActivities="Inspección",Status=VisitStatus.InExecution};
        db.Visits.Add(visit);db.SaveChanges();return visit.Id;
    }
}
