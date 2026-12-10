# Diseño Fase 3 — Detalle, preparación y ejecución inicial de visita

## Intención

Permitir consultar una visita desde el calendario y gestionar sus tareas y comentarios sin alterar la planificación aprobada. La actividad del vendedor asignado determina el inicio de la preparación o ejecución; la actividad de supervisión queda auditada, pero no cambia por sí sola el estado general de la visita.

## Objetivos

- Abrir visitas enviadas y posteriores en un modal amplio de detalle.
- Mostrar toda la información autorizada del agendamiento en modo consulta.
- Separar tareas por origen y señalar las obligatorias.
- Permitir al vendedor asignado actualizar tareas y registrar comentarios.
- Permitir al Directorio agregar tareas, actualizar estados y comentar.
- Permitir comentarios generales de la visita y comentarios asociados a tareas.
- Mantener un historial cronológico y auditable.
- Preparar la base para informe, cierre y oportunidades sin implementarlos todavía.

## Fuera de alcance

- Informe de terreno y adjuntos: Fase 4.
- Resolución final de tareas pendientes y cierre: Fase 5.
- Creación de oportunidades: Fase 6.
- Envío de solicitud de cotización: Fase 7.
- Sincronización de clientes, contactos y carteras desde Cotizaciones: Fase 8.
- Modificaciones al Portal de Cotizaciones.

## Enfoque de interfaz

Se utilizará un **modal amplio de detalle**, porque mantiene al usuario dentro del calendario y reutiliza el patrón actual. Sus secciones podrán migrarse a una página completa en fases posteriores sin cambiar los contratos internos.

## Comportamiento desde el calendario

- `Draft` y `ChangesRequested`: abren el formulario editable existente para actores autorizados.
- `PendingApproval`: abre el detalle de solo lectura y conserva las acciones de decisión para los roles autorizados.
- `Rejected`: abre el detalle con el motivo.
- `Approved`, `InPreparation`, `InExecution`, `ReportPending`, `Closed` y `Cancelled`: abren el detalle correspondiente.
- Una visita aprobada o posterior nunca abre el formulario de planificación.
- El doble clic sobre un evento no crea accidentalmente otra visita.

## Estructura del modal

### Encabezado y planificación

- Cliente, contacto y estado.
- Fecha y horario en `America/Santiago`.
- Lugar o modalidad, objetivo y actividades planificadas.
- Vendedor asignado y creador de la visita.
- Actor que aprobó y fecha de aprobación, cuando corresponda.
- Motivo de corrección o rechazo, cuando exista.

Después del envío, estos datos son de solo lectura desde este modal.

### Tareas

Cada tarea muestra descripción, responsable, origen, obligatoriedad, plazo, estado, versión y comentarios.

Se presentan grupos diferenciados:

- Tareas propuestas por el vendedor.
- Tareas agregadas durante la aprobación.
- Tareas agregadas por el Directorio.

Las tareas agregadas por Gerente, Administrador o Directorio son obligatorias. Después del envío no se puede editar descripción, origen, responsable u obligatoriedad, ni eliminar una tarea.

### Historial

Se muestran cronológicamente:

- Creación y envío.
- Solicitudes de corrección, rechazo y aprobación.
- Tareas agregadas.
- Inicio de preparación o ejecución.
- Cambios de estado de tareas.
- Comentarios de avance.

El orden estable es `CreatedAt` y luego `Id`.

## Roles y permisos

### Creación y aprobación

