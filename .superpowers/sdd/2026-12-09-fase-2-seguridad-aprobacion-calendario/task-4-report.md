# Task 4 report: visit ownership and role scope

## RED

Added `VisitAccessTests` before implementation and ran:

`dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter VisitAccessTests`

Result: 3 failed, 2 passed. The failures demonstrated seller list leakage, foreign visit detail exposure, and manager draft editing. Manager visibility and approved-state conflict behavior already matched the requirements.

## GREEN

Added `VisitAccess` to scope seller reads to their own visits and allow write operations only for the owning seller or an administrator. The visit list/detail routes now resolve the current actor; PUT, DELETE, and send check access before checking editable state. Managers retain read access to all visits and get 403 when attempting seller planning edits. Foreign seller resources return 404. Invalid state continues to return 409.

The focused `VisitAccessTests` run passed: 5/5.

Full backend suite:

`dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj`

Final result: 18/18 passed. The first full-suite run exposed a legacy edit-flow fixture owned by seller 99; the test fixture was corrected to use the authenticated seller (ID 1), then the full suite passed.

## Files

- Created `src/backend/PortalOportunidades.Api/Security/VisitAccess.cs`.
- Updated `src/backend/PortalOportunidades.Api/Program.cs`.
- Created `tests/PortalOportunidades.Api.Tests/VisitAccessTests.cs`.
- Updated the ownership in the existing edit-flow fixture in `tests/PortalOportunidades.Api.Tests/VisitFlowTests.cs`.

## Concerns

None identified. Administrator cross-seller write access is provided by `CanManageOwnVisit`; focused endpoint tests cover seller and manager behavior.
