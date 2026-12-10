# Fase 2: Seguridad, aprobación y calendario — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar la Fase 2 haciendo que la identidad y la propiedad de las visitas sean confiables, que los estados aprobados no sean editables y que la interfaz respete permisos y muestre errores funcionales.

**Architecture:** La API deriva al actor desde `ClaimsPrincipal`, aplica alcance por rol y propiedad antes de ejecutar cada operación y devuelve `ProblemDetails` estable. El frontend centraliza capacidades por rol/estado, elimina IDs de actor de los payloads y redirige al usuario cuando pierde acceso a una pantalla. El detalle completo de una visita aprobada queda explícitamente para la Fase 3; en esta fase se bloquea su edición y se muestra un aviso funcional.

**Tech Stack:** ASP.NET Core 9 Minimal API, EF Core 9, PostgreSQL 17, xUnit, React 19, TypeScript 7, Vite 8, Vitest, Testing Library, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-09-plan-maestro-portales-comerciales-design.md`

## Estado después de la revisión final

El cierre operativo de Fase 2 sigue pendiente de Docker, pruebas con PostgreSQL, navegador y Entra en la VPS, y aceptación del usuario. La API autentica al usuario y resuelve al actor una vez por solicitud. Con Entra, el rol del usuario interno activo dirige la autorización y `/api/me`. El gerente revisa visitas y no crea, edita, elimina ni envía planificación de vendedor.

La autorización por cartera depende de la Fase 8. Cotizaciones es el maestro y aún no sincroniza asignaciones confiables hacia Oportunidades. El listado de clientes compartido y su selección al planificar son provisionales de demostración. Se mantiene la separación de visitas por vendedor. No se crean asignaciones locales.

Calendario y Aprobaciones consultan datos reales. Inicio conserva muestras. El calendario está fijado en diciembre de 2026. La agrupación por día, las horas de la zona del navegador y el desfase fijo de algunos campos quedan para Fase 3, incluidos medianoche y cambios de hora de Chile. Esta corrección no incorpora detalle de visitas ni cumplimiento de tareas.

### Verificación de las correcciones del 10-12-2026

Pasaron 41 pruebas de backend y 103 de frontend. La compilación Release de .NET terminó sin advertencias. El build de TypeScript/Vite y el lint del frontend pasaron sin advertencias de lint. EF confirmó que el modelo coincide con el snapshot. Los controles de concurrencia usan las columnas existentes `Status` y `SubmittedAt`.

Las pruebas HTTP de concurrencia esperan a que dos solicitudes lean la misma versión y usan SQLite relacional para comprobar la reversión de todos los efectos de la operación perdedora. La repetición en PostgreSQL figura en el paso 7 de la validación en el README. La evidencia histórica de Task 8 más abajo corresponde a la revisión previa.

## Global Constraints

- Mantener React, ASP.NET Core, PostgreSQL y Docker Compose.
- Almacenar fechas en UTC y mostrarlas en `America/Santiago`.
- Solo `Draft` y `ChangesRequested` pueden editarse o reenviarse.
- La API es la autoridad final de permisos; ocultar botones no reemplaza autorización.
- El vendedor solo consulta y opera sus propias visitas.
- `CommercialManager` y `Administrator` pueden revisar todas las visitas; no se convierten en propietarios.
- Recursos ajenos a un vendedor responden `404` para impedir enumeración.
- No exponer trazas, excepciones ni detalles internos en respuestas HTTP.
- No incorporar el detalle completo ni cumplimiento de tareas de la Fase 3.

## Review Focus

- Usuario demo con rol inválido: debe quedar no autenticado y recibir un error seguro, no acceso por defecto.
- Vendedor que envía `sellerId` o gerente que envía `managerId`: el servidor debe ignorar la suplantación y usar la identidad autenticada.
- Vendedor que adivina el ID de una visita ajena: listar, consultar, editar, eliminar y enviar deben ocultarla con `404`.
- Cambio de Gerente a Vendedor mientras está en Aprobaciones: debe cerrar modales privilegiados y redirigir a Inicio.
- Error `500` con texto o stack interno: el navegador debe recibir un mensaje genérico y nunca mostrar el cuerpo técnico.

---

### Task 1: Infraestructura de pruebas del frontend

**Files:**
- Modify: `src/frontend/package.json`
- Modify: `src/frontend/package-lock.json`
- Modify: `src/frontend/vite.config.ts`
- Create: `src/frontend/test/setup.ts`

**Interfaces:**
- Consumes: configuración Vite existente.
- Produces: comando `npm run test`, entorno `jsdom` y matchers de Testing Library para las tareas 6 y 7.

- [ ] **Step 1: Instalar dependencias de prueba**

Run:

```powershell
npm install --prefix src/frontend --save-dev vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