- Vendedor, Gerente, Administrador y Directorio pueden agendar una visita.
- Gerente, Administrador y Directorio pueden asignarla a un vendedor.
- En una creación delegada, `sellerId` es obligatorio y el servidor valida que corresponda a un usuario activo con rol `Seller`.
- Cuando crea un Vendedor, el servidor ignora cualquier asignación externa y utiliza al actor autenticado.
- La API expone un listado de vendedores activos elegibles para Gerente, Administrador y Directorio.
- Toda visita sigue `Draft → PendingApproval → decisión`; no hay aprobación implícita por el rol del creador.
- Gerente, Administrador o Directorio pueden aprobar su propia solicitud una vez enviada.
- Gerente, Administrador y Directorio pueden aprobar, solicitar correcciones o rechazar según el alcance definido en Fase 2.
- El creador controla el borrador delegado: puede editarlo, eliminarlo y enviarlo.
- El vendedor asignado puede consultarlo, pero no modificarlo mientras sea borrador; comienza a operar tareas y comentarios después de la aprobación.
- Si una visita delegada vuelve a `ChangesRequested`, el creador continúa siendo quien la corrige y reenvía; el vendedor asignado permanece en consulta.

### Operación posterior a la aprobación

| Acción | Vendedor asignado | Gerente | Administrador | Directorio |
|---|:---:|:---:|:---:|:---:|
| Consultar detalle | Sí | Sí | Sí | Sí |
| Cambiar estado de tarea | Sí | No | No | Sí |
| Agregar comentario de tarea | Sí | No | No | Sí |
| Agregar tarea después de aprobar | No | No | No | Sí |
| Editar planificación aprobada | No | No | No | No |
| Completar informe | Fase 4 | No | No | No |
| Cerrar visita | Fase 5 | No | No | No |

- Solo el vendedor asignado podrá completar el informe y cerrar la visita en sus respectivas fases.
- Un vendedor ajeno recibe `404` para evitar enumeración.
- Directorio tiene consulta global de visitas, pendientes y aprobadas; sus mutaciones se limitan a las capacidades expresas de esta matriz.
- Para poder agendar, Directorio dispone además de lectura global de clientes y contactos, sin capacidad de modificarlos.
- Gerente y Administrador conservan los alcances de supervisión definidos en Fase 2.
- La navegación del Directorio incorpora calendario, detalle y bandeja de aprobaciones.

## Estados de visita y disparadores

Se incorpora `InExecution` al flujo persistido.

- Actividad del vendedor antes de `StartsAt`: `Approved → InPreparation`.
- Actividad del vendedor desde `StartsAt`: `Approved` o `InPreparation → InExecution`.
- “Actividad” significa cambiar una tarea o agregar un comentario válido.
- Un comentario general válido del vendedor asignado también cuenta como actividad.
- Alcanzar `StartsAt` sin actividad no cambia automáticamente el estado.
- Acciones del Directorio nunca cambian el estado general de la visita.
- Gerente y Administrador son de solo lectura en esta etapa y tampoco producen transiciones.
- Los eventos de inicio de preparación y ejecución se registran una sola vez, incluso ante solicitudes concurrentes.

Las operaciones de tareas solo se aceptan si la visita está en `Approved`, `InPreparation`, `InExecution` o `ReportPending`. Se rechazan en `Draft`, `PendingApproval`, `ChangesRequested`, `Rejected`, `Closed` y `Cancelled`.

## Estados y transiciones de tareas

Estados disponibles en esta fase:

- `Pending → InProgress` o `Completed`.
- `InProgress → Pending` o `Completed`.
- `Completed → InProgress` para corregir una marcación errónea antes del cierre.
- Enviar el mismo estado no genera un nuevo evento ni incrementa la versión.

`Rescheduled`, `Replaced`, `ClosedUnfulfilled` y `Cancelled` quedan reservados para la Fase 5 y son rechazados por la API de esta fase.

## Comentarios de avance

- Cada comentario de tarea pertenece a una tarea.
- Contiene autor, fecha UTC, texto e identificador de tarea.
- El texto se recorta, es obligatorio y admite hasta 2.000 caracteres.
- No se edita ni elimina; una corrección se registra como un comentario nuevo.
- Los comentarios del vendedor asignado pueden disparar la transición de visita.
- Los comentarios del Directorio quedan auditados, pero no alteran el estado de visita.
- No se generan correos ni notificaciones por cada comentario o cambio de tarea.

También existen comentarios generales de visita:

