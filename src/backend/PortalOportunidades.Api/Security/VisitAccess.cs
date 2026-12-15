using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public static class VisitAccess
{
    public static bool IsMissed(Visit visit, bool hasReport, IEnumerable<string> history) =>
        visit.Status == VisitStatus.ReportPending && !hasReport &&
        history.Contains("visit.report_pending") &&
        !history.Any(action => action is "visit.execution_started" or "visit.execution_finished");

    public static IQueryable<Visit> ScopeToActor(this IQueryable<Visit> query, CurrentActor actor) =>
        actor.Role is UserRole.CommercialManager or UserRole.Administrator or UserRole.Board
            ? query
            : query.Where(visit => visit.SellerId == actor.Id || visit.Attendees.Any(x => x.DirectoryUser!.AppUserId == actor.Id));

    public static bool CanManageDraft(CurrentActor actor, Visit visit) =>
        visit.CreatedById.HasValue
            ? visit.CreatedById == actor.Id
            : actor.Role == UserRole.Seller && visit.SellerId == actor.Id;
}
