using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Contracts;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Security;
using TaskStatus = PortalOportunidades.Api.Domain.TaskStatus;

namespace PortalOportunidades.Api.Services;

public enum ClosureError { None, NotFound, Forbidden, Invalid, InvalidState, Conflict }
public sealed record CloseVisitResult(ClosureError Error, CloseVisitResponse? Response = null, IReadOnlyDictionary<string,string[]>? ValidationErrors = null);

internal sealed class ClosureRejectedException(ClosureError error, IReadOnlyDictionary<string,string[]>? validationErrors = null) : Exception
{
    public ClosureError Error { get; } = error;
    public IReadOnlyDictionary<string,string[]>? ValidationErrors { get; } = validationErrors;
}

public sealed class VisitClosureService(AppDbContext db, IdempotencyService idempotency, EventRecorder events)
{
    private const string Operation = "visit.close";

    public async Task<CloseVisitResult> CloseAsync(long visitId, CloseVisitRequest request, string key, CurrentActor actor, CancellationToken token)
    {
        if (actor.Role != UserRole.Seller) return new(ClosureError.Forbidden);
        try
        {
            var result = await idempotency.ExecutePersistedAsync(
                actor.Id, $"{Operation}:{visitId}", key, request,
                cancellationToken => CloseOnceAsync(visitId, request, actor, cancellationToken),
                record => JsonSerializer.Deserialize<CloseVisitResponse>(record.ResponseJson!)!, token);
            return new(ClosureError.None, result.Value);
        }
        catch (ClosureRejectedException rejected)
        {
            return new(rejected.Error, ValidationErrors: rejected.ValidationErrors);
        }
        catch (IdempotencyConflictException)
        {
            return new(ClosureError.Conflict);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(ClosureError.Conflict);
        }
    }

    private async Task<IdempotentResource<CloseVisitResponse>> CloseOnceAsync(long visitId, CloseVisitRequest request, CurrentActor actor, CancellationToken token)
    {
        var visit = await db.Visits.Include(x => x.Report).Include(x => x.Tasks).Include(x => x.Attachments).SingleOrDefaultAsync(x => x.Id == visitId, token);
        if (visit is null || visit.SellerId != actor.Id) throw new ClosureRejectedException(ClosureError.NotFound);
        if (visit.Status != VisitStatus.ReportPending) throw new ClosureRejectedException(ClosureError.InvalidState);
        var now = DateTimeOffset.UtcNow;
        var errors = Validate(request, visit, now);
        if (errors.Count > 0) throw new ClosureRejectedException(ClosureError.Invalid, errors);

        var resolutions = request.Resolutions!.ToDictionary(x => x.TaskId);
        await VisitActions.Resolve(db,visit,request.ActionResults,token);
        if (visit.Tasks.Any(task => resolutions[task.Id].Version != task.Version))
            throw new ClosureRejectedException(ClosureError.Conflict);

        foreach (var task in visit.Tasks.ToArray())
        {
            var resolution = resolutions[task.Id];
            var target = Enum.Parse<TaskStatus>(resolution.Status, true);
            task.Status = target;
            task.ResolutionNote = CleanNullable(resolution.Justification);
            task.EvidenceId = resolution.EvidenceId;
            task.EvidenceNotApplicable = resolution.EvidenceNotApplicable;
            task.ResolvedAt = now;
            task.ResolvedById = actor.Id;
            task.Version++;

            if (target is TaskStatus.Rescheduled or TaskStatus.Replaced)
            {
                var followUp = NewFollowUp(
                    visit,
                    actor,
                    target == TaskStatus.Replaced ? resolution.FollowUpTitle! : CleanNullable(resolution.FollowUpTitle) ?? task.Title,
                    resolution.FollowUpDueAt,
                    now);
                visit.Tasks.Add(followUp);
                task.FollowUpTask = followUp;
            }
        }

        foreach (var item in request.NewTasks ?? [])
            visit.Tasks.Add(NewFollowUp(visit, actor, item.Title.Trim(), item.DueAt, now));

        var report = visit.Report;
        if (report is null)
        {
            report = new VisitReport { VisitId=visit.Id, UpdatedById=actor.Id, CreatedAt=now };
            db.VisitReports.Add(report);
        }
        report.Summary = request.Summary!.Trim();
        report.ActivitiesPerformed = request.ActivitiesPerformed!.Trim();
        report.Needs = Clean(request.Needs);
        report.Agreements = Clean(request.Agreements);
        report.NextSteps = Clean(request.NextSteps);
        report.Observations = Clean(request.Observations);
        report.UpdatedById = actor.Id;
        report.UpdatedAt = now;
        visit.Status = VisitStatus.Closed;
        events.Record(actor, "visit.closed", "Visit", visit.Id, "Visita cerrada", $"La visita #{visit.Id} fue cerrada por {actor.DisplayName}.", "CommercialManager");

        var response = new CloseVisitResponse(visit.Id, VisitStatus.Closed.ToString(), now);
        return new(response, visit.Id, JsonSerializer.Serialize(response));
    }

