# Diseño del MVP vertical: visita a oportunidad

## Intención

Completar un flujo comercial mínimo, coherente y demostrable desde la solicitud de una visita hasta la creación de una oportunidad. El trabajo se ejecutará por etapas verticales: cada etapa debe incluir interfaz, API, persistencia, permisos, pruebas y despliegue antes de comenzar la siguiente.

## Objetivos

- Permitir que el vendedor planifique, envíe y consulte una visita.
- Permitir que el gerente revise, agregue tareas obligatorias y decida la solicitud.
- Permitir que el vendedor prepare, ejecute y cierre una visita aprobada.
- Registrar el resultado de cada tarea y justificar las pendientes.
- Registrar hallazgos, acuerdos, necesidades y nuevas tareas surgidas en terreno.
- Crear una o más oportunidades desde el cierre y conservar el vínculo con la visita.
- Mantener permisos, estados, auditoría y notificaciones coherentes durante todo el recorrido.

## Fuera de este MVP

- Embudo comercial completo y automatizaciones de seguimiento.
- Solicitud e integración con el Portal de Cotizaciones.
- Dominio, HTTPS y autenticación productiva con Microsoft Entra ID.
- Integración con calendarios externos, aplicación móvil y analítica avanzada.
- Correos productivos; se conservará el outbox para conectarlo posteriormente.

## Restricciones

- Se mantiene la arquitectura actual: React, ASP.NET Core, PostgreSQL y Docker Compose.
- El ambiente publicado seguirá en modo demostración durante la construcción.
- PostgreSQL almacenará fechas en UTC y la interfaz las mostrará en `America/Santiago`.
- Solo los borradores propios y las visitas devueltas para corrección se pueden editar.
- La identidad del vendedor o gerente se obtiene de la sesión; la API no confiará en identificadores enviados por el navegador.
- El vendedor solo puede consultar y operar visitas asignadas a su `SellerId`; gerente y administrador acceden según su alcance.
- Las tareas agregadas por el gerente son obligatorias y no pueden ser eliminadas por el vendedor.
- Una visita puede cerrarse con tareas pendientes únicamente si cada una tiene justificación y resultado.

## Enfoques considerados

### 1. Flujo vertical por etapas — seleccionado

Cada etapa queda funcional de punta a punta antes de avanzar. Facilita las validaciones del usuario en la VPS y reduce pantallas simuladas o contratos inconclusos.

### 2. Backend completo primero

Reduce cambios de contratos durante el desarrollo, pero posterga la validación visual y funcional que ha sido clave para detectar errores del negocio.

### 3. Pantallas completas primero

Hace visible el portal rápidamente, pero produce datos simulados y retrabajo al conectar reglas, estados y permisos reales.

## Flujo objetivo

```mermaid
flowchart LR
    A[Borrador] --> B[Pendiente de aprobación]
    B -->|Corregir| A
    B -->|Rechazar| C[Rechazada]
    B -->|Aprobar| D[Aprobada / preparación]
    D --> E[Visita realizada / informe pendiente]
    E --> F[Cierre e informe]
    F --> G{¿Se detectó oportunidad?}
    G -->|Sí| H[Oportunidad creada]
    G -->|No| I[Resultado sin oportunidad]
    H --> J[Visita cerrada]
    I --> J
```

## Etapas de implementación

### Etapa 1 — Consolidar planificación y aprobación

Alcance:

- Corregir navegación al cambiar de rol.
- Mostrar errores de autorización comprensibles.
- Eliminar accesos de aprobación para vendedores.
- Mantener creación, corrección, rechazo y aprobación ya existentes.
- Confirmar que una visita aprobada queda bloqueada para edición.

Criterio de cierre:

- Vendedor crea y envía.
- Gerente agrega tareas y aprueba.
- Vendedor no puede aprobar ni editar una visita aprobada.
- Las pruebas automatizadas cubren permisos y transiciones.

### Etapa 2 — Detalle y preparación de visita aprobada

Alcance:

- Crear la pantalla `Detalle de visita` en modo consulta.
- Mostrar cliente, contacto, horario chileno, lugar, objetivo, actividades, estado e historial básico.
- Separar visualmente tareas del vendedor y tareas obligatorias del gerente.
- Permitir marcar tareas como pendientes, en progreso o cumplidas antes de la visita.
- Mostrar el formulario de edición solo para borradores y correcciones solicitadas.
- Derivar la identidad del actor en la API y validar la propiedad de cada visita.
- Distinguir tareas de preparación, tareas obligatorias del gerente y tareas surgidas en terreno mediante origen y categoría.

Criterio de cierre:

- Una visita aprobada se abre en modo consulta desde calendario.
- Las tareas del gerente conservan origen y obligatoriedad.
- El vendedor no puede eliminar tareas del gerente ni cambiar la planificación aprobada.

### Etapa 3 — Ejecución e informe de visita

Alcance:

- Habilitar `Registrar informe` cuando llega la fecha de la visita.
- Capturar resumen, necesidades, acuerdos, próximos pasos y observaciones.
- Permitir adjuntar evidencias con límites configurables.
- Permitir crear tareas nuevas detectadas en terreno.
- Cambiar el estado a `Informe pendiente` al finalizar el horario de una visita no cerrada.
- Generar diariamente la notificación y una entrada en `EmailOutbox` para visitas vencidas no cerradas, aunque el envío SMTP se conecte más adelante.

