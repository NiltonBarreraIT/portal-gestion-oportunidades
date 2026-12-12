# Fase 5 - Cierre de visita e informe PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que el vendedor asignado resuelva todas las tareas originales, cierre una visita una sola vez, notifique al gerente y descargue un informe PDF completo.

**Architecture:** Un servicio de dominio ejecutará el cierre completo dentro de la transacción idempotente existente: validará informe y resoluciones, creará seguimientos, cerrará la visita, auditará y notificará. El modal mostrará un asistente de cierre solo al vendedor asignado; una vez cerrada, un generador frontend puro construirá el PDF con `jsPDF` desde el detalle inmutable.

**Tech Stack:** ASP.NET Core 9, EF Core 9, PostgreSQL 17, React 19, TypeScript 7, Vitest, xUnit, jsPDF 4.2.1 (MIT).

## Estado al 11-12-2026

- Tasks 1 a 5 implementadas en los commits `db3a16a` a `fc16592`.
- Verificación local: 103 pruebas backend, 131 frontend, build y lint aprobados. Persiste una advertencia previa de hooks en `VisitModal.tsx`.
- El PDF se validó como archivo y con contenido extenso; la inspección visual y la aceptación funcional deben realizarse después de publicar en la VPS.
- Docker no está instalado en la estación de desarrollo, por lo que `docker compose config --quiet` y la prueba integral quedan pendientes para la VPS.
- La Fase 5 no se declara cerrada hasta completar los pasos manuales de Task 6 y obtener aceptación explícita.

**Spec:** `docs/superpowers/specs/2026-12-09-plan-maestro-portales-comerciales-design.md`

## Global Constraints

- Solo el vendedor asignado puede cerrar; vendedor ajeno obtiene `404` y otros roles `403`.
- Solo una visita `ReportPending` y con hora de término vencida puede cerrarse.
- `Idempotency-Key` es obligatorio; repetir clave y payload devuelve el mismo cierre, y reutilizarla con otro payload devuelve conflicto.
- El cierre no requiere aprobación del gerente; genera notificación, correo en outbox y auditoría.
- Ninguna tarea existente `Pending` o `InProgress` queda sin una resolución final.
- `Completed` equivale a `Cumplida`; las demás resoluciones exigen los datos definidos en la especificación.
- Los seguimientos creados al cerrar no bloquean el cierre y se identifican como tareas de terreno.
- El PDF se genera únicamente desde datos ya cerrados y no incluye secretos, rutas internas ni contenido ejecutable de adjuntos.
- La interfaz debe seguir siendo usable a 320 px de ancho.

## Review Focus

- Dos solicitudes de cierre concurrentes: solo una muta la visita y no duplica seguimientos, notificaciones ni auditoría.
- Una tarea cambió de versión mientras el formulario estaba abierto: responder conflicto y conservar la visita abierta.
- Justificación vacía o formada solo por espacios: rechazar para resoluciones no cumplidas.
- Fecha reprogramada anterior o igual al cierre: rechazar y no crear seguimiento.
- Informe o texto extremadamente largo: devolver validación legible, no error 500 ni PDF corrupto.

---

