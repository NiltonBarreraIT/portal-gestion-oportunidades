# Fase 10 Synchronization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sincronizar de forma segura, recuperable y visible el ciclo de cotización desde Cotizaciones hacia Oportunidades.

**Architecture:** Cotizaciones registra eventos de estado en una bandeja transaccional y los entrega mediante webhook HMAC. Oportunidades aplica los eventos con idempotencia y orden monotónico, notifica cambios relevantes y consulta periódicamente el estado remoto como recuperación.

**Tech Stack:** Python/Flask/SQLite-PostgreSQL en Cotizaciones; ASP.NET Core 9/EF Core/PostgreSQL y React/TypeScript en Oportunidades; HMAC-SHA256; workers en segundo plano.

**Spec:** `docs/superpowers/specs/2026-12-13-fase-10-sincronizacion-estados-design.md`

## Global Constraints

- Cotizaciones es la fuente de verdad después de recibir la solicitud.
- Los estados normalizados son `received`, `in_preparation`, `requires_information`, `issued`, `rejected` y `cancelled`.
- Los eventos deben ser firmados, idempotentes y seguros ante desorden.
- Las aclaraciones se responden en Cotizaciones, no en un formulario duplicado de Oportunidades.
- Los secretos se leen exclusivamente desde configuración o variables de entorno.
- Deben preservarse las solicitudes ya integradas y las dos bases soportadas por Cotizaciones.

## Review Focus

- Firma correcta con cuerpo exacto, marca temporal expirada o firma alterada: rechazar sin cambiar estado.
- Evento repetido o con versión anterior: responder correctamente sin duplicar historial ni notificaciones.
- Estado terminal seguido por evento atrasado no terminal: conservar el estado terminal.
- Caída temporal de un portal: operación local continúa y luego converge mediante reintento o conciliación.
- Estado o URL remota no permitidos: registrar fallo de validación sin aceptar datos inseguros.

---

### Task 1: Contrato y estado remoto consultable en Cotizaciones

**Files:**
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/integration.py`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/constants.py`
- Test: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/tests/test_phase10_integration.py`

**Interfaces:**
- Consumes: `quotes.request_status`, `quotes.workflow_status`, correlación de integración existente.
- Produces: `normalize_quote_status(request_status: str, workflow_status: str) -> str` y `GET /api/integration/v1/quote-requests/<id>/status` con `internalId`, `number`, `status`, `sourceStatus`, `version`, `changedAt`, `reason`, `url`.

- [ ] **Step 1: Escribir pruebas fallidas del mapa completo de estados y consulta autenticada.**
- [ ] **Step 2: Ejecutar `pytest tests/test_phase10_integration.py -q` y verificar los fallos esperados.**
- [ ] **Step 3: Implementar el normalizador y el endpoint, rechazando solicitudes desconocidas y estados no permitidos.**
- [ ] **Step 4: Ejecutar las pruebas de fase 10 y la suite de integración existente.**
- [ ] **Step 5: Commit en Cotizaciones: `Expone estado normalizado de cotizaciones`.**

### Task 2: Bandeja de eventos y entrega HMAC en Cotizaciones

**Files:**
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/db.py`
- Create: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/status_webhooks.py`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/__init__.py`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/commercial.py`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/cotizaciones/quotes.py`
- Test: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/tests/test_phase10_webhooks.py`

**Interfaces:**
- Consumes: `normalize_quote_status(...)` de Task 1 y transacciones que cambian estados.
- Produces: `enqueue_quote_status_event(db, quote_id: int, reason: str | None = None)`, `deliver_pending_status_events(now: datetime)`, payload versionado y cabeceras `X-Webhook-Timestamp`/`X-Webhook-Signature`.

- [ ] **Step 1: Escribir pruebas fallidas de creación transaccional, firma sobre bytes exactos, reintento y no bloqueo del cambio local.**
- [ ] **Step 2: Ejecutar `pytest tests/test_phase10_webhooks.py -q` y verificar fallos.**
- [ ] **Step 3: Crear el esquema compatible SQLite/PostgreSQL para eventos, intentos, próxima ejecución y último error.**
- [ ] **Step 4: Implementar serialización determinista, HMAC-SHA256 y entrega con espera incremental.**
- [ ] **Step 5: Encolar desde todas las transiciones relevantes sin duplicar un evento de la misma versión.**
- [ ] **Step 6: Ejecutar pruebas de fase 10 y suite completa de Cotizaciones.**
- [ ] **Step 7: Commit en Cotizaciones: `Publica cambios de estado de cotizaciones`.**

### Task 3: Persistencia idempotente y recepción firmada en Oportunidades

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Domain/Models.cs`
- Modify: `src/backend/PortalOportunidades.Api/Data/AppDbContext.cs`
- Create: `src/backend/PortalOportunidades.Api/Contracts/QuoteStatusContracts.cs`
- Create: `src/backend/PortalOportunidades.Api/Services/QuoteStatusSynchronizer.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs`
- Create: `src/backend/PortalOportunidades.Api/Data/Migrations/<timestamp>_AddQuoteStatusSynchronization.cs`
- Modify: `src/backend/PortalOportunidades.Api/Data/Migrations/AppDbContextModelSnapshot.cs`
- Test: `tests/PortalOportunidades.Api.Tests/QuoteStatusWebhookTests.cs`

