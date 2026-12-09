# Task 5 report: secure uniform API error contract

## Implementation

- Added `ApiProblem.Create(status, code, title, detail)` with `application/problem+json` output and the stable `code` extension.
- Registered `AddProblemDetails` and API-only exception/status-code handlers. Unhandled API exceptions return a Spanish functional 500 response without exception messages or traces; API 400/401/403/404/409 responses receive stable codes and functional Spanish titles.
- Replaced visit workflow text conflicts with `ApiProblem.Create`, including edit, delete, submit, approve, request-corrections, and reject transitions.
- Added a synthetic throwing actor accessor that is registered only by the test factory when explicitly requested. No test route or production diagnostic endpoint was added.
- Kept CurrentActor and VisitAccess authorization/state checks unchanged.

## RED evidence

Ran:

`dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter FullyQualifiedName~ApiErrorTests --no-restore`

Before implementation, all 4 new tests failed: forbidden and visit conflict responses lacked the Problem JSON content type, an unknown API route had no response body, and the unexpected-exception response exposed `Synthetic Npgsql failure`.

## GREEN evidence

Focused run after the final implementation:

`dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter FullyQualifiedName~ApiErrorTests --no-restore`

Result: 4 passed, 0 failed.

Full backend solution run (once):

`dotnet test PortalOportunidades.sln --no-restore`

Result: 22 passed, 0 failed.

`git diff --check` passed.

## Self-review

Authorization and ownership conditions remain in place, and unexpected technical details are tested through a test-only dependency override. No phase 3 work was added. No concerns identified.