### Task 1: Persistencia de resoluciones y relaciones de seguimiento

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Domain/Models.cs`
- Modify: `src/backend/PortalOportunidades.Api/Data/AppDbContext.cs`
- Create: `src/backend/PortalOportunidades.Api/Data/Migrations/<timestamp>_AddVisitClosure.cs`
- Modify: `src/backend/PortalOportunidades.Api/Data/Migrations/AppDbContextModelSnapshot.cs`
- Modify: `tests/PortalOportunidades.Api.Tests/DomainCompatibilityTests.cs`

**Interfaces:**
- Produces: `VisitTask.ResolutionNote`, `ResolvedAt`, `ResolvedById`, `FollowUpTaskId`; índices/FK para actor y seguimiento.

- [ ] **Step 1: Write the failing model test**

Agregar una prueba que exige propiedades de resolución, FK opcionales, texto máximo 2000 y los índices de `ResolvedById` y `FollowUpTaskId`.

- [ ] **Step 2: Run test to verify it fails**

Run: `dotnet test tests/PortalOportunidades.Api.Tests --filter DomainCompatibilityTests`
Expected: FAIL porque las propiedades no existen.

- [ ] **Step 3: Implement the schema**

Agregar propiedades y relaciones opcionales con `DeleteBehavior.Restrict`; `ResolutionNote` usa `text` más `CHECK length <= 2000`. Generar migración incremental sin reescribir estados existentes.

- [ ] **Step 4: Verify migration and tests**

Run: `dotnet ef migrations script <previous> <new> ...` y la prueba filtrada.
Expected: SQL solo aditivo y pruebas PASS.

- [ ] **Step 5: Commit**

```bash
git commit -m "Agrega resoluciones de tareas para cierre"
```

### Task 2: Servicio transaccional e idempotente de cierre

**Files:**
- Create: `src/backend/PortalOportunidades.Api/Services/VisitClosureService.cs`
- Create: `src/backend/PortalOportunidades.Api/Contracts/VisitClosureContracts.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs`
- Create: `tests/PortalOportunidades.Api.Tests/VisitClosureTests.cs`

**Interfaces:**
- Consumes: `IdempotencyService.ExecutePersistedAsync`, `AuditRecorder`, `EventRecorder` y campos de Task 1.
- Produces: `POST /api/visitas/{id}/cerrar`, `CloseVisitRequest`, `TaskResolutionRequest`, `CloseVisitResult`.

- [ ] **Step 1: Write failing happy-path and authorization tests**

Cubrir cierre por vendedor asignado desde `ReportPending`, vendedor ajeno `404`, Manager/Board/Admin `403`, estado prematuro `409` y hora no vencida `409`.

- [ ] **Step 2: Run tests to verify RED**

Run: `dotnet test ... --filter VisitClosureTests`
Expected: FAIL por endpoint/servicio inexistentes.

- [ ] **Step 3: Implement request validation and atomic closure**

`CloseVisitRequest` contiene los seis campos del informe, resoluciones con `taskId`, `version`, `status`, `justification`, `followUpTitle`, `followUpDueAt`, y `newTasks`. El servicio limpia espacios, exige resumen y actividades, valida longitudes y todas las versiones antes de mutar.

- [ ] **Step 4: Implement resolution semantics**

`Completed` permanece cumplida; `Rescheduled` requiere justificación y fecha futura y crea seguimiento; `Replaced` requiere justificación y título sustituto y crea seguimiento; `ClosedUnfulfilled` requiere justificación. Guardar actor y fecha de resolución.

- [ ] **Step 5: Implement event side effects**

Cambiar visita a `Closed`, guardar informe final, registrar `visit.closed`, notificar `CommercialManager` con enlace `/visitas/{id}` y añadir email outbox dentro de la misma transacción.

- [ ] **Step 6: Add idempotency and concurrency tests**

Probar repetición de misma clave/payload, conflicto con payload distinto, dos cierres concurrentes y versión obsoleta sin mutaciones parciales.

- [ ] **Step 7: Run backend suite**

Run: `dotnet test tests/PortalOportunidades.Api.Tests`
Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git commit -m "Implementa cierre idempotente de visitas"
```

### Task 3: Detalle cerrado y capacidades

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Contracts/VisitDetailDto.cs`
- Modify: `src/backend/PortalOportunidades.Api/Services/VisitDetailQuery.cs`
- Modify: `tests/PortalOportunidades.Api.Tests/VisitDetailTests.cs`
- Modify: `src/frontend/src/api.ts`

**Interfaces:**
- Consumes: campos de resolución de Task 1.
- Produces: `VisitTaskDetail` con resolución/seguimiento y `canDownloadReport`; `canClose=true` solo para Seller asignado en `ReportPending`.

- [ ] **Step 1: Write failing detail/capability tests**

Probar capacidad de cierre por estado/rol/propiedad y serialización de justificación, actor, fecha y seguimiento.

- [ ] **Step 2: Run tests to verify RED**

Run: suites `VisitDetailTests` y tipos frontend.

- [ ] **Step 3: Extend query and TypeScript contracts**

Mapear campos sin exponer entidades completas ni permitir cambios después de `Closed`.

- [ ] **Step 4: Run tests and frontend build**

Run: `dotnet test ... --filter VisitDetailTests` y `npm run build --prefix src/frontend`.

- [ ] **Step 5: Commit**

```bash
git commit -m "Expone detalle de cierre de visitas"
```

### Task 4: Asistente responsive para cerrar visita

**Files:**
- Create: `src/frontend/src/VisitClosurePanel.tsx`
- Modify: `src/frontend/src/VisitDetailModal.tsx`
- Modify: `src/frontend/src/App.css`
- Modify: `src/frontend/src/api.ts`
- Create: `src/frontend/test/VisitClosurePanel.test.tsx`

**Interfaces:**
- Consumes: `VisitDetail`, `visitApi.close(id, payload, idempotencyKey)`.
- Produces: formulario por pasos `Informe -> Resolución de tareas -> Seguimientos -> Confirmación`.

- [ ] **Step 1: Write failing component tests**

Probar que solo aparece con `canClose`, precarga informe, exige justificación/fecha/título según resolución, evita doble envío y conserva datos ante error.

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test --prefix src/frontend -- VisitClosurePanel.test.tsx`

- [ ] **Step 3: Implement guided workflow**

Mostrar progreso, resumen de validaciones y confirmación explícita. Al cerrar, refrescar detalle, estado, tareas y calendario sin cerrar forzosamente el modal.