Expected: `package.json` y `package-lock.json` contienen las cinco dependencias.

- [ ] **Step 2: Configurar Vitest**

Agregar scripts `"test": "vitest run"` y `"test:watch": "vitest"`; en `vite.config.ts`, configurar `test.environment = "jsdom"` y `test.setupFiles = ["./test/setup.ts"]`. `setup.ts` importa `@testing-library/jest-dom/vitest`.

- [ ] **Step 3: Verificar una suite vacía controlada**

Run: `npm run test --prefix src/frontend -- --passWithNoTests`

Expected: exit code `0`.

- [ ] **Step 4: Verificar compilación**

Run: `npm run build --prefix src/frontend`

Expected: Vite termina con `built` y exit code `0`.

- [ ] **Step 5: Commit**

```powershell
git add src/frontend/package.json src/frontend/package-lock.json src/frontend/vite.config.ts src/frontend/test/setup.ts
git commit -m "test: configurar pruebas del frontend"
```

### Task 2: Resolver la identidad interna del actor

**Files:**
- Create: `src/backend/PortalOportunidades.Api/Security/CurrentActor.cs`
- Create: `src/backend/PortalOportunidades.Api/Security/ICurrentActorAccessor.cs`
- Create: `src/backend/PortalOportunidades.Api/Security/CurrentActorAccessor.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs:19-25`
- Modify: `tests/PortalOportunidades.Api.Tests/ApiFactory.cs:17-32`
- Create: `tests/PortalOportunidades.Api.Tests/CurrentActorAccessorTests.cs`

**Interfaces:**
- Consumes: `ClaimsPrincipal`, `AppDbContext`, `AppUser`, `UserRole`.
- Produces: `CurrentActor(long Id, string ExternalId, string DisplayName, UserRole Role)` y `Task<CurrentActor?> GetAsync(ClaimsPrincipal principal, CancellationToken cancellationToken = default)`.

- [ ] **Step 1: Escribir pruebas fallidas del actor**

Crear pruebas `Development_actor_uses_numeric_claim_id`, `Entra_actor_resolves_internal_user_by_object_id` e `Inactive_or_unknown_entra_user_is_not_resolved`. Sembrar en `ApiFactory` usuarios `1/Seller`, `2/CommercialManager` y `99/Administrator`, todos activos, con `EntraObjectId` estable.

- [ ] **Step 2: Ejecutar las pruebas y comprobar RED**

Run: `dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter CurrentActorAccessorTests`

Expected: FAIL porque las interfaces todavía no existen.

- [ ] **Step 3: Implementar el acceso al actor**

En modo `Development`, aceptar el `NameIdentifier` numérico emitido por `DevelopmentAuthHandler` y convertir el rol claim a `UserRole`. En Entra, resolver `NameIdentifier` contra `AppUser.EntraObjectId`, exigir `IsActive` y usar el rol persistido. Registrar `ICurrentActorAccessor` como scoped.

- [ ] **Step 4: Ejecutar pruebas y comprobar GREEN**

Run: `dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter CurrentActorAccessorTests`

Expected: 3 pruebas correctas.

- [ ] **Step 5: Commit**

```powershell
git add src/backend/PortalOportunidades.Api/Security tests/PortalOportunidades.Api.Tests/ApiFactory.cs tests/PortalOportunidades.Api.Tests/CurrentActorAccessorTests.cs src/backend/PortalOportunidades.Api/Program.cs
git commit -m "feat: resolver identidad interna del usuario"
```

