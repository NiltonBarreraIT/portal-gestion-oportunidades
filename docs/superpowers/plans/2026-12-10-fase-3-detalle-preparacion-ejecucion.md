# Fase 3: Detalle, preparación y ejecución inicial — Implementation Plan

> **Para agentes de implementación:** ejecutar tarea por tarea con desarrollo guiado por pruebas. No modificar el Portal de Cotizaciones. Mantener cada commit limitado al objetivo de su tarea.

**Objetivo:** Permitir consultar una visita aprobada, operar tareas y comentarios con permisos por rol, y mover automáticamente la visita a preparación o ejecución únicamente por actividad del vendedor asignado.

**Arquitectura:** La API será la autoridad de autorización y entregará un DTO de detalle con capacidades explícitas. Los avances se procesarán en servicios transaccionales con auditoría silenciosa, concurrencia optimista e idempotencia persistida. React abrirá un modal de detalle desde calendario, aprobaciones y notificaciones, y renderizará acciones según las capacidades entregadas por la API.

**Stack:** ASP.NET Core 9 Minimal API, EF Core 9, PostgreSQL 17, xUnit, React 19, TypeScript, Vite, Vitest, Testing Library y Docker Compose.

**Especificación:** `docs/superpowers/specs/2026-12-10-fase-3-detalle-preparacion-visita-design.md`

## Restricciones globales

- No modificar `D:\Desarrollos_Claude\Plataforma_Cotizaciones_ITS_MVP`.
- Conservar los valores numéricos persistidos de todos los enums existentes.
- Almacenar fechas en UTC y mostrarlas en `America/Santiago`.
- La API decide permisos; el frontend solo representa capacidades.
- Gerente y Administrador consultan tareas, pero no las operan.
- Directorio consulta globalmente y puede agregar/actualizar tareas y comentarios, sin cerrar visitas.
- Solo la actividad del vendedor asignado cambia el estado general.
- Solo el vendedor asignado podrá informar y cerrar en fases posteriores.
- Los avances no generan correos ni notificaciones.
- Un vendedor ajeno recibe `404`.

---

## Task 1: Compatibilidad y modelo de dominio

**Archivos:** `Domain/Models.cs`, `Data/AppDbContext.cs`, migraciones EF, `DomainCompatibilityTests.cs`.

- [ ] Escribir pruebas rojas para valores históricos de `VisitStatus`, `TaskOrigin` y `TaskStatus`, además de índices, FKs y concurrencia.
- [ ] Asignar valores explícitos a enums. Agregar `InExecution` y `TaskOrigin.Board` sin desplazar valores existentes.
- [ ] Mantener internamente `TaskOrigin.Manager`; presentarlo como “Aprobación” solo en DTO/UI.
- [ ] Agregar `Visit.CreatedById` nullable e indexado, `VisitTask.Version`, `VisitTaskComment`, `VisitComment`, `IdempotencyRecord`, `AuditLog.VisitId` y `MetadataJson`.
- [ ] Crear migración `AddPhase3VisitExecution`; no inferir creador histórico ni reescribir estados existentes.
- [ ] Ejecutar pruebas y generar script idempotente de migración.
- [ ] Commit: `feat: ampliar dominio para detalle y ejecución de visitas`.

## Task 2: Auditoría silenciosa e idempotencia

**Archivos:** nuevos `Services/AuditRecorder.cs`, `Services/IdempotencyService.cs` y sus pruebas.

- [ ] Probar que auditoría crea únicamente `AuditLog`, sin `Notification` ni `EmailOutbox`.
- [ ] Probar clave única `(ActorUserId, Operation, Key)`: mismo hash devuelve el recurso previo; hash distinto produce conflicto.
- [ ] Implementar metadata estructurada y hash canónico del payload.
- [ ] Registrar servicios sin reutilizar `EventRecorder.Record`.
- [ ] Commit: `feat: agregar auditoría silenciosa e idempotencia`.

## Task 3: Creación delegada y propiedad del borrador

**Archivos:** `Program.cs`, `Security/VisitAccess.cs`, `Security/ActorEndpoints.cs`, nuevo `DelegatedVisitPlanningTests.cs`.

