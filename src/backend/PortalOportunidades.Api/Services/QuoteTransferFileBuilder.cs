using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PortalOportunidades.Api.Data;

namespace PortalOportunidades.Api.Services;

public sealed record QuoteTransferFile(string SourceId,string FileName,string ContentType,byte[] Content,string Sha256);

public interface IQuoteTransferFileBuilder
{
    Task<IReadOnlyList<QuoteTransferFile>> BuildAsync(long opportunityId,CancellationToken cancellationToken);
}

public sealed class QuoteTransferFileBuilder(AppDbContext db,IOptions<AttachmentStorageOptions> configuration,IWebHostEnvironment environment):IQuoteTransferFileBuilder
{
    private readonly AttachmentStorageOptions options=configuration.Value;
    private string RootPath=>Path.GetFullPath(Path.IsPathRooted(options.RootPath)?options.RootPath:Path.Combine(environment.ContentRootPath,options.RootPath));

    public async Task<IReadOnlyList<QuoteTransferFile>> BuildAsync(long opportunityId,CancellationToken cancellationToken)
    {
        var opportunity=await db.Opportunities.AsNoTracking()
            .Include(x=>x.Attachments).ThenInclude(x=>x.VisitAttachment)
            .SingleAsync(x=>x.Id==opportunityId,cancellationToken);
        var visit=await db.Visits.AsNoTracking().Include(x=>x.Client).Include(x=>x.Contact).Include(x=>x.Report).SingleAsync(x=>x.Id==opportunity.VisitId,cancellationToken);
        var seller=await db.Users.AsNoTracking().Where(x=>x.Id==visit.SellerId).Select(x=>x.DisplayName).SingleOrDefaultAsync(cancellationToken)??"Vendedor";
        var files=new List<QuoteTransferFile>();
        foreach(var linked in opportunity.Attachments.OrderBy(x=>x.VisitAttachmentId))
        {
            var attachment=linked.VisitAttachment;
            if(attachment is null)continue;
            var path=Path.Combine(RootPath,attachment.StoredName);
            var content=await File.ReadAllBytesAsync(path,cancellationToken);
            var sha=Convert.ToHexString(SHA256.HashData(content)).ToLowerInvariant();
            if(!sha.Equals(attachment.Sha256,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException($"Attachment {attachment.Id} failed integrity validation.");
            files.Add(new QuoteTransferFile($"visit-attachment-{attachment.Id}",attachment.OriginalName,attachment.ContentType,content,sha));
        }
        var report=SimpleVisitReportPdf.Build(visit.Id,visit.Client?.TradeName??visit.Client?.BusinessName??"Cliente",visit.Contact?.FullName,seller,visit.StartsAt,visit.Location,visit.Objective,visit.PlannedActivities,visit.Report);
        files.Add(new QuoteTransferFile($"visit-report-{visit.Id}",$"informe-visita-{visit.Id}.pdf","application/pdf",report,Convert.ToHexString(SHA256.HashData(report)).ToLowerInvariant()));
        return files;
    }
}

internal static class SimpleVisitReportPdf
{
    public static byte[] Build(long visitId,string client,string? contact,string seller,DateTimeOffset startsAt,string location,string objective,string activities,Domain.VisitReport? report)
    {
        var lines=new[]
        {
            "IT SOLUTIONS - INFORME DE VISITA",$"Visita #{visitId}",$"Cliente: {client}",$"Contacto: {contact??"Sin contacto especifico"}",$"Vendedor: {seller}",$"Fecha: {startsAt:dd-MM-yyyy HH:mm}",$"Lugar: {location}","",$"Objetivo: {objective}",$"Actividades planificadas: {activities}","","INFORME",$"Resumen: {report?.Summary}",$"Actividades realizadas: {report?.ActivitiesPerformed}",$"Necesidades detectadas: {report?.Needs}",$"Acuerdos: {report?.Agreements}",$"Proximos pasos: {report?.NextSteps}",$"Observaciones: {report?.Observations}"
        }.SelectMany(Wrap).ToArray();
        var content=new StringBuilder("BT /F1 10 Tf 50 790 Td 14 TL\n");
        foreach(var line in lines.Take(52))content.Append('(').Append(Escape(line)).Append(") Tj T*\n");
        content.Append("ET");
        var stream=Encoding.Latin1.GetBytes(content.ToString());
        var objects=new[]
        {
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            $"<< /Length {stream.Length} >>\nstream\n{Encoding.Latin1.GetString(stream)}\nendstream"
        };
        using var output=new MemoryStream();using var writer=new StreamWriter(output,Encoding.Latin1,leaveOpen:true){NewLine="\n"};
        writer.Write("%PDF-1.4\n");writer.Flush();var offsets=new List<long>{0};
        for(var index=0;index<objects.Length;index++){offsets.Add(output.Position);writer.Write($"{index+1} 0 obj\n{objects[index]}\nendobj\n");writer.Flush();}
        var xref=output.Position;writer.Write($"xref\n0 {objects.Length+1}\n0000000000 65535 f \n");foreach(var offset in offsets.Skip(1))writer.Write($"{offset:0000000000} 00000 n \n");writer.Write($"trailer << /Size {objects.Length+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF");writer.Flush();return output.ToArray();
    }

    private static IEnumerable<string> Wrap(string? value)
    {
        var text=Ascii(value??"");if(text.Length==0)return [""];
        var result=new List<string>();while(text.Length>90){var cut=text.LastIndexOf(' ',90);if(cut<1)cut=90;result.Add(text[..cut]);text=text[cut..].TrimStart();}result.Add(text);return result;
    }
    private static string Ascii(string value)=>value.Normalize(NormalizationForm.FormD).Where(x=>System.Globalization.CharUnicodeInfo.GetUnicodeCategory(x)!=System.Globalization.UnicodeCategory.NonSpacingMark).Aggregate(new StringBuilder(),(builder,x)=>builder.Append(x<=255?x:'?')).ToString().Normalize(NormalizationForm.FormC);
    private static string Escape(string value)=>value.Replace("\\","\\\\").Replace("(","\\(").Replace(")","\\)");
}
