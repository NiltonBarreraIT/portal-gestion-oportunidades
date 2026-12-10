using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Errors;

namespace PortalOportunidades.Api.Security;

public static class ActorEndpoints
{
    public static RouteGroupBuilder RequireActiveActor(this RouteGroupBuilder group)
    {
        group.RequireAuthorization();
        group.AddEndpointFilter(async (invocation, next) =>
        {
            var http = invocation.HttpContext;
            var actors = http.RequestServices.GetRequiredService<ICurrentActorAccessor>();
            var actor = await actors.GetAsync(http.User, http.RequestAborted);
            if (actor is null) return Results.Unauthorized();
            http.Features.Set(actor);
            try { return await next(invocation); }
            catch (DbUpdateConcurrencyException)
            {
                return ApiProblem.Create(409, "concurrent_change", "El registro cambió. Actualiza la vista antes de continuar.");
            }
        });
        return group;
    }

    public static CurrentActor Actor(this HttpContext http) => http.Features.Get<CurrentActor>()
        ?? throw new InvalidOperationException("Falta el actor de la solicitud.");

    public static TBuilder AllowRoles<TBuilder>(this TBuilder builder, params UserRole[] roles)
        where TBuilder : IEndpointConventionBuilder
    {
        builder.AddEndpointFilter(async (invocation, next) =>
            roles.Contains(invocation.HttpContext.Actor().Role) ? await next(invocation) : Results.Forbid());
        return builder;
    }
}
