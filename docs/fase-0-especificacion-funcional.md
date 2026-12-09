# Fase 0 — Especificación funcional

## 1. Propósito

Centralizar el ciclo comercial que comienza con una visita a un cliente y termina con una oportunidad gestionada y, cuando corresponde, una solicitud enviada al Portal de Gestión de Cotizaciones.

## 2. Objetivos

- Mantener una base común de clientes y contactos.
- Planificar visitas con objetivos, actividades y tareas.
- Someter las visitas a aprobación del gerente comercial.
- Documentar lo ocurrido en terreno y conservar evidencias.
- Exigir seguimiento de tareas cumplidas, pendientes o reemplazadas.
- Crear una o más oportunidades desde una visita.
- Gestionar el embudo y las próximas acciones.
- Crear solicitudes de cotización sin volver a ingresar los datos.
- Mantener trazabilidad y notificaciones durante todo el proceso.

## 3. Alcance funcional

### 3.1 Módulos

1. Inicio e indicadores.
2. Clientes y contactos.
3. Calendario y visitas.
4. Tareas.
5. Informes de visita.
6. Oportunidades.
7. Embudo comercial.
8. Solicitudes de cotización.
9. Notificaciones.
10. Reportes.
11. Administración.

### 3.2 Fuera del MVP inicial

- Integración con Outlook o Google Calendar.
- Geolocalización.
- Aplicación móvil nativa.
- Analítica predictiva.
- Integración con ERP o CRM no definida.
- Automatizaciones basadas en inteligencia artificial.

## 4. Actores

| Rol | Responsabilidad principal |
|---|---|
| Vendedor | Planificar visitas, gestionar sus tareas, informar resultados y crear oportunidades. |
| Gerente comercial | Revisar visitas, agregar tareas, aprobar o rechazar y supervisar el proceso comercial. |
| Directorio | Recibir información y consultar indicadores autorizados. |
| Equipo de cotizaciones | Recibir y procesar solicitudes de cotización en el portal correspondiente. |
| Administrador | Gestionar usuarios, permisos, catálogos, parámetros y auditoría. |

## 5. Flujo funcional aprobado

```mermaid
flowchart TD
    A[Vendedor ingresa al portal] --> B{Punto de entrada}
    B -->|Calendario / Nueva visita| C[Formulario de planificación]
    B -->|Ficha del cliente| C
    B -->|Oportunidad existente| C
    C --> D[Selecciona cliente, contacto, fecha y lugar]
    D --> E[Declara objetivo, actividades y participantes]
    E --> F[Crea y se asigna tareas]
    F --> G[Guarda borrador]
    G --> H[Envía para aprobación]
    H --> I[Gerente revisa]
    I --> J{Decisión}
    J -->|Solicitar corrección| K[Vendedor corrige]
    K --> H
    J -->|Rechazar| L[Visita rechazada con motivo]
    J -->|Continuar revisión| M[Gerente puede agregar tareas]
    M --> N[Gerente aprueba]
    N --> O[Visita calendarizada y tareas activas]
    O --> P[Directorio informado]
    P --> Q[Vendedor realiza la visita]
    Q --> R[Completa informe y adjuntos]
    R --> S[Revisa cada tarea]
    S --> T{¿Tarea cumplida?}
    T -->|Sí| U[Marca cumplimiento]
    T -->|No| V[Justifica y reprograma, reemplaza o cierra incumplida]
    U --> W[Puede crear nuevas tareas]
    V --> W
    W --> X{¿Detectó oportunidades?}
    X -->|Sí| Y[Crear una o más oportunidades]
    X -->|No| Z[Registrar resultado sin oportunidad]
    Y --> AA[Enviar mediante API y guardar vínculo]
    AA --> AB[Cerrar visita]
    Z --> AB
    AB --> AC[Notificar al gerente]
    AA --> AD[Gestionar embudo y seguimiento]
    AD --> AE{¿Lista para cotizar?}
    AE -->|No| AF[Próxima acción y recordatorios]
    AF --> AD
    AE -->|Sí| AG[Solicitar cotización]
    AG --> AH[API al Portal de Cotizaciones]
    AH --> AI[Sincronizar estado y número de cotización]
    AI --> AJ[Ganada, perdida o postergada]
```

## 6. Reglas de negocio aprobadas

### 6.1 Planificación y aprobación

- Una visita puede iniciarse desde el calendario, la ficha del cliente o una oportunidad.
- La visita comienza en estado `Borrador`.
- El vendedor se asigna tareas antes de enviar la solicitud.
- Al enviarla, queda bloqueada para edición normal y pasa a `Pendiente de aprobación`.
- El gerente puede solicitar correcciones, rechazar o agregar tareas antes de aprobar.
- Toda corrección o rechazo debe incluir una observación.
- Al aprobar, la visita se incorpora al calendario y sus tareas se activan.
- El directorio recibe una notificación informativa.
- Las tareas agregadas por el gerente conservan su autor y no pueden ser eliminadas por el vendedor.

