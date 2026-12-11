using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;

namespace PortalOportunidades.Api.Services;

public enum ReportMutationError { None, NotFound, Forbidden, TooEarly, VisitNotOperable, Invalid }
public sealed record SaveVisitReportRequest(string? Summary, string? ActivitiesPerformed, string? Needs, string? Agreements, string? NextSteps, string? Observations);
public sealed record ReportMutationResult(ReportMutationError Error, VisitReportDto? Report = null, VisitStatus? VisitStatus = null);

public sealed class VisitReportService(AppDbContext db, AuditRecorder audit)
{
    public async Task<ReportMutationResult> SaveAsync(long visitId, SaveVisitReportRequest request, CurrentActor actor, CancellationToken token)
    {
        var visit = await db.Visits.Include(x => x.Report).SingleOrDefaultAsync(x => x.Id == visitId, token);
        if (visit is null || actor.Role == UserRole.Seller && visit.SellerId != actor.Id) return new(ReportMutationError.NotFound);
        if (actor.Role != UserRole.Seller) return new(ReportMutationError.Forbidden);
        if (DateTimeOffset.UtcNow < visit.StartsAt) return new(ReportMutationError.TooEarly);
        if (visit.Status is not (VisitStatus.Approved or VisitStatus.InPreparation or VisitStatus.InExecution or VisitStatus.ReportPending)) return new(ReportMutationError.VisitNotOperable);

        if (request.Summary?.Length>4000||request.ActivitiesPerformed?.Length>8000||request.Needs?.Length>8000||request.Agreements?.Length>8000||request.NextSteps?.Length>4000||request.Observations?.Length>4000) return new(ReportMutationError.Invalid);
        var now = DateTimeOffset.UtcNow;
        var report = visit.Report;
        if (report is null)
        {
            report = new VisitReport { VisitId=visit.Id, UpdatedById=actor.Id, CreatedAt=now };
            db.VisitReports.Add(report);
        }
        report.Summary=Clean(request.Summary); report.ActivitiesPerformed=Clean(request.ActivitiesPerformed); report.Needs=Clean(request.Needs);
        report.Agreements=Clean(request.Agreements); report.NextSteps=Clean(request.NextSteps); report.Observations=Clean(request.Observations);
        report.UpdatedById=actor.Id; report.UpdatedAt=now;
        if (now >= visit.EndsAt) visit.Status=VisitStatus.ReportPending;
        else if (visit.Status is VisitStatus.Approved or VisitStatus.InPreparation) visit.Status=VisitStatus.InExecution;
        audit.Record(actor,"visit.report_saved","Visit",visit.Id.ToString(),visit.Id,new { section="report" });
        await db.SaveChangesAsync(token);
        return new(ReportMutationError.None,Dto(report),visit.Status);
    }

    private static string Clean(string? value)=>value?.Trim()??"";
    private static VisitReportDto Dto(VisitReport report)=>new(report.Id,report.Summary,report.ActivitiesPerformed,report.Needs,report.Agreements,report.NextSteps,report.Observations,report.UpdatedAt);
}