- [ ] Probar que Seller siempre se asigna a sí mismo.
- [ ] Probar que Gerente, Administrador y Directorio seleccionan un Seller activo.
- [ ] Rechazar seller inexistente, inactivo o con otro rol.
- [ ] Probar que solo `CreatedById` edita, elimina, envía, corrige y reenvía un borrador delegado.
- [ ] Permitir al vendedor asignado consultarlo, pero no mutarlo antes de aprobación.
- [ ] Permitir autoaprobación explícita de roles supervisores después del envío.
- [ ] Agregar `CreateVisitRequest.SellerId?`, fijar siempre `CreatedById` desde el actor y crear `GET /api/actores/vendedores`.
- [ ] Para datos históricos sin creador, conservar solo compatibilidad segura con su vendedor propietario.
- [ ] Commit: `feat: permitir planificación delegada de visitas`.

## Task 4: Alcance de Directorio y lectura de clientes

**Archivos:** `VisitAccess.cs`, endpoints de clientes, `VisitAccessTests.cs`, `ActorEndpointTests.cs`.

- [ ] Probar que Directorio lista y consulta todas las visitas, clientes y contactos.
- [ ] Probar que Directorio no crea, edita ni desactiva clientes/contactos.
- [ ] Mantener `404` para Seller ajeno.
- [ ] Separar autorización de lectura y escritura de maestros.
- [ ] Commit: `feat: habilitar consulta comercial para directorio`.

## Task 5: DTO de detalle, capacidades e historial

**Archivos:** nuevos `Contracts/VisitDetailDto.cs`, `Services/VisitDetailQuery.cs`, `VisitDetailTests.cs`; modificar `GET /api/visitas/{id}`.

- [ ] Probar planificación, creador, vendedor, aprobador, decisión, tareas con versión, comentarios, historial ordenado y capacidades.
- [ ] Incluir capacidades `canEditPlanning`, `canDecide`, `canUpdateTasks`, `canAddBoardTask`, `canComment` y `canClose`.
- [ ] Implementar consulta dedicada sin exponer grafos EF.
- [ ] Ordenar historial por `CreatedAt` y luego `Id`.
- [ ] Conservar un `VisitSummary` liviano para calendario y aprobaciones.
- [ ] Commit: `feat: exponer detalle autorizado de visita`.

## Task 6: Transiciones de tareas y visita

**Archivos:** nuevos `Services/VisitTaskService.cs`, `Contracts/UpdateTaskStatusRequest.cs`, `VisitTaskStateTests.cs`; endpoint PATCH de estado.

- [ ] Probar matriz completa, mismo estado sin efectos, rechazo de estados de Fase 5 y estados de visita no operables.
- [ ] Probar permisos Seller/Board frente a Gerente/Admin.
- [ ] Probar versión obsoleta con `409`.
- [ ] Probar dos tareas distintas durante la primera transición: ambas persisten y el evento general aparece una vez.
- [ ] Implementar validación textual explícita y actualización condicionada por `Version`.
- [ ] Resolver transición general con operación condicional y reintento corto dentro de la operación transaccional.
- [ ] Usar SQLite relacional y repetir concurrencia crítica en PostgreSQL antes de publicar.
- [ ] Commit: `feat: registrar avances de tareas con concurrencia`.

## Task 7: Comentarios y tareas del Directorio

**Archivos:** contratos nuevos, endpoints POST, `VisitCommentTests.cs`, `BoardVisitTaskTests.cs`.

- [ ] Probar texto obligatorio y máximo 2.000 caracteres.
- [ ] Probar Seller y Board autorizados; Gerente/Admin rechazados.
- [ ] Probar comentario general sin tareas e idempotencia completa.
- [ ] Probar que solo un comentario Seller dispara preparación/ejecución.
- [ ] Probar que Board agrega tarea con vendedor asignado, `Origin=Board`, `IsRequired=true` y creador fijados por servidor.
- [ ] Verificar cero notificaciones y correos.
- [ ] Commit: `feat: agregar comentarios y tareas de directorio`.

## Task 8: Contratos frontend, permisos y planificación delegada

**Archivos:** `src/frontend/src/api.ts`, `access.ts`, `VisitModal.tsx`, `App.tsx` y pruebas.