### 6.2 Ejecución y cierre

- El vendedor registra actividades, necesidades, acuerdos, próximos pasos y adjuntos.
- Antes de cerrar debe informar el resultado de cada tarea planificada.
- Una tarea no cumplida exige justificación.
- La tarea incumplida puede reprogramarse, reemplazarse o cerrarse como incumplida.
- El vendedor puede crear nuevas tareas durante el cierre.
- Las tareas posteriores pueden continuar abiertas aunque la visita se cierre.
- El cierre de la visita solo notifica al gerente; no requiere nueva aprobación.
- Una visita vencida y no cerrada genera un correo diario al vendedor hasta su cierre o cancelación.

### 6.3 Oportunidades

- El cierre contiene la acción `Crear oportunidad`.
- Una visita puede originar varias oportunidades.
- La oportunidad hereda cliente, contacto, vendedor, visita, descripción, adjuntos y tareas relacionadas.
- Las oportunidades se almacenan y gestionan dentro del Portal de Gestión de Oportunidades; no requieren sincronización con otro sistema.
- Toda oportunidad abierta debe tener una próxima acción y fecha de seguimiento.
- Al indicar que no hubo oportunidad, se registra el resultado de la visita.

### 6.4 Cotizaciones

- Una oportunidad lista para cotizar habilita `Solicitar cotización`.
- La solicitud reutiliza los antecedentes existentes.
- El vendedor puede seleccionar opcionalmente fotos y documentos útiles; si no selecciona archivos, recibe una advertencia que no bloquea el envío.
- Los adjuntos seleccionados se copian al Portal de Cotizaciones y quedan como evidencia estable de la solicitud recibida.
- El Portal de Cotizaciones devuelve un identificador, estado y posteriormente el número de cotización.
- Un error de integración no elimina ni duplica la solicitud; queda pendiente de sincronización.

## 7. Estados

### 7.1 Visita

`Borrador` → `Pendiente de aprobación` → `Corrección solicitada` / `Rechazada` / `Aprobada` → `En preparación` → `Informe pendiente` → `Cerrada`

Estados alternativos: `Cancelada`.

### 7.2 Tarea

`Pendiente` → `En progreso` → `Cumplida`

Resultados alternativos: `Reprogramada`, `Reemplazada`, `Cerrada incumplida`, `Cancelada`.

### 7.3 Oportunidad

`Detectada` → `Levantamiento de necesidad` → `Pendiente de información` → `Evaluación comercial/técnica` → `Lista para cotizar` → `Solicitud de cotización enviada` → `Cotización en preparación` → `Cotización entregada` → `Negociación` → `Ganada` / `Perdida` / `Postergada`

Estado técnico adicional: `Pendiente de sincronización`.

## 8. Mapa inicial de pantallas

| Código | Pantalla | Acciones principales | Roles |
|---|---|---|---|
| INI-01 | Inicio | Ver agenda, pendientes, alertas e indicadores | Todos según permisos |
| CLI-01 | Listado de clientes | Buscar, filtrar y abrir ficha | Vendedor, gerente, administrador |
| CLI-02 | Ficha de cliente | Ver contactos, visitas, tareas y oportunidades; programar visita | Vendedor, gerente |
| VIS-01 | Calendario | Crear y consultar visitas | Vendedor, gerente |
| VIS-02 | Planificar visita | Completar datos, tareas, guardar y enviar | Vendedor |
| VIS-03 | Revisar visita | Corregir, agregar tareas, aprobar o rechazar | Gerente |
| VIS-04 | Detalle de visita | Consultar planificación, tareas, historial y adjuntos | Vendedor, gerente, directorio limitado |
| VIS-05 | Cerrar visita | Completar informe, tareas, oportunidades y cierre | Vendedor |
| TAR-01 | Mis tareas | Consultar, actualizar, justificar y adjuntar evidencia | Responsable de tarea |
| OPO-01 | Embudo | Visualizar y mover oportunidades válidamente | Vendedor, gerente |
| OPO-02 | Ficha de oportunidad | Actualizar necesidad, próxima acción, adjuntos y estado | Vendedor, gerente |
| COT-01 | Solicitud de cotización | Completar, enviar y consultar sincronización | Vendedor, gerente |
| NOT-01 | Notificaciones | Consultar y marcar notificaciones | Todos |
| ADM-01 | Administración | Gestionar usuarios, roles, catálogos y parámetros | Administrador |

## 9. Matriz inicial de permisos

