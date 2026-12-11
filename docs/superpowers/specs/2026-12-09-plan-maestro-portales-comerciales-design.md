# Diseño maestro por fases — Oportunidades y Cotizaciones

## 1. Propósito

Construir un ciclo comercial trazable que comienza con la planificación de una visita, continúa con su ejecución y la gestión de oportunidades, y termina enviando una solicitud confiable al Portal de Gestión de Cotizaciones.

El Portal de Gestión de Oportunidades será la fuente de visitas, tareas, informes, oportunidades y seguimiento comercial. El Portal de Gestión de Cotizaciones será la fuente de solicitudes recibidas, preparación de cotizaciones y sus estados.

## 2. Decisiones aprobadas

- El desarrollo avanzará verticalmente por fases cerradas.
- Cada fase incluye interfaz, API, datos, permisos, pruebas y validación en VPS.
- Las oportunidades viven dentro del Portal de Gestión de Oportunidades.
- Solo las oportunidades listas para cotizar generan solicitudes hacia el otro portal.
- También se construirá la API receptora del Portal de Gestión de Cotizaciones.
- La integración usará API HTTP, outbox, reintentos automáticos e idempotencia.
- El Portal de Cotizaciones será la fuente maestra de clientes, contactos y asignaciones de cartera.
- El Portal de Oportunidades mantendrá una copia operativa de lectura sincronizada desde Cotizaciones.
- Cada vendedor solo podrá agendar y operar visitas para clientes de su cartera sincronizada.
- Dominio, HTTPS y autenticación productiva se realizarán después de cerrar el flujo funcional principal.

## 3. Enfoques considerados

### Desarrollo general

1. **Vertical por fases — seleccionado:** cada tramo queda utilizable y probado antes de avanzar.
2. Backend completo primero: técnicamente ordenado, pero posterga la validación funcional.
3. Pantallas completas primero: visualmente rápido, pero genera simulaciones y retrabajo.

### Integración entre portales

1. API directa simple: menor esfuerzo inicial, pero falla cuando el receptor no está disponible.
2. **API con outbox e idempotencia — seleccionada:** conserva la solicitud, reintenta y evita duplicados.
3. Cola de mensajes: robusta, pero agrega infraestructura innecesaria para el volumen inicial.

## 4. Principios de ejecución

- No se inicia una fase mientras la anterior tenga criterios de cierre pendientes.
- Los defectos encontrados durante una prueba se registran en la fase correspondiente.
- Una corrección urgente no amplía el alcance funcional de la fase.
- La API aplica permisos y reglas; la interfaz solo guía al usuario.
- Las migraciones son incrementales y conservan los datos existentes.
- Las fechas se almacenan en UTC y se presentan en `America/Santiago`.
- Toda publicación en `main` requiere pruebas completas y autorización del usuario.

## 5. Estado actual

### Construido y validado

- Proyecto base React, ASP.NET Core, PostgreSQL y Docker Compose.
- Despliegue de demostración en VPS.
- Clientes y contactos.
- Creación y envío de visitas.
- Revisión, tareas adicionales y aprobación del gerente.
- Calendario con visitas reales.
- Persistencia UTC y visualización en horario chileno.
- Notificaciones, auditoría y outbox básicos.

### Construido parcialmente

- Roles de demostración y navegación por permisos.
- Detalle de visitas: actualmente reutiliza incorrectamente el formulario de edición.
- Tareas: se crean, pero falta su ciclo de cumplimiento y resolución.
- Oportunidades: existe navegación inicial, pero no el módulo funcional completo.

## 6. Fases maestras

### Fase 0 — Definición funcional y arquitectura

**Estado:** cerrada en lo esencial; este documento consolida decisiones pendientes.

Entregables:

- Flujo comercial, roles, estados y permisos.
- Arquitectura de ambos portales.
- Estrategia de integración confiable.
- Alcance del MVP y funcionalidades posteriores.

Cierre:

- Diseño maestro aprobado.
- Plan técnico ejecutable por fase.

### Fase 1 — Base técnica, clientes y planificación

**Estado:** implementada y desplegada; requiere consolidación final.

Alcance:

- Base de datos, migraciones, contenedores y datos iniciales.
- Clientes y contactos.
- Crear, guardar y enviar visitas.
- Gestionar participantes y cancelación de visitas con motivo y auditoría.
- Fechas UTC y zona horaria chilena.
- Recuperación local de formularios ante fallos.