### Task 3: Derivar propietario y decisor desde la sesión

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Program.cs:99-139,165-169`
- Modify: `tests/PortalOportunidades.Api.Tests/VisitFlowTests.cs`

**Interfaces:**
- Consumes: `ICurrentActorAccessor.GetAsync` de Task 2.
- Produces: `CreateVisitRequest` sin `SellerId`; `ApprovalRequest` sin `ManagerId`; `ApprovalTaskRequest` sin `AssigneeId`; `DecisionRequest(string Reason)`.

- [ ] **Step 1: Escribir pruebas fallidas de suplantación**

Agregar `Create_visit_uses_authenticated_seller`, `Approve_visit_uses_authenticated_manager` y `Manager_task_is_assigned_to_visit_seller`. Enviar propiedades JSON extra `sellerId`, `managerId` y `assigneeId` con valor `999`; afirmar que se guardan actor `1`, aprobador/creador `2` y asignado `visit.SellerId`.

- [ ] **Step 2: Ejecutar y comprobar RED**

Run: `dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter "Create_visit_uses_authenticated_seller|Approve_visit_uses_authenticated_manager|Manager_task_is_assigned_to_visit_seller"`

Expected: al menos una prueba guarda `999` o el contrato actual acepta el ID del cliente.

- [ ] **Step 3: Eliminar IDs de actor de los DTO y endpoints**

Crear visitas y tareas del vendedor con `actor.Id`; aprobar y crear tareas del gerente con `actor.Id`; asignar tareas del gerente a `visit.SellerId`. Si `GetAsync` devuelve `null`, responder `401`.

- [ ] **Step 4: Ejecutar pruebas y comprobar GREEN**

Run: el mismo filtro del Step 2.

Expected: 3 pruebas correctas.

- [ ] **Step 5: Ejecutar regresión backend**

Run: `dotnet test PortalOportunidades.sln --no-restore`

Expected: todas las pruebas correctas.

- [ ] **Step 6: Commit**

```powershell
git add src/backend/PortalOportunidades.Api/Program.cs tests/PortalOportunidades.Api.Tests/VisitFlowTests.cs
git commit -m "fix: derivar actores de visitas desde la sesion"
```

### Task 4: Aplicar propiedad y alcance de visitas

**Files:**
- Create: `src/backend/PortalOportunidades.Api/Security/VisitAccess.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs:89-123`
- Create: `tests/PortalOportunidades.Api.Tests/VisitAccessTests.cs`

**Interfaces:**
- Consumes: `CurrentActor` de Task 2 y `Visit`.
- Produces: `IQueryable<Visit> ScopeToActor(this IQueryable<Visit> query, CurrentActor actor)`, `bool CanManageOwnVisit(CurrentActor actor, Visit visit)`.

- [ ] **Step 1: Escribir pruebas fallidas de aislamiento**

Crear pruebas `Seller_lists_only_own_visits`, `Seller_cannot_get_edit_delete_or_submit_another_sellers_visit`, `Manager_lists_all_visits`, `Manager_cannot_edit_seller_draft` y `Approved_visit_rejects_update_delete_and_resubmit`. Sembrar dos vendedores y visitas de ambos.

- [ ] **Step 2: Ejecutar y comprobar RED**

Run: `dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter VisitAccessTests`

Expected: FAIL porque las consultas actuales devuelven todas las visitas y no verifican propiedad.

- [ ] **Step 3: Implementar alcance y guardas**

Seller: filtrar `SellerId == actor.Id`. Manager/Administrator: listar y consultar todas. `PUT`, `DELETE` y `enviar`: exigir Seller propietario o Administrator; Manager no edita planificación. Para visita ajena responder `404`. Conservar `409` para estados no editables.

- [ ] **Step 4: Ejecutar y comprobar GREEN**

Run: el mismo comando del Step 2.

Expected: todas las pruebas `VisitAccessTests` correctas.

- [ ] **Step 5: Commit**

```powershell
git add src/backend/PortalOportunidades.Api/Security/VisitAccess.cs src/backend/PortalOportunidades.Api/Program.cs tests/PortalOportunidades.Api.Tests/VisitAccessTests.cs
git commit -m "feat: aislar visitas por vendedor y rol"
```

### Task 5: Contrato seguro y uniforme de errores API

**Files:**
- Create: `src/backend/PortalOportunidades.Api/Errors/ApiProblem.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs:11-38,99-139`
- Create: `tests/PortalOportunidades.Api.Tests/ApiErrorTests.cs`

**Interfaces:**
- Consumes: estados HTTP y códigos funcionales.
- Produces: respuestas `application/problem+json` con `title`, `status`, `code`; método `IResult ApiProblem.Create(int status, string code, string title, string? detail = null)`.

- [ ] **Step 1: Escribir pruebas fallidas del contrato**

Probar: `403` al aprobar como Seller contiene `code=forbidden`; `409` al editar aprobada contiene `code=visit_not_editable`; ruta API inexistente entrega `404`; error inesperado entrega `500` sin `Exception`, `Npgsql` ni stack trace.

- [ ] **Step 2: Ejecutar y comprobar RED**

Run: `dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj --filter ApiErrorTests`

Expected: FAIL por cuerpos vacíos o texto plano.

- [ ] **Step 3: Implementar ProblemDetails**

Registrar `AddProblemDetails`, configurar `UseExceptionHandler` y `UseStatusCodePages` para rutas `/api`, y reemplazar conflictos de visitas por `ApiProblem.Create`. Usar títulos funcionales en español y nunca `exception.ToString()`.

- [ ] **Step 4: Ejecutar y comprobar GREEN**

Run: el mismo comando del Step 2.

Expected: todas las pruebas correctas y `Content-Type` compatible con `application/problem+json`.

- [ ] **Step 5: Commit**

```powershell
git add src/backend/PortalOportunidades.Api/Errors src/backend/PortalOportunidades.Api/Program.cs tests/PortalOportunidades.Api.Tests/ApiErrorTests.cs
git commit -m "feat: normalizar errores seguros de la api"
```

### Task 6: Centralizar permisos y navegación del frontend

**Files:**
- Create: `src/frontend/src/access.ts`
- Create: `src/frontend/test/access.test.ts`
- Create: `src/frontend/test/App.access.test.tsx`
- Modify: `src/frontend/src/App.tsx:1-190`
- Modify: `src/frontend/src/CalendarPage.tsx:84-90,159-205,220-258`
- Modify: `src/frontend/src/VisitModal.tsx:11-26`

**Interfaces:**
- Consumes: `AppRole`, `Visit.status`.
- Produces: `pagesForRole(role)`, `canAccessPage(role,page)`, `canCreateVisit(role)`, `canEditVisit(status)` y callback `onOpenVisit(visit)`.

- [ ] **Step 1: Escribir pruebas unitarias fallidas de capacidades**

Probar que Seller no accede a Aprobaciones; Manager y Administrator sí; `canEditVisit` solo acepta `Draft/0` y `ChangesRequested/2`; estados desconocidos fallan cerrados.

- [ ] **Step 2: Escribir prueba de componente fallida para cambio de rol**

Renderizar `App`, seleccionar Gerente, entrar a Aprobaciones, cambiar a Vendedor y afirmar que aparece Inicio, desaparece Aprobaciones y no queda modal privilegiado abierto. Probar además que la tarjeta `Revisar pendientes` no existe para Seller.

- [ ] **Step 3: Ejecutar y comprobar RED**

Run: `npm run test --prefix src/frontend -- access.test.ts App.access.test.tsx`

Expected: FAIL porque no existe `access.ts` y App no redirige.

- [ ] **Step 4: Implementar capacidades y redirección**

Tipar páginas y roles; construir navegación desde `pagesForRole`; al cambiar rol, cerrar `VisitModal`, limpiar selección y redirigir a Inicio si `canAccessPage` es falso. Ocultar tarjeta y acciones de aprobación al Seller. Restringir creación a roles permitidos.

- [ ] **Step 5: Bloquear edición de visitas no editables**

Renombrar `onEditVisit` a `onOpenVisit`. Si `canEditVisit` es falso, no abrir `VisitModal`; mostrar aviso `Esta visita ya no puede editarse. Consulta su detalle.`. Añadir defensa en `VisitModal` para no persistir un estado no editable.

- [ ] **Step 6: Ejecutar y comprobar GREEN**

Run: `npm run test --prefix src/frontend -- access.test.ts App.access.test.tsx`

Expected: todas las pruebas correctas.

- [ ] **Step 7: Commit**

```powershell
git add src/frontend/src/access.ts src/frontend/src/App.tsx src/frontend/src/CalendarPage.tsx src/frontend/src/VisitModal.tsx src/frontend/test/access.test.ts src/frontend/test/App.access.test.tsx
git commit -m "feat: aplicar permisos y estados en la navegacion"
```

### Task 7: Consumir errores seguros y eliminar IDs de actor del frontend

**Files:**
- Modify: `src/frontend/src/api.ts:1-35`
- Modify: `src/frontend/src/VisitModal.tsx:16-19`
- Modify: `src/frontend/src/ApprovalsPage.tsx:57-128`
- Modify: `src/frontend/src/CalendarPage.tsx:5-100`
- Create: `src/frontend/test/api.test.ts`
- Create: `src/frontend/test/visitPayloads.test.ts`

**Interfaces:**
- Consumes: `ProblemDetails` de Task 5 y DTO backend de Task 3.
- Produces: `ApiError(status, message, errors?)`, `parseApiError(response)`, `VisitInput` sin `sellerId`, decisiones sin `managerId`.

- [ ] **Step 1: Escribir pruebas fallidas de errores**

Usar `Response` reales para afirmar mensajes de `401`, `403`, `404`, `409`, validación `400/422` y `500`. Incluir un cuerpo `500` con stack trace y afirmar que el mensaje no lo contiene.

- [ ] **Step 2: Escribir pruebas fallidas de payload**

Simular `fetch`, crear visita, aprobar, solicitar corrección y rechazar; afirmar que ningún JSON contiene `sellerId`, `managerId` ni `assigneeId` como identidad controlada por navegador.

- [ ] **Step 3: Ejecutar y comprobar RED**

Run: `npm run test --prefix src/frontend -- api.test.ts visitPayloads.test.ts`

Expected: FAIL porque `api.ts` expone el cuerpo crudo y agrega IDs hardcodeados.

- [ ] **Step 4: Implementar `ApiError` y parsing seguro**

Mensajes fijos: `401` sesión vencida; `403` sin permisos; `404` recurso no encontrado; `409` usa `title/detail` seguro o fallback; `400/422` combina `errors`; `500+` es genérico y conserva solo un `incidentId` estructurado.

- [ ] **Step 5: Alinear contratos de visitas**

Eliminar `sellerId` de `VisitInput`, `managerId` de decisiones y `assigneeId` de tareas de aprobación. Mantener `sellerId: number` en el tipo de respuesta `Visit`, porque identifica al propietario y permite mostrar la asignación sin convertirlo en dato editable. Actualizar `VisitModal` y `ApprovalsPage` al contrato del backend.

- [ ] **Step 6: Eliminar datos simulados ante fallos reales**

Inicializar Calendario y Aprobaciones con listas vacías. Distinguir `ApiError` de un fallo de red: permisos muestran mensaje funcional; solo error de red muestra indisponibilidad. No dejar muestras visibles tras error.

- [ ] **Step 7: Ejecutar y comprobar GREEN**

Run: `npm run test --prefix src/frontend -- api.test.ts visitPayloads.test.ts`

Expected: todas las pruebas correctas.

- [ ] **Step 8: Commit**

```powershell
git add src/frontend/src/api.ts src/frontend/src/VisitModal.tsx src/frontend/src/ApprovalsPage.tsx src/frontend/src/CalendarPage.tsx src/frontend/test/api.test.ts src/frontend/test/visitPayloads.test.ts
git commit -m "fix: alinear contratos y errores del frontend"
```

### Task 8: Integración, CI y cierre de Fase 2

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-12-09-fase-2-seguridad-aprobacion-calendario.md` (marcar evidencia de cierre)