| Acción | Vendedor | Gerente | Directorio | Administrador |
|---|:---:|:---:|:---:|:---:|
| Crear visita | Sí | Opcional | No | Configurable |
| Editar borrador propio | Sí | No | No | Sí |
| Enviar a aprobación | Sí | No | No | Sí |
| Agregar tareas antes de aprobación | Propias | Sí | No | Sí |
| Aprobar o rechazar | No | Sí | No | Configurable |
| Completar informe | Sí, propias | Excepcional | No | Configurable |
| Crear oportunidad | Sí | Sí | No | Configurable |
| Ver embudo del equipo | Solo propias | Sí | Resumen | Sí |
| Solicitar cotización | Sí | Sí | No | Configurable |
| Configurar catálogos y reglas | No | No | No | Sí |

## 10. Datos principales

- **Usuario:** identidad, rol, equipo, estado y preferencias.
- **Cliente:** identificación, razón social, industria, direcciones y vendedor responsable.
- **Contacto:** cliente, nombre, cargo, canales y estado.
- **Visita:** cliente, contacto, solicitante, fecha, lugar, objetivo, actividades, participantes y estado.
- **Tarea:** visita u oportunidad, descripción, responsable, origen, prioridad, plazo, obligatoriedad, estado y evidencia.
- **Informe de visita:** resultado, necesidades, acuerdos, próximos pasos, observaciones y adjuntos.
- **Oportunidad:** visita de origen, cliente, necesidad, monto estimado, responsable, etapa, probabilidad, próxima acción y cierre estimado.
- **Solicitud de cotización:** oportunidad, especificaciones, cantidades, fecha requerida, estado de integración e identificador externo.
- **Notificación:** evento, destinatario, canal, fecha, lectura y vínculo.
- **Auditoría:** entidad, acción, usuario, fecha y cambios.

## 11. Integraciones previstas

### 11.1 Creación de oportunidad interna

Operación lógica interna: `POST /api/oportunidades`

Debe aceptar una clave de idempotencia para evitar duplicados. La oportunidad vive en este portal y devuelve:

- Identificador de oportunidad.
- Estado de recepción.
- Fecha de creación.
- Mensaje de validación, si corresponde.

### 11.2 Creación de solicitud de cotización

Operación lógica: `POST /api/solicitudes-cotizacion`

Debe devolver:

- Identificador de solicitud.
- Número visible.
- Estado.
- Responsable, si está asignado.

El Portal de Cotizaciones es la fuente maestra de clientes, contactos y carteras de vendedores. El Portal de Oportunidades mantiene una copia de lectura sincronizada y limita la planificación de visitas a la cartera del vendedor.

### 11.3 Actualización de estados

La sincronización podrá resolverse mediante webhook o consulta periódica. La decisión técnica se tomará en el diseño de arquitectura.

## 12. Notificaciones mínimas

| Evento | Destinatario | Canal inicial |
|---|---|---|
| Visita enviada | Gerente | Portal y correo |
| Corrección solicitada | Vendedor | Portal y correo |
| Visita aprobada/rechazada | Vendedor | Portal y correo |
| Tarea asignada | Responsable | Portal y correo |
| Visita aprobada | Directorio | Informativo |
| Informe pendiente | Vendedor | Correo diario y portal |
| Visita cerrada | Gerente | Informativo |
| Seguimiento vencido | Vendedor | Portal y correo |
| Cotización requiere información | Vendedor | Portal y correo |
| Cotización emitida | Vendedor y gerente | Portal y correo |

## 13. Criterios de aceptación de la Fase 0

- Flujo funcional validado por los responsables del negocio.
- Módulos y pantallas principales definidos.
- Roles y permisos iniciales acordados.
- Estados y transiciones documentados.
- Entidades y relaciones principales identificadas.
- Contratos iniciales de integración definidos.
- MVP separado de funcionalidades posteriores.
- Prototipos de las pantallas críticas revisados.
- Arquitectura técnica elegida y registrada.
- Backlog inicial preparado para desarrollo.

## 14. Decisiones pendientes

1. Confirmar si oportunidades será un módulo de este portal o un portal separado desde el primer lanzamiento.
2. Definir tecnología, autenticación y ambiente de despliegue.
3. Definir la fuente maestra de clientes y contactos.
4. Precisar quién puede asignar tareas a terceros.
5. Establecer hora de envío y eventual escalamiento de recordatorios diarios.
6. Definir si el directorio recibe todas las visitas aprobadas o solo categorías específicas.
7. Elegir webhook o consulta periódica para sincronizar cotizaciones.
8. Definir límites y tipos permitidos para archivos adjuntos.
9. Acordar políticas de conservación y auditoría de datos.

## 15. Próximos entregables de la Fase 0

1. Wireframes de las cinco pantallas críticas.
2. Modelo relacional de datos.
3. Diagrama de arquitectura.
4. Especificación OpenAPI inicial.
5. Historias de usuario y criterios de aceptación del MVP.
6. Backlog priorizado y estimación por iteraciones.