Criterio de cierre:

- El informe se guarda sin perder datos.
- Los adjuntos se vinculan con la visita.
- Las tareas nuevas quedan diferenciadas de las planificadas.

### Etapa 4 — Cierre y resultado de tareas

Alcance:

- Exigir resultado para todas las tareas planificadas.
- Permitir `Cumplida`, `Reprogramada`, `Reemplazada` o `Cerrada incumplida`.
- Exigir justificación para todo resultado distinto de `Cumplida`.
- Permitir cerrar la visita sin revisión posterior del gerente.
- Notificar informativamente al gerente.

Criterio de cierre:

- No se puede cerrar con tareas sin resultado.
- Las tareas pendientes justificadas no impiden el cierre.
- El cierre queda auditado y la visita pasa una sola vez a `Cerrada`.

### Etapa 5 — Creación de oportunidad

Alcance:

- Incorporar `Crear oportunidad` al cierre.
- Permitir varias oportunidades desde una misma visita.
- Heredar cliente, contacto, vendedor, visita y antecedentes relevantes.
- Registrar título, necesidad, descripción, monto estimado opcional, próxima acción y fecha.
- Si no existe oportunidad, exigir un resultado de visita.
- Preparar un contrato interno idempotente que luego pueda adaptarse a otro portal.

Criterio de cierre:

- La oportunidad se crea una sola vez aunque se repita una solicitud.
- La visita conserva vínculos a sus oportunidades.
- El vendedor puede consultar la oportunidad creada desde el cierre o el detalle.

### Etapa 6 — Validación integral del MVP

Alcance:

- Ejecutar el recorrido completo con datos reales de prueba en la VPS.
- Corregir únicamente defectos que impidan el recorrido.
- Documentar comandos de actualización, respaldo y recuperación.
- Congelar el alcance antes de iniciar embudo y cotizaciones.

Criterio de cierre:

- El recorrido completo funciona con roles Vendedor y Gerente comercial.
- Todas las pruebas automatizadas y compilaciones pasan.
- El usuario valida el MVP en la VPS.

## Modelo funcional adicional

Se ampliará el modelo actual con:

- `VisitReport`: informe único de la visita, resultado y marcas de cierre.
- `VisitAttachment`: metadatos y ubicación segura de adjuntos.
- Campos de resolución en `VisitTask`: resultado, justificación, fecha de cumplimiento y tarea relacionada.
- `Opportunity`: oportunidad originada desde una visita.
- Una clave de idempotencia por creación de oportunidad.

Las migraciones serán incrementales y no eliminarán datos existentes.

Los adjuntos del MVP se almacenarán en un volumen Docker persistente, con nombres internos generados y metadatos en PostgreSQL. Se limitarán inicialmente a imágenes JPEG/PNG y PDF, con un máximo de 10 MB por archivo; estos valores quedarán configurables.

## Transiciones automáticas

- La aprobación deja la visita en `Approved`.
- La primera actualización de una tarea de preparación pasa la visita a `InPreparation`.
- Al vencer `EndsAt`, una visita aprobada o en preparación que no esté cerrada pasa a `ReportPending`.
- Un proceso diario registra la notificación y el correo pendiente mientras la visita siga vencida y abierta, evitando duplicados para la misma fecha.

## Permisos principales

| Acción | Vendedor | Gerente comercial | Administrador |
|---|:---:|:---:|:---:|
| Crear y editar borrador propio | Sí | No | Sí |
| Enviar visita | Sí | No | Sí |
| Aprobar, rechazar o solicitar corrección | No | Sí | Sí |
| Consultar visita aprobada | Propia | Equipo | Sí |
| Completar tareas e informe | Propia | Consulta | Sí |
| Cerrar visita | Propia | No, recibe aviso | Sí |
| Crear oportunidad desde visita | Propia | Consulta | Sí |

La API es la autoridad final; ocultar botones en la interfaz no reemplaza la autorización del servidor.

## Manejo de errores y recuperación

- Los formularios extensos conservarán una copia temporal local si falla el guardado.
- La API entregará mensajes funcionales para validaciones y respuestas claras para `401`, `403`, `404` y conflictos de estado.
- Las operaciones de cierre y creación de oportunidad serán idempotentes.
- Los errores inesperados se registrarán en servidor sin exponer trazas técnicas en la interfaz.

## Estrategia de pruebas

- Pruebas de API para cada transición válida e inválida.
- Pruebas de permisos por rol.
- Pruebas de fechas UTC y visualización en horario chileno.
- Pruebas de componentes o funciones para reglas críticas de interfaz.
- Compilación completa de frontend y backend antes de publicar.
- Prueba manual guiada en la VPS al cerrar cada etapa.

## Forma de trabajo

1. Diseñar una etapa y sus criterios concretos.
2. Implementarla con pruebas.
3. Verificar localmente.
4. Publicar en `main` solo con autorización del usuario.
5. Actualizar la VPS y ejecutar una prueba guiada.
6. Registrar la etapa como cerrada antes de continuar.

No se incorporarán mejoras de etapas futuras mientras la etapa actual tenga defectos que impidan sus criterios de cierre.