**Interfaces:**
- Consumes: suites y comandos de Tasks 1–7.
- Produces: pipeline reproducible y guía de prueba manual de Fase 2.

- [x] **Step 1: Crear CI**

Configurar jobs para .NET 9 y Node 24: restore, `dotnet test`, `npm ci`, `npm run test`, `npm run lint`, `npm run build` y `docker compose config`.

- [ ] **Step 2: Ejecutar verificación completa local**

```powershell
dotnet test PortalOportunidades.sln --no-restore
npm run test --prefix src/frontend
npm run lint --prefix src/frontend
npm run build --prefix src/frontend
docker compose config
docker compose build
```

Expected: exit code `0` en todos. Si el lint conserva advertencias preexistentes, registrarlas por archivo; no declarar salida limpia.

- [ ] **Step 3: Probar manualmente con Docker**

Levantar el stack y comprobar:

1. Seller crea y envía visita propia.
2. Seller no ve ni abre Aprobaciones.
3. Manager ve pendientes, agrega tarea y aprueba.
4. Cambio Manager → Seller redirige a Inicio.
5. Visita aprobada no abre edición y muestra aviso funcional.
6. `curl.exe http://127.0.0.1:4000/api/health` responde `200`.

- [x] **Step 4: Documentar despliegue y rollback**

