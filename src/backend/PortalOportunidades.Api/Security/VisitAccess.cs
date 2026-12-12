using PortalOportunidades.Api.Domain;

namespace PortalOportunidades.Api.Security;

public static class VisitAccess
{
    public static IQueryable<Visit> ScopeToActor(this IQueryable<Visit> query, CurrentActor actor) =>
        actor.Role is UserRole.CommercialManager or UserRole.Administrator or UserRole.Board
            ? query
            : query.Where(visit => visit.SellerId == actor.Id || visit.Attendees.Any(x => x.DirectoryUser!.AppUserId == actor.Id));

    public static bool CanManageDraft(CurrentActor actor, Visit visit) =>
        visit.CreatedById.HasValue
            ? visit.CreatedById == actor.Id
            : actor.Role == UserRole.Seller && visit.SellerId == actor.Id;
}
