# Task 3 report: session-derived visit actors

## Status
Implemented Task 3 plus the carried notification identity consistency fix.

## Changes
- Visit creation ignores client-supplied `sellerId` and derives `Visit.SellerId`, seller task assignee, and task creator from `ICurrentActorAccessor.GetAsync`.
- Visit edits no longer accept a seller ID; seller-origin tasks stay assigned to the visit owner and are attributed to the authenticated actor who edited them.
- Approval ignores client-supplied `managerId` and task `assigneeId`; approval actor fields use the authenticated manager and manager tasks are assigned to the visit seller.
- Decision requests contain only the reason. Approval, correction, and rejection require a resolved actor and return 401 if no actor is available.
- Notification GET/read endpoints use `ICurrentActorAccessor` for personal recipient IDs while retaining role-targeted notifications.
- Added regression tests for spoofed visit/approval actor IDs and for an OID-resolved actor reading and marking their notification while retaining role notification visibility.

## Verification
- RED: focused visit spoofing tests failed on the previous implementation, persisting seller and manager ID 999.
- GREEN: focused visit and OID notification tests passed (3/3).
- Backend suite: `dotnet test PortalOportunidades.sln --no-restore` passed (12/12).
- `git diff --check` passed.

## Self-review
Checked the endpoint DTOs no longer expose actor identifiers, authenticated IDs are used for visit/task ownership and approval, personal notifications are scoped through the shared accessor, and role notification filtering is preserved. No known concerns.

## Commit
`fix: derivar actores de visitas desde la sesion` (commit SHA reported in the completion message).