Añadir al README los comandos VPS `git pull --ff-only`, `docker compose up -d --build`, healthcheck y rollback al commit previo sin eliminar volúmenes.

- [x] **Step 5: Commit**

```powershell
git add .github/workflows/ci.yml README.md docs/superpowers/plans/2026-12-09-fase-2-seguridad-aprobacion-calendario.md
git commit -m "ci: automatizar verificacion de la fase 2"
```

- [ ] **Step 6: Solicitar publicación y validación VPS**

No hacer `push` ni desplegar hasta autorización explícita. Tras publicar, repetir los seis pasos manuales en la VPS y registrar la aprobación del usuario antes de iniciar la Fase 3.

### Evidencia histórica de Task 8 — 10-12-2026

**Estado:** implementación de Tasks 1–7 integrada y CI/documentación de Task 8 preparados. **Fase 2 pendiente de cierre operativo**: no se ha construido el stack Docker, probado en navegador ni validado en VPS. La publicación no está autorizada; no se ejecutaron push ni despliegue.

Historial integrado (los checks históricos de cada paso se conservan como planificación original; esta tabla registra los commits implementados y revisados):

| Tarea | Commits |
|---|---|
| 1 — Infraestructura frontend | `860da1f..ac43989` |
| 2 — Identidad interna | `ac43989..a213bcb` |
| 3 — Actores desde sesión | `a213bcb..43cc0c0` |
| 4 — Propiedad y alcance | `43cc0c0..65bfe59` |
| 5 — Errores seguros | `65bfe59..a9d5702` |
| 6 — Permisos y navegación | `a9d5702..8b3cdf6` |
| 7 — Contratos y errores frontend | `8b3cdf6..a15fd7e` |