- Se almacenan en `VisitComment` y no requieren que exista una tarea.
- Aplican las mismas reglas de texto, inmutabilidad e idempotencia.
- Vendedor asignado y Directorio pueden crearlos.
- Solo los creados por el vendedor asignado pueden cambiar el estado general.

## Modelo de datos

### VisitTask

- Incorpora `Version` numérica para concurrencia optimista.
- El alta posterior a aprobación registra origen `Board`, creador y obligatoriedad.
- `TaskOrigin.Seller` y el valor actualmente usado por `Manager` conservan sus números persistidos. Ese segundo valor pasa a representarse conceptualmente como `Approval`; `Board` se agrega con un valor nuevo explícito.

### Visit

- Incorpora `CreatedById`, con FK e índice, para controlar el borrador delegado y mostrar su creador.
- La migración admite temporalmente datos históricos sin creador o realiza un backfill verificable.
- `VisitStatus` conserva todos los valores numéricos existentes; `InExecution` se agrega con un valor explícito nuevo sin desplazar `ReportPending`, `Closed` ni `Cancelled`.

### VisitTaskComment

- `Id`.
- `VisitTaskId`.
- `AuthorUserId`.
- `Text`.
- `CreatedAt` UTC.

### VisitComment

- `Id`.
- `VisitId`.
- `AuthorUserId`.
- `Text`.
- `CreatedAt` UTC.

Índices:

- `(VisitTaskId, CreatedAt, Id)` para lectura estable.
- Restricción única de idempotencia por operación y actor.

La idempotencia se centraliza exclusivamente en `IdempotencyRecord`, con actor, operación, clave, hash del payload y recurso resultante. Cubre creación de tareas, comentarios de tarea y comentarios generales, incluida la regla “misma clave con payload distinto = 409”; la clave no se duplica en las entidades de dominio.

La base de datos conserva cascada entre visita, tarea y comentario. La aplicación solo permite eliminar una visita cuando todavía es borrador.

### Auditoría

Se registran sin enviar correo ni notificación:

- `visit_task.added`.
- `visit_task.status_changed` con estado anterior y nuevo.
- `visit_task.comment_added` con identificador, sin copiar texto sensible.
- `visit.preparation_started`.
- `visit.execution_started`.

La mutación de tarea o comentario, la transición de visita y sus eventos se confirman en una sola transacción.
Se crea un registrador de auditoría sin efectos laterales; no se reutiliza `EventRecorder.Record`, porque ese servicio genera notificaciones.
Los registros incorporan `VisitId` indexado y metadata estructurada con `taskId` cuando corresponda, para reconstruir el historial completo por visita.

## Contratos de API

### Consultar detalle

`GET /api/visitas/{id}` devuelve un DTO dedicado, no el grafo de Entity Framework: planificación, actores, decisión, tareas con `version`, comentarios, historial y capacidades del usuario actual.

### Listar vendedores elegibles

`GET /api/actores/vendedores` devuelve vendedores activos para los roles autorizados a realizar asignaciones delegadas.

### Actualizar estado

`PATCH /api/visitas/{visitId}/tareas/{taskId}/estado`

```json
{ "status": "InProgress", "version": 3 }
```

- `status` se recibe como texto y se valida explícitamente, sin cambiar globalmente la serialización de enums existente.
- La actualización es condicionada por `version`.
- Devuelve la tarea actualizada y su nueva versión.
- Una versión obsoleta devuelve `409`.

### Agregar comentario

`POST /api/visitas/{visitId}/tareas/{taskId}/comentarios`

Cabecera obligatoria: `Idempotency-Key`.

```json
{ "text": "Presentación preparada; falta confirmar al especialista." }
```

- Misma clave y mismo payload: devuelve el comentario existente.
- Misma clave y payload diferente: devuelve `409`.

### Agregar tarea del Directorio

`POST /api/visitas/{visitId}/tareas`

Cabecera obligatoria: `Idempotency-Key`.