- [ ] Agregar `VisitSummary`, `VisitDetail`, capacidades, tareas, comentarios, historial y `EligibleSeller`.
- [ ] Probar payload `{status, version}`, `Idempotency-Key`, `sellerId` y `AbortSignal`.
- [ ] Habilitar creación para Gerente, Administrador y Directorio.
- [ ] Habilitar Calendario, Clientes, Aprobaciones y notificaciones para Directorio.
- [ ] Cargar selector obligatorio de vendedor solo para roles delegadores; fallar de forma segura si no carga.
- [ ] Seller nunca ve selector ni puede asignar a otro.
- [ ] Commit: `feat: habilitar planificación delegada en frontend`.

## Task 9: Modal operativo de detalle

**Archivos:** nuevos `VisitDetailModal.tsx`, `VisitTaskSection.tsx`, `VisitComments.tsx`, `VisitHistory.tsx`, pruebas y estilos.

- [ ] Hacer que el modal reciba `visitId` y consulte el DTO con su propio `AbortController`.
- [ ] Probar cliente, contacto, actores, horario Chile, planificación, decisión, tareas agrupadas, comentarios e historial.
- [ ] Renderizar acciones únicamente desde `capabilities`.
- [ ] Probar Seller/Board operativos y Gerente/Admin de solo lectura.
- [ ] Cubrir carga, vacío, `403`, `404`, `409`, red, Escape, foco y scroll interno.
- [ ] Mostrar estados y obligatoriedad sin depender solo del color.
- [ ] Commit: `feat: mostrar detalle operativo de visita`.

## Task 10: Mutaciones frontend y concurrencia

**Archivos:** componentes del Task 9, `api.ts`, `VisitDetailModal.test.tsx`.

- [ ] Enviar versión de tarea, bloquear solo la acción afectada y omitir estado idéntico.
- [ ] Reemplazar tarea y versión tras éxito; refrescar detalle ante `409`.
- [ ] Validar comentarios, conservar texto ante error y reutilizar clave en el reintento lógico.
- [ ] Agregar tarea Board solo cuando `canAddBoardTask` sea verdadero.
- [ ] Actualizar estado general visible desde la respuesta sin recargar toda la aplicación.
- [ ] Commit: `feat: operar tareas y comentarios desde detalle`.

## Task 11: Integración del flujo comercial

**Archivos:** `App.tsx`, `CalendarPage.tsx`, `ApprovalsPage.tsx`, `NotificationsPanel.tsx`, `ClientsPage.tsx` y pruebas.

- [ ] Reemplazar el toast de visita no editable por el modal de detalle.
- [ ] Abrir editor solo para borradores/correcciones cuando `canEditPlanning` lo permita.
- [ ] Integrar calendario, aprobaciones y notificaciones con el mismo detalle.
- [ ] Evitar que doble clic sobre evento cree otra visita.
- [ ] Agregar etiquetas para `InPreparation`, `InExecution`, `ReportPending`, `Closed` y `Cancelled`.
- [ ] Usar siempre `America/Santiago`.
- [ ] Dar a Directorio vista de clientes/contactos de solo lectura.
- [ ] Eliminar botones anidados/HTML inválido del calendario.
- [ ] Commit: `feat: integrar detalle de visita en flujo comercial`.

## Task 12: Verificación integral y publicación controlada

- [ ] Ejecutar:

```powershell
dotnet test tests/PortalOportunidades.Api.Tests/PortalOportunidades.Api.Tests.csproj
dotnet build src/backend/PortalOportunidades.Api/PortalOportunidades.Api.csproj -c Release
npm test --prefix src/frontend
npm run lint --prefix src/frontend
npm run build --prefix src/frontend
```

- [ ] Extraer endpoints de `Program.cs` solo si es necesario, como refactor mecánico separado y con suites verdes antes/después.
- [ ] Aplicar migración sobre una copia de PostgreSQL pre-Fase 3 y comprobar estados históricos.
- [ ] Validar Docker/PostgreSQL, concurrencia y ausencia de notificaciones/outbox.
- [ ] En VPS validar los cuatro roles, visita delegada, autoaprobación explícita, tareas, comentarios y horarios.
- [ ] Confirmar que una aprobada nunca vuelve al formulario editable.
- [ ] Commit: `test: validar flujo completo de fase 3`.

## Criterio de finalización

La Fase 3 queda técnicamente implementada cuando todas las pruebas, lint y compilaciones pasan. Queda operativamente cerrada solo después de migrar y validar el flujo real en la VPS con PostgreSQL y los cuatro roles.
