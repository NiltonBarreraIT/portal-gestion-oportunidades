using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public sealed class AttachmentStorageOptions
{
    public string RootPath { get; set; } = "data/visit-attachments";
    public long MaxFileBytes { get; set; } = 10 * 1024 * 1024;
}

public enum AttachmentError { None, NotFound, Forbidden, TooEarly, VisitNotOperable, Empty, TooLarge, UnsupportedType, PhotoLimitReached, InvalidDescription, StorageFailure }
public sealed record AttachmentResult(AttachmentError Error, VisitAttachment? Attachment = null, string? Path = null);

public sealed class VisitAttachmentService(AppDbContext db, AuditRecorder audit, IOptions<AttachmentStorageOptions> configuration, IWebHostEnvironment environment, ILogger<VisitAttachmentService> logger)
{
    private readonly AttachmentStorageOptions options = configuration.Value;
    private string RootPath => Path.GetFullPath(Path.IsPathRooted(options.RootPath) ? options.RootPath : Path.Combine(environment.ContentRootPath, options.RootPath));

    public async Task<AttachmentResult> UploadAsync(long visitId, IFormFile file, string? description, CurrentActor actor, CancellationToken cancellationToken)
    {
        var visit = await db.Visits.SingleOrDefaultAsync(x => x.Id == visitId, cancellationToken);
        if (visit is null || actor.Role == UserRole.Seller && visit.SellerId != actor.Id) return new(AttachmentError.NotFound);
        if (actor.Role != UserRole.Seller) return new(AttachmentError.Forbidden);
        if (DateTimeOffset.UtcNow < visit.StartsAt) return new(AttachmentError.TooEarly);
        if (visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending)) return new(AttachmentError.VisitNotOperable);
        description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        if (description?.Length > 500) return new(AttachmentError.InvalidDescription);
        if (file.Length <= 0) return new(AttachmentError.Empty);
        if (file.Length > options.MaxFileBytes) return new(AttachmentError.TooLarge);

        string? uncommittedPath = null;
        var temporaryPath = Path.Combine(RootPath, $".{Guid.NewGuid():N}.upload");
        try
        {
            Directory.CreateDirectory(RootPath);
            await using (var target = new FileStream(temporaryPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, FileOptions.Asynchronous | FileOptions.WriteThrough))
                await file.CopyToAsync(target, cancellationToken);
            var info = new FileInfo(temporaryPath);
            if (info.Length <= 0 || info.Length > options.MaxFileBytes) return new(info.Length <= 0 ? AttachmentError.Empty : AttachmentError.TooLarge);

            var detected = await DetectAsync(temporaryPath, cancellationToken);
            if (detected is null) return new(AttachmentError.UnsupportedType);
            if (detected.Value.ContentType.StartsWith("image/",StringComparison.OrdinalIgnoreCase) &&
                await db.VisitAttachments.CountAsync(x=>x.VisitId==visitId&&x.ContentType.StartsWith("image/"),cancellationToken)>=10)
                return new(AttachmentError.PhotoLimitReached);
            var storedName = $"{Guid.NewGuid():N}{detected.Value.Extension}";
            var finalPath = Path.Combine(RootPath, storedName);
            File.Move(temporaryPath, finalPath);
            uncommittedPath = finalPath;
            var hash = await HashAsync(finalPath, cancellationToken);
            var originalName = Path.GetFileName(file.FileName).Trim();
            if (string.IsNullOrWhiteSpace(originalName)) originalName = $"archivo{detected.Value.Extension}";
            if (originalName.Length > 255) originalName = originalName[..255];

            var attachment = new VisitAttachment { VisitId=visitId, UploadedById=actor.Id, StoredName=storedName, OriginalName=originalName, ContentType=detected.Value.ContentType, SizeBytes=info.Length, Sha256=hash, Description=description };
            db.VisitAttachments.Add(attachment);
            audit.Record(actor,"visit.attachment_uploaded","VisitAttachment",storedName,visitId,new{attachment.OriginalName,attachment.ContentType,attachment.SizeBytes,attachment.Sha256});
            await db.SaveChangesAsync(cancellationToken);
            uncommittedPath = null;
            return new(AttachmentError.None, attachment, finalPath);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception)
        {
            logger.LogError(exception,"Could not persist attachment for visit {VisitId}",visitId);
            return new(AttachmentError.StorageFailure);
        }
        finally
        {
            CleanUp(uncommittedPath ?? temporaryPath, visitId);
        }
    }

    private void CleanUp(string path, long visitId)
    {
        try { File.Delete(path); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(error, "No fue posible limpiar un archivo de la visita {VisitId}", visitId);
        }
    }

    public async Task<AttachmentResult> OpenAsync(long visitId, long attachmentId, CurrentActor actor, CancellationToken cancellationToken)
    {
        var attachment = await db.VisitAttachments.AsNoTracking().Include(x=>x.Visit).SingleOrDefaultAsync(x=>x.Id==attachmentId&&x.VisitId==visitId,cancellationToken);
        if (attachment?.Visit is null || actor.Role==UserRole.Seller&&attachment.Visit.SellerId!=actor.Id) return new(AttachmentError.NotFound);
        var path = Path.Combine(RootPath,attachment.StoredName);
        return File.Exists(path) ? new(AttachmentError.None,attachment,path) : new(AttachmentError.StorageFailure);
    }

    public async Task<AttachmentResult> DeleteAsync(long visitId, long attachmentId, CurrentActor actor, CancellationToken cancellationToken)
    {
        var attachment=await db.VisitAttachments.Include(x=>x.Visit).SingleOrDefaultAsync(x=>x.Id==attachmentId&&x.VisitId==visitId,cancellationToken);
        if(attachment?.Visit is null||actor.Role==UserRole.Seller&&attachment.Visit.SellerId!=actor.Id)return new(AttachmentError.NotFound);
        if(actor.Role!=UserRole.Seller)return new(AttachmentError.Forbidden);
        if(attachment.Visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending))return new(AttachmentError.VisitNotOperable);
        var path=Path.Combine(RootPath,attachment.StoredName);
        db.VisitAttachments.Remove(attachment);
        audit.Record(actor,"visit.attachment_deleted","VisitAttachment",attachment.Id.ToString(),visitId,new{attachment.OriginalName,attachment.Sha256});
        await db.SaveChangesAsync(cancellationToken);
        try { if(File.Exists(path))File.Delete(path); }
        catch(Exception exception){logger.LogWarning(exception,"Attachment metadata {AttachmentId} was deleted but file cleanup failed",attachmentId);}
        return new(AttachmentError.None,attachment);
    }

    private static async Task<(string ContentType,string Extension)?> DetectAsync(string path, CancellationToken cancellationToken)
    {
        var header=new byte[8]; await using var stream=File.OpenRead(path); var read=await stream.ReadAsync(header,cancellationToken);
        if(read>=5&&header[0]==0x25&&header[1]==0x50&&header[2]==0x44&&header[3]==0x46&&header[4]==0x2D)return("application/pdf",".pdf");
        if(read>=3&&header[0]==0xFF&&header[1]==0xD8&&header[2]==0xFF)return("image/jpeg",".jpg");
        if(read>=8&&header.SequenceEqual(new byte[]{0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A}))return("image/png",".png");
        return null;
    }
    private static async Task<string> HashAsync(string path,CancellationToken cancellationToken){await using var stream=File.OpenRead(path);return Convert.ToHexString(await SHA256.HashDataAsync(stream,cancellationToken)).ToLowerInvariant();}
}