Cierre:

- Vendedor crea y envía una visita con tareas propias.
- Datos persisten después de reiniciar contenedores.
- Validaciones y pruebas automatizadas pasan.

### Fase 2 — Aprobación, permisos y calendario

**Estado de Fase 2.** La autorización por identidad, rol y propiedad está implementada con pruebas locales. El cierre operativo sigue pendiente de Docker, PostgreSQL, navegador, Entra y aceptación en VPS.

Alcance de implementación local:

- Derivar vendedor y gerente desde la identidad, no desde IDs enviados por el navegador.
- Restringir visitas por propiedad y alcance del rol.
- Redirigir al cambiar a un rol sin permiso para la pantalla actual.
- Mensajes claros para `401`, `403`, `404` y conflictos de estado.
- Bloquear edición y reenvío de visitas aprobadas.
- La autorización por cartera se difiere a la Fase 8. Cotizaciones es la autoridad de clientes y asignaciones. Aún no existe una copia sincronizada confiable. Mientras tanto, el listado compartido de clientes y su selección al planificar son funciones temporales de demostración. Sí se aplica la propiedad de las visitas.
- El calendario usa datos de visitas reales, con el mes fijado en diciembre de 2026. Fase 3 revisará la navegación por fecha y la agrupación y presentación en `America/Santiago`, incluidos los cambios de hora.

Cierre:

- Gerente solicita corrección, rechaza o aprueba.
- Las tareas agregadas por el gerente quedan obligatorias.
- El Directorio recibe la notificación informativa definida para cada visita aprobada.
- Vendedor no aprueba ni altera planificación aprobada.
- Visita aprobada aparece en calendario.

### Fase 3 — Detalle y preparación de visita

Alcance:

- Crear `Detalle de visita` en modo consulta.
- Mostrar planificación, estado, historial, participantes y tareas.
- Separar tareas del vendedor, del gerente y posteriores de terreno.
- Permitir estados `Pendiente`, `En progreso` y `Cumplida`.
- Pasar de `Approved` a `InPreparation` al iniciar preparación.
- Permitir edición solo para `Draft` y `ChangesRequested`.

Cierre:

- Calendario abre detalle o edición según estado.
- Tareas obligatorias no pueden eliminarse.
- Cambios de tareas quedan auditados.

### Fase 4 — Ejecución, informe y adjuntos

Alcance:

- Registrar resumen, actividades realizadas, necesidades, acuerdos y próximos pasos.
- Agregar tareas detectadas en terreno.
- Adjuntar JPEG, PNG y PDF, máximo inicial 10 MB por archivo.
- Guardar archivos en volumen Docker persistente y metadatos en PostgreSQL.
- Pasar automáticamente visitas vencidas a `ReportPending`.
- Crear notificación diaria y registro en `EmailOutbox` hasta el cierre.

Cierre:

- Informe recuperable y persistente.
- Adjuntos sobreviven reinicios y tienen acceso autorizado.
- Recordatorios no se duplican el mismo día.

### Fase 5 — Resolución de tareas y cierre de visita

Alcance:

- Resolver cada tarea como `Cumplida`, `Reprogramada`, `Reemplazada` o `Cerrada incumplida`.
- Exigir justificación para resultados distintos de `Cumplida`.
- Permitir nuevas tareas al cierre.
- Permitir cerrar con pendientes justificadas.
- Notificar al gerente sin requerir aprobación del informe.
- Hacer el cierre idempotente.
- Generar desde la visita cerrada un informe PDF descargable con planificación, informe, tareas, resoluciones y listado de evidencias.

Reglas de resolución:

- `Cumplida` no exige justificación.
- `Reprogramada` exige justificación y nueva fecha, y crea una tarea de seguimiento.
- `Reemplazada` exige justificación y el título de la tarea sustituta, y crea una tarea de seguimiento.
- `Cerrada incumplida` exige justificación.
- Las tareas nuevas registradas durante el cierre se conservan como seguimientos de terreno y no bloquean el cierre de la visita original.

Cierre:

- Ninguna tarea planificada queda sin resolución.
- La visita se cierra una sola vez.
- Informe, justificaciones y auditoría quedan consultables.
- El PDF se descarga con datos de la visita cerrada y conserva una presentación legible en escritorio y móvil.