    private static Dictionary<string,string[]> Validate(CloseVisitRequest request, Visit visit, DateTimeOffset now)
    {
        var errors = new Dictionary<string,string[]>();
        if (string.IsNullOrWhiteSpace(request.Summary)) errors["summary"] = ["Ingresa el resumen de la visita."];
        else if (request.Summary.Length > 4000) errors["summary"] = ["El resumen no puede superar 4000 caracteres."];
        if (string.IsNullOrWhiteSpace(request.ActivitiesPerformed)) errors["activitiesPerformed"] = ["Describe las actividades realizadas."];
        else if (request.ActivitiesPerformed.Length > 8000) errors["activitiesPerformed"] = ["Las actividades no pueden superar 8000 caracteres."];
        ValidateLength(errors, "needs", request.Needs, 8000);
        ValidateLength(errors, "agreements", request.Agreements, 8000);
        ValidateLength(errors, "nextSteps", request.NextSteps, 4000);
        ValidateLength(errors, "observations", request.Observations, 4000);

        var resolutions = request.Resolutions ?? [];
        if (resolutions.GroupBy(x => x.TaskId).Any(x => x.Count() > 1) || resolutions.Select(x => x.TaskId).ToHashSet().SetEquals(visit.Tasks.Select(x => x.Id)) is false)
            errors["resolutions"] = ["Debes resolver una vez cada tarea de la visita."];
        foreach (var item in resolutions)
        {
            if (!Enum.TryParse<TaskStatus>(item.Status, true, out var status) || status is not (TaskStatus.Completed or TaskStatus.Rescheduled or TaskStatus.Replaced or TaskStatus.ClosedUnfulfilled))
            {
                errors[$"resolutions.{item.TaskId}.status"] = ["Selecciona una resolución válida."];
                continue;
            }
            if (string.IsNullOrWhiteSpace(item.Justification))
                errors[$"resolutions.{item.TaskId}.justification"] = ["La justificación es obligatoria."];
            else if (item.Justification?.Length > 2000)
                errors[$"resolutions.{item.TaskId}.justification"] = ["La justificación no puede superar 2000 caracteres."];
            if (item.EvidenceNotApplicable ? item.EvidenceId.HasValue :
                !visit.Attachments.Any(file => file.Id == item.EvidenceId))
                errors[$"resolutions.{item.TaskId}.evidenceId"] = ["Vincula una evidencia de esta visita o marca No aplica."];
            if (status == TaskStatus.Rescheduled && (item.FollowUpDueAt is null || item.FollowUpDueAt <= now))
                errors[$"resolutions.{item.TaskId}.followUpDueAt"] = ["Selecciona una fecha futura para la tarea reprogramada."];
            if (status == TaskStatus.Replaced && string.IsNullOrWhiteSpace(item.FollowUpTitle))
                errors[$"resolutions.{item.TaskId}.followUpTitle"] = ["Describe la tarea que reemplaza a la original."];
            if (item.FollowUpTitle?.Length > 500)
                errors[$"resolutions.{item.TaskId}.followUpTitle"] = ["El título no puede superar 500 caracteres."];
        }
        var newTasks = request.NewTasks ?? [];
        if (newTasks.Any(x => string.IsNullOrWhiteSpace(x.Title) || x.Title.Length > 500))
            errors["newTasks"] = ["Las tareas nuevas deben tener un título de hasta 500 caracteres."];
        return errors;
    }

    private static VisitTask NewFollowUp(Visit visit, CurrentActor actor, string title, DateTimeOffset? dueAt, DateTimeOffset now) => new()
    {
        VisitId=visit.Id, Title=title, AssigneeId=visit.SellerId, CreatedById=actor.Id, Origin=TaskOrigin.Field,
        Status=TaskStatus.Pending, DueAt=dueAt?.ToUniversalTime(), CreatedAt=now
    };

    private static void ValidateLength(Dictionary<string,string[]> errors, string field, string? value, int max)
    {
        if (value?.Length > max) errors[field] = [$"El campo no puede superar {max} caracteres."];
    }
    private static string Clean(string? value) => value?.Trim() ?? "";
    private static string? CleanNullable(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