**Interfaces:**
- Consumes: payload y cabeceras de Task 2.
- Produces: `QuoteStatusSynchronizer.ApplyAsync(QuoteStatusEvent request, QuoteStatusSource source, CancellationToken)` y `POST /api/integration/v1/quote-status-events`.

- [ ] **Step 1: Escribir pruebas fallidas para firma válida/inválida, expiración, correlación inexistente, duplicado, evento atrasado y protección terminal.**
- [ ] **Step 2: Ejecutar `dotnet test --filter QuoteStatusWebhookTests` y verificar fallos.**
- [ ] **Step 3: Agregar campos remotos a `Opportunity` y entidad `QuoteStatusSyncEvent` con índices únicos por evento y solicitud-versión.**
- [ ] **Step 4: Implementar validación HMAC en tiempo constante, dominio permitido y estados permitidos.**
- [ ] **Step 5: Implementar la aplicación idempotente y auditada del evento.**
- [ ] **Step 6: Generar y revisar la migración EF Core.**
- [ ] **Step 7: Ejecutar pruebas específicas y suite backend completa.**
- [ ] **Step 8: Commit en Oportunidades: `Recibe estados firmados de cotizaciones`.**

### Task 4: Notificaciones de cambios relevantes

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Services/QuoteStatusSynchronizer.cs`
- Test: `tests/PortalOportunidades.Api.Tests/QuoteStatusNotificationTests.cs`

**Interfaces:**
- Consumes: transición aplicada por `QuoteStatusSynchronizer` de Task 3.
- Produces: notificaciones y correos deduplicados para vendedor y rol `CommercialManager`.

- [ ] **Step 1: Escribir pruebas fallidas para `requires_information`, `issued`, `rejected`, `cancelled` y duplicados.**
- [ ] **Step 2: Ejecutar `dotnet test --filter QuoteStatusNotificationTests` y verificar fallos.**
- [ ] **Step 3: Crear notificaciones con motivo, número y enlace validado; usar claves de deduplicación evento-destinatario.**
- [ ] **Step 4: Verificar que estados intermedios no generen correo innecesario.**
- [ ] **Step 5: Ejecutar suite backend completa.**
- [ ] **Step 6: Commit en Oportunidades: `Notifica avances de cotizaciones`.**

### Task 5: Conciliación periódica de recuperación

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Services/QuotesPortalCatalog.cs`
- Create: `src/backend/PortalOportunidades.Api/Services/QuoteStatusReconciliationWorker.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs`
- Test: `tests/PortalOportunidades.Api.Tests/QuoteStatusReconciliationTests.cs`