### Fase 6 — Oportunidades y vínculo con visitas

Alcance:

- Crear una o varias oportunidades desde el cierre.
- Heredar cliente, contacto, vendedor, visita, necesidades y adjuntos seleccionados.
- Registrar título, descripción, monto estimado opcional, prioridad y fecha estimada.
- Si no se crea oportunidad, exigir resultado de visita.
- Consultar oportunidades desde visita y cliente.

Cierre:

- Una visita conserva todos sus vínculos a oportunidades.
- La creación es idempotente.
- Solo usuarios autorizados consultan o modifican cada oportunidad.

### Fase 7 — Embudo y seguimiento comercial

Alcance:

- Implementar etapas: detectada, levantamiento, pendiente de información, evaluación y lista para cotizar.
- Exigir próxima acción y fecha para oportunidades abiertas.
- Registrar motivo para pérdida o postergación.
- Notificar seguimientos vencidos.
- Panel del vendedor y vista de equipo para gerente.

Cierre:

- No existe oportunidad abierta sin próxima acción.
- Transiciones inválidas son rechazadas por API.
- El gerente visualiza el embudo del equipo.

### Fase 8 — APIs maestras y contrato de integración en Cotizaciones

Alcance:

- Definir OpenAPI versionada para recepción y estados.
- Exponer clientes, contactos, vendedores y asignaciones de cartera desde Cotizaciones.
- Aplicar en Oportunidades la autorización de clientes y visitas por cartera una vez sincronizada la asignación confiable. Cubrir con pruebas la consulta y la planificación con clientes propios y ajenos antes del cierre de Fase 8.
- Incorporar RUT como clave comercial obligatoria y conciliar registros existentes que no lo tengan.
- Sincronizar hacia Oportunidades mediante API, eventos confiables y reconciliación periódica.
- Definir el mapa entre estados de oportunidad, solicitud y cotización.
- Implementar una API receptora mínima para pruebas de contrato.
- Validar payload y clave de idempotencia.
- Crear la solicitud en la base del Portal de Cotizaciones.
- Devolver identificador interno, número visible, estado y fecha de recepción.
- Autenticar al portal emisor con credenciales de servicio, secretos protegidos y HTTPS en el canal de integración.
- Incorporar `correlationId` y versión del contrato para diagnóstico.

Cierre:

- Pruebas de contrato básicas pasan desde un cliente controlado.
- Reintentos con la misma clave devuelven la misma solicitud.
- La API no queda accesible sin autenticación de servicio.

### Fase 9 — Solicitud y transmisión desde Portal de Oportunidades

Alcance:

- Habilitar `Solicitar cotización` solo en oportunidades listas.
- Capturar alcance, productos/servicios, cantidades, especificaciones, fecha requerida y adjuntos.
- Permitir al vendedor seleccionar opcionalmente fotos y documentos provenientes de la visita u oportunidad.
- Recomendar antecedentes útiles y advertir, sin bloquear, cuando se envíe una solicitud sin documentación.
- Guardar solicitud y outbox de integración en una misma transacción local.
- Procesar el outbox con reintentos, clave de idempotencia y `correlationId`.
- Mostrar estados `Borrador`, `Pendiente de envío`, `Enviada`, `Error temporal` y `Recibida`.
- Mantener separado el outbox de integración del outbox destinado a correos.

Cierre:

- Una caída del portal receptor no pierde la solicitud.
- Reintentos no crean duplicados.
- Errores de validación no se reintentan indefinidamente.
- El vendedor ve estado y último error funcional.

### Fase 10 — Sincronización de estados de cotización

Alcance:

- Sincronizar `Recibida`, `En preparación`, `Requiere información`, `Emitida`, `Rechazada` y `Cancelada`.
- Usar webhook firmado como vía principal y consulta periódica como recuperación.
- Registrar historial de sincronización.
- Notificar al vendedor y gerente ante cambios relevantes.

Cierre:

- Ambos portales convergen al mismo estado.
- Eventos repetidos o fuera de orden no corrompen datos.
- La cotización emitida queda vinculada a la oportunidad.

### Fase 11 — Reportes, administración y operación

Alcance:

- Indicadores de visitas, cumplimiento, oportunidades, conversión y cotizaciones.
- Administración de usuarios, roles y parámetros.
- Retención, eliminación autorizada y análisis seguro de adjuntos.
- Panel de integraciones fallidas y reintentos autorizados.
- Respaldos automáticos de PostgreSQL y archivos.
- Procedimientos de restauración y monitoreo.

Cierre:

- Reportes reconciliados con datos transaccionales.
- Restauración probada.
- Operador puede diagnosticar integraciones sin acceder a la base.

### Fase 12 — Seguridad y salida a producción

Alcance:

- Microsoft Entra ID y permisos reales.
- Dominio, proxy inverso y HTTPS.
- Secretos fuera del repositorio y rotación inicial.
- Firewall y exposición exclusiva de puertos necesarios.
- Límites de carga, protección contra abuso y registros seguros.
- Pruebas integrales, capacitación y plan de reversión.

Cierre:

- Modo demostración deshabilitado públicamente.
- Lista de seguridad aprobada.
- Flujo completo validado con usuarios piloto.
- Producción cuenta con respaldo y reversión documentados.

## 7. Contrato lógico de integración

La solicitud enviada contendrá, como mínimo:

- `idempotencyKey` global y estable.
- Identificador de oportunidad y solicitud de origen.
- Cliente y contacto.
- Vendedor responsable.
- Resumen de necesidad y alcance.
- Ítems, cantidades, especificaciones y fecha requerida.
- Referencias seguras a adjuntos o transferencia acordada.
- Copia de los adjuntos seleccionados, conservando nombre visible, tipo, tamaño, hash e identificador de origen.
- Fecha de creación y versión del contrato.

La sincronización maestra de clientes contendrá:

- Identificador estable del cliente en Cotizaciones.
- RUT normalizado, razón social, nombre visible y estado.
- Contactos activos autorizados para uso comercial.
- Identificadores de vendedores asignados a la cartera.
- Versión y fecha de la última modificación.

Oportunidades conservará esos identificadores externos y no permitirá editar los campos maestros. Los cambios se realizan en Cotizaciones y se propagan hacia la copia local. Si la sincronización está temporalmente caída, Oportunidades seguirá operando con la última copia válida y mostrará su fecha de actualización.

La respuesta receptora contendrá:

- Identificador interno del Portal de Cotizaciones.
- Número visible de solicitud.
- Estado inicial.
- Fecha de recepción.
- Errores de validación estructurados cuando corresponda.

## 8. Confiabilidad de integración

- La transacción local guarda solicitud y outbox conjuntamente.
- Un trabajador procesa pendientes con reintento exponencial y límite configurable.
- Errores de validación son permanentes y requieren corrección humana.
- Errores de red y servidor son temporales y se reintentan.
- La API receptora aplica una restricción única sobre `idempotencyKey` y emisor.
- El outbox de integración y el outbox de correo tienen ciclos de vida y trabajadores independientes.
- La transferencia de adjuntos forma parte de la operación idempotente: Cotizaciones guarda una copia propia y estable, y valida tamaño, tipo y hash antes de confirmar la recepción.
- El historial registra intento, respuesta, duración y próximo reintento sin exponer secretos.

## 9. Pruebas y validación por fase

Cada fase exige:

1. Pruebas unitarias de reglas nuevas.
2. Pruebas de API para estados, permisos y errores.
3. Pruebas de contrato cuando intervengan ambos portales.
4. Compilación y lint del frontend.
5. Suite completa del backend.
6. Construcción Docker.
7. Prueba manual guiada en VPS.
8. Aprobación explícita de cierre antes de la fase siguiente.

Antes de implementar cada fase se creará un plan técnico propio con archivos afectados, migraciones, endpoints, pruebas y comandos de despliegue.

## 10. Hitos del proyecto

- **Hito A — Visitas operativas:** fases 1–5.
- **Hito B — Gestión comercial:** fases 6–7.
- **Hito C — Cotización integrada:** fases 8–10.
- **Hito D — Producción controlada:** fases 11–12.

## 11. Antialcance

El proyecto se considerará desordenado o fallido si:

- Se comienzan varias fases sin cerrar criterios de la actual.
- Las pantallas usan datos simulados cuando ya existe una fuente real.
- Los permisos dependen únicamente de ocultar botones.
- Una falla de integración pierde o duplica solicitudes.
- Se publica en producción con modo demostración o sin respaldo verificable.