- [ ] **Step 4: Implement responsive styles**

A 320 px: una columna, controles de resolución apilados, botones de ancho completo y footer accesible sin solapamientos.

- [ ] **Step 5: Verify component, build and lint**

Run: `npm test --prefix src/frontend -- VisitClosurePanel.test.tsx`, `npm run build --prefix src/frontend`, `npm run lint --prefix src/frontend`.

- [ ] **Step 6: Commit**

```bash
git commit -m "Agrega asistente de cierre de visitas"
```

### Task 5: Generación y descarga del informe PDF

**Files:**
- Modify: `src/frontend/package.json`
- Modify: `src/frontend/package-lock.json`
- Create: `src/frontend/src/visitReportPdf.ts`
- Modify: `src/frontend/src/VisitDetailModal.tsx`
- Create: `src/frontend/test/visitReportPdf.test.ts`
- Create: `src/frontend/test/fixtures/closedVisit.ts`

**Interfaces:**
- Consumes: `VisitDetail` cerrado e inmutable.
- Produces: `buildVisitReportPdf(detail: VisitDetail): Promise<Blob>` y descarga `informe-visita-{id}.pdf`.

- [ ] **Step 1: Install pinned MIT dependency**

Run: `npm install --prefix src/frontend jspdf@4.2.1`.

- [ ] **Step 2: Write failing document-content tests**

Exigir encabezado, cliente, contacto, horario chileno, lugar, objetivo, informe, cada tarea con resolución/justificación, seguimientos, evidencias por nombre, pie y número de página. Probar contenido largo que crea más de una página.

- [ ] **Step 3: Run tests to verify RED**

Run: `npm test --prefix src/frontend -- visitReportPdf.test.ts`

- [ ] **Step 4: Implement deterministic PDF builder**

Usar A4, márgenes de 15 mm, saltos de página antes de desbordar y texto dividido con `splitTextToSize`. No incrustar archivos adjuntos; listar nombre, descripción, tipo y autor.

- [ ] **Step 5: Add closed-visit download action**

Mostrar `Descargar informe PDF` para quien pueda consultar una visita cerrada; deshabilitar durante generación y presentar error seguro.

- [ ] **Step 6: Render and visually inspect a fixture PDF**

Guardar temporalmente en `tmp/pdfs/`, renderizar todas las páginas con `pdftoppm`, inspeccionar PNG y comprobar que no haya texto cortado, superpuesto ni páginas vacías. Eliminar temporales al finalizar.

- [ ] **Step 7: Run frontend suite/build/lint**

Run: `npm test --prefix src/frontend && npm run build --prefix src/frontend && npm run lint --prefix src/frontend`.

- [ ] **Step 8: Commit**

```bash
git commit -m "Genera informe PDF de visita cerrada"
```

### Task 6: Validación integral y cierre operativo de Fase 5

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-12-11-fase-5-cierre-visita-pdf.md`

**Interfaces:**
- Consumes: Tasks 1-5.
- Produces: guía reproducible de despliegue, prueba manual y rollback.

- [ ] **Step 1: Run all automated verification**

Run: backend Release build/suite, frontend suite/build/lint, `docker compose config --quiet` y `git diff --check`.

- [ ] **Step 2: Document VPS deployment**

Incluir `git pull --ff-only`, `docker compose up -d --build api web`, revisión de logs y confirmación de migración.

- [ ] **Step 3: Execute manual acceptance**

1. Abrir visita `ReportPending` como Seller asignado.
2. Confirmar que no permite cerrar con informe incompleto o tarea sin resolver.
3. Resolver una cumplida, una reprogramada, una reemplazada y una incumplida justificada.
4. Agregar seguimiento de terreno y cerrar.
5. Confirmar estado `Cerrada`, historial y notificación al gerente.
6. Descargar PDF y revisar datos, varias páginas y nombres de evidencias.
7. Repetir el cierre con misma clave y confirmar ausencia de duplicados.

- [ ] **Step 4: Record evidence and explicit acceptance**

No declarar Fase 5 cerrada hasta obtener validación del usuario en VPS.

- [ ] **Step 5: Commit**

```bash
git commit -m "Documenta validacion de fase 5"
```

## Self-review

- Cobertura: todas las reglas de Fase 5 y la ampliación PDF tienen tarea y criterio verificable.
- Dependencias: Task 1 define persistencia; Task 2 muta; Task 3 consulta; Tasks 4-5 consumen el contrato; Task 6 valida.
- Fallos críticos cubiertos: concurrencia, idempotencia, versiones obsoletas, textos vacíos/largos, fechas inválidas y móvil.
- Alcance excluido: no crea oportunidades, no envía solicitudes de cotización y no cambia cartera de clientes.