Verificación fresca en Windows, SDK .NET `9.0.309`, Node `24.14.1`, npm `11.11.0`:

| Comando | Resultado observado |
|---|---|
| `dotnet restore PortalOportunidades.sln` | Exit 0; proyectos actualizados para restauración. |
| `dotnet test PortalOportunidades.sln --no-restore` | Exit 0; 22 correctas, 0 fallidas, 0 omitidas. |
| `npm ci --prefix src/frontend` | Exit 0; 114 paquetes agregados, 115 auditados, 0 vulnerabilidades; 22 paquetes informan financiación. |
| `npm run test --prefix src/frontend` | Exit 0; 93 pruebas correctas en 7 archivos. |
| `npm run lint --prefix src/frontend` | Exit 0 con 3 advertencias preexistentes `react(only-export-components)` en `src/frontend/src/auth.tsx:9:14`, `:10:14`, `:11:23`; no se declara lint sin advertencias. |
| `npm run build --prefix src/frontend` | Exit 0; TypeScript y Vite `8.4.2`, 198 módulos; JS 384.20 kB (gzip 115.11 kB), CSS 17.22 kB (gzip 4.17 kB). |
| `docker compose config` | Exit 1, limitación ambiental: CLI Docker ausente; no llegó a validar Compose. |
| `docker compose build` | Exit 1, misma limitación ambiental; no se construyó ninguna imagen. |