```json
{ "description": "Confirmar condiciones comerciales", "dueAt": null }
```

La API fija servidoramente el responsable como vendedor asignado, origen `Board` y obligatoriedad `true`.

### Agregar comentario general

`POST /api/visitas/{visitId}/comentarios`

Usa `Idempotency-Key` y las mismas reglas de validación e idempotencia que los comentarios de tarea.

## Interfaz, errores y concurrencia

- Carga: indicador dentro del modal.
- `404`: cerrar el modal y mostrar recurso no disponible.
- `403`: retirar acciones después de revalidar capacidades.
- `409`: refrescar el detalle e informar la actualización concurrente o conflicto de idempotencia.
- Error de red: conservar modal y contenido escrito para reintentar.
- Durante un envío se bloquea solo la acción afectada.
- Una mutación exitosa actualiza el modal sin recargar todo el portal.
- Si dos tareas distintas intentan iniciar simultáneamente la preparación o ejecución, el servicio resuelve la transición de visita de forma condicional y reintenta la mutación perdedora; ambas tareas se conservan y el evento general se registra una sola vez.

## Pruebas mínimas

- Cada rol abre el detalle conforme a su alcance; vendedor ajeno obtiene `404`.
- Una visita aprobada nunca abre el formulario editable.
- Gerente y Administrador reciben `403` al operar tareas.
- Directorio agrega tarea obligatoria y puede actualizarla/comentarla.
- Directorio consulta globalmente calendario, pendientes y visitas aprobadas.
- Directorio consulta clientes y contactos para crear una planificación, pero no los modifica.
- Gerente, Administrador y Directorio crean visitas delegadas con vendedor válido.
- Seller no puede asignar una visita a otro vendedor.
- Se rechazan vendedores inexistentes, inactivos o con un rol diferente.
- Solo el creador edita, elimina y envía un borrador delegado.
- Solo el creador corrige y reenvía una visita delegada en `ChangesRequested`.
- Gerente, Administrador y Directorio pueden aprobar explícitamente su propia solicitud enviada.
- Solo actividad del vendedor dispara `InPreparation` o `InExecution` según la hora.
- Actividad del Directorio no cambia el estado de visita.
- Comentarios generales funcionan aunque la visita no tenga tareas.
- Los eventos de transición se crean una sola vez bajo concurrencia.
- La matriz de estados de tarea se cumple; estados de Fase 5 se rechazan.
- Visitas en estados no operables rechazan cambios.
- Comentarios inválidos se rechazan y reintentos idempotentes no duplican.
- Dos actualizaciones con la misma versión producen un éxito y un `409`.
- No se envían correos por comentarios o avances de tareas.
- No se generan tampoco notificaciones para eventos registrados mediante auditoría interna.
- Los valores numéricos históricos de estados y orígenes se conservan tras la migración.
- Dos tareas distintas pueden actualizarse durante la primera transición sin perder ninguna mutación.
- El modal muestra horario chileno, tareas separadas e historial estable.
- Suites, lint y compilaciones pasan.

## Criterios de cierre

- El calendario abre un detalle informativo para visitas enviadas y posteriores.
- La planificación aprobada es inmutable desde el detalle.
- Las tareas aparecen separadas por origen y obligatoriedad.
- Vendedor y Directorio operan únicamente lo autorizado.
- Solo la actividad del vendedor mueve la visita a preparación o ejecución.
- Los cambios son atómicos, auditables, idempotentes y seguros ante concurrencia.
- Docker y el flujo manual se validan en la VPS antes de declarar cerrada la fase.

## Dependencias posteriores

- Fase 4 habilitará el informe y los adjuntos solo al vendedor asignado.
- Fase 5 permitirá al vendedor resolver tareas pendientes con justificación y cerrar.
- La sincronización de cartera desde Cotizaciones sigue pendiente de la Fase 8.
- Si las Fases 4–6 superan el espacio razonable del modal, el contenido migrará a una página conservando endpoints y componentes internos.