**Interfaces:**
- Consumes: endpoint de Task 1 y `QuoteStatusSynchronizer.ApplyAsync(...)` de Task 3.
- Produces: `QuotesPortalCatalog.GetQuoteStatusAsync(long internalId, CancellationToken)` y worker configurable.

- [ ] **Step 1: Escribir pruebas fallidas de consulta autenticada, recuperación de evento perdido, timeout y ausencia de doble notificación.**
- [ ] **Step 2: Ejecutar `dotnet test --filter QuoteStatusReconciliationTests` y verificar fallos.**
- [ ] **Step 3: Implementar cliente de consulta y opciones de intervalo/lote.**
- [ ] **Step 4: Implementar worker para solicitudes no terminales y fallidas usando el sincronizador común.**
- [ ] **Step 5: Registrar el worker y comprobar cancelación limpia.**
- [ ] **Step 6: Ejecutar suite backend completa.**
- [ ] **Step 7: Commit en Oportunidades: `Reconcilia estados de cotizaciones`.**

### Task 6: Estado e historial en la interfaz de Oportunidades

**Files:**
- Modify: `src/backend/PortalOportunidades.Api/Contracts/OpportunityContracts.cs`
- Modify: `src/backend/PortalOportunidades.Api/Program.cs`
- Modify: `src/frontend/src/api.ts`
- Modify: `src/frontend/src/OpportunityDetail.tsx`
- Modify: `src/frontend/src/index.css`
- Test: `src/frontend/test/OpportunityDetail.test.tsx`

**Interfaces:**
- Consumes: estado, motivo, URL, fecha e historial persistidos en Tasks 3–5.
- Produces: DTO ampliado y presentación legible con `Abrir en Cotizaciones` e historial desplegable.

- [ ] **Step 1: Escribir pruebas fallidas para todos los estados, motivo requerido, enlace y ausencia del formulario de respuesta.**
- [ ] **Step 2: Ejecutar `npm test -- --run OpportunityDetail.test.tsx` y verificar fallos.**
- [ ] **Step 3: Ampliar DTO backend y tipos frontend con el historial ordenado.**
- [ ] **Step 4: Implementar tarjeta de estado y llamada destacada para `requires_information`.**
- [ ] **Step 5: Implementar historial accesible y estilos responsive sin alterar el tablero cerrado.**
- [ ] **Step 6: Ejecutar pruebas frontend, build y suite backend.**
- [ ] **Step 7: Commit en Oportunidades: `Muestra ciclo sincronizado de cotizaciones`.**

### Task 7: Compatibilidad, documentación y verificación integral

**Files:**
- Modify: `.env.example`
- Modify: `src/frontend/.env.example`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/.env.example`
- Modify: `README.md`
- Modify: `D:/Desarrollos_Claude/Plataforma_Cotizaciones_ITS_MVP/README.md`
- Create: `docs/superpowers/verification/2026-12-13-fase-10.md`

**Interfaces:**
- Consumes: todas las tareas anteriores.
- Produces: configuración operativa, procedimiento de despliegue y evidencia de aceptación.

- [ ] **Step 1: Documentar URL, secreto, intervalos, activación escalonada y rotación del secreto.**
- [ ] **Step 2: Probar migración con una solicitud integrada preexistente y confirmar que conserva número/correlación.**
- [ ] **Step 3: Ejecutar suite completa de Cotizaciones y registrar resultado.**
- [ ] **Step 4: Ejecutar `dotnet test`, pruebas frontend y `npm run build`; registrar resultados.**
- [ ] **Step 5: Ejecutar un flujo local extremo a extremo, incluida caída temporal y conciliación.**
- [ ] **Step 6: Revisar `git diff --check` y confirmar que no se incluyen cambios ajenos.**
- [ ] **Step 7: Commit de documentación: `Documenta despliegue de sincronizacion de estados`.**