Salida literal común de ambos comandos Docker:

```text
The term 'docker' is not recognized as a name of a cmdlet, function, script file, or executable program.
Check the spelling of the name, or if a path was included, verify that the path is correct and try again.
```

No existe `.env` en este checkout; no se leyeron ni escribieron secretos. No se modificaron Portal Cotizaciones, volúmenes ni datos. CI usa una contraseña ficticia y `docker compose config --quiet`; solo valida la configuración y no ejecuta build, navegador ni despliegue. La ejecución real del workflow en GitHub queda pendiente de publicación autorizada.

Self-review de Task 8: YAML parseado con PyYAML y comprobados estáticamente los triggers push/PR, los tres jobs, permisos `contents: read` y validación silenciosa de Compose. Se revisaron el diff completo y `git diff --check`. Esta comprobación sintáctica no sustituye la ejecución del workflow. El rollback documentado detiene la sesión ante errores, exige SHA previo, conserva volúmenes y advierte que no revierte migraciones.

Evidencia automatizada frente a las comprobaciones manuales pendientes:

| Comprobación manual | Evidencia automatizada disponible | Estado manual Docker/navegador/VPS |
|---|---|---|
| Seller crea y envía visita propia | `VisitFlowTests`: creación con actor autenticado y flujo completo; `VisitAccessTests`: aislamiento por propietario. | No ejecutada. |
| Seller no accede a Aprobaciones | `App.access.test.tsx`: navegación y tarjeta ocultas; API devuelve `403` al intentar aprobar. | No ejecutada. |
| Manager agrega tarea y aprueba | `VisitFlowTests`: aprobador autenticado y tarea asignada al Seller de la visita. | No ejecutada. |
| Manager → Seller redirige a Inicio | Prueba de componente verifica redirección y cierre del modal. | No ejecutada. |
| Visita aprobada no abre edición | Prueba de componente verifica aviso y defensa del modal; API rechaza actualización, borrado y reenvío. | No ejecutada. |
| `/api/health` responde `200` en el stack real | No se ejecutó healthcheck de stack. El endpoint HTTP no comprueba base de datos ni Entra por sí solo. | No ejecutada. |

Las pruebas backend usan EF InMemory; las de frontend usan jsdom y respuestas simuladas. No acreditan funcionamiento real de PostgreSQL, proxy Nginx, imágenes Docker ni autenticación Entra en VPS. El README contiene los seis pasos manuales y los comandos de publicación y rollback; usa el puerto `WEB_PORT` (8080 por defecto, 4000 solo si la VPS lo configura).

Pendiente para cerrar los Steps 2, 3 y 6: disponer de Docker y ejecutar config/build y los seis pasos sobre el stack; tras autorización explícita, publicar, repetirlos en VPS y registrar aceptación antes de Fase 3. El Step 5 registra el commit de esta integración; no implica autorización para publicar.

## Self-Review

- Cobertura: identidad, suplantación, propiedad, estados, permisos de interfaz, errores, datos simulados, CI y despliegue están asignados.
- Fuera de alcance conservado: el detalle consultivo y las tareas separadas permanecen en Fase 3.
- Consistencia: `CurrentActor` y DTO sin IDs de actor se definen antes de ser consumidos.
- Dependencias: Tasks 2→3→4→5; Task 1 habilita 6→7; Task 7 consume contratos de 3 y 5; Task 8 integra todo.
- Paralelización segura: Task 1 puede ejecutarse junto a Task 2; después, backend y frontend solo se paralelizan cuando no comparten archivos. `Program.cs` se modifica secuencialmente en Tasks 2–5 y `App.tsx` únicamente en Task 6.
