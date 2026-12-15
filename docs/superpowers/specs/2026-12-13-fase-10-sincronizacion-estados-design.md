# Fase 10: sincronización del ciclo de cotización

## Objetivo

Mantener alineados el Portal de Cotizaciones y el Portal de Oportunidades desde que una solicitud es recibida hasta su emisión, rechazo o cancelación. Cotizaciones será la fuente de verdad del proceso de cotización; Oportunidades mostrará el avance, notificará a los responsables y conservará la trazabilidad comercial.

## Responsabilidades

### Portal de Oportunidades

- Entregar el contexto comercial, cliente, contacto, requerimiento, informe de visita y evidencias.
- Mostrar el estado actualizado de la solicitud transferida.
- Notificar al vendedor y al gerente cuando falte información o exista un resultado final.
- Conservar un historial de sincronización visible y auditable.
- No permitir nuevas próximas acciones comerciales después de transferir la gestión.

### Portal de Cotizaciones

- Ser la fuente de verdad de la solicitud después de recibirla.
- Asignar al cotizador y gestionar productos, cantidades, precios y condiciones.
- Solicitar aclaraciones cuando la información comercial sea insuficiente.
- Publicar cada cambio relevante mediante eventos firmados.
- Exponer el estado actual para recuperación y conciliación.

## Estados normalizados

| Estado en Cotizaciones | Estado en Oportunidades | Significado |
|---|---|---|
| `pendiente_asignacion` o `registrada` | `received` | Solicitud recibida |
| `en_cotizacion` o `en_correccion` | `in_preparation` | Cotizador trabajando |
| `requiere_informacion` | `requires_information` | Falta una aclaración del vendedor |
| `entregada` o flujo `enviada` | `issued` | Cotización emitida o entregada |
| flujo `rechazada` | `rejected` | Cotización rechazada |
| `cancelada` | `cancelled` | Solicitud cancelada |

Los estados técnicos previos al ingreso exitoso (`pending`, `temporary_error`, `validation_error`) se mantienen como estados de integración y no forman parte del flujo comercial normalizado.

## Flujo principal

1. Oportunidades transfiere la solicitud y recibe su número e identificador interno.
2. Cotizaciones registra el estado inicial y emite un evento `quote.status.changed`.
3. Oportunidades valida la firma, identifica la oportunidad y aplica el evento solamente si es nuevo y más reciente.
4. El detalle de la oportunidad muestra el estado, fecha de actualización y número de solicitud.
5. Si Cotizaciones solicita información, Oportunidades notifica al vendedor y al gerente. La notificación contiene el motivo y un enlace para abrir la solicitud en Cotizaciones.
6. Las respuestas y aclaraciones se gestionan en Cotizaciones, evitando conversaciones duplicadas.
7. Al emitirse, rechazarse o cancelarse, Oportunidades presenta el resultado final y conserva el vínculo a Cotizaciones.

## Webhook firmado

Cotizaciones enviará `POST /api/integration/v1/quote-status-events` al Portal de Oportunidades con:

- identificador único del evento;
- identificador y número de solicitud;
- identificador de correlación original;
- estado normalizado y estado de origen;
- motivo o comentario cuando corresponda;
- fecha efectiva del cambio;
- enlace a la solicitud;
- versión monotónica del evento.

La petición incluirá marca de tiempo y firma HMAC-SHA256 calculada sobre el cuerpo exacto. Oportunidades rechazará firmas inválidas, mensajes fuera de la ventana temporal y eventos sin correlación conocida.

## Idempotencia y orden

- Cada evento tendrá un identificador único con restricción de unicidad.
- Oportunidades almacenará la última versión aplicada por solicitud.
- Un evento duplicado responderá exitosamente sin volver a notificar.
- Un evento anterior a la versión aplicada quedará registrado como ignorado.
- Los estados terminales no podrán retroceder por un evento atrasado.

## Recuperación mediante consulta

Cotizaciones expondrá un endpoint autenticado para consultar el estado actual por identificador interno o correlación. Un proceso periódico en Oportunidades revisará solicitudes no terminales y aquellas cuyo webhook haya fallado.

La conciliación utilizará la misma rutina idempotente que el webhook. De este modo, webhook y consulta no generan comportamientos distintos ni notificaciones duplicadas.

## Persistencia y auditoría

Oportunidades incorporará un historial de sincronización con:

- evento externo;
- estado anterior y nuevo;
- versión y fecha efectiva;
- fecha de recepción;
- origen (`webhook` o `reconciliation`);
- resultado (`applied`, `duplicate`, `ignored`, `failed`);
- detalle o motivo.

La oportunidad conservará además el estado normalizado vigente, la versión remota, la fecha de actualización remota y el enlace a Cotizaciones.

Cotizaciones registrará los intentos de entrega del webhook, código de respuesta, cantidad de reintentos y último error.

## Reintentos

Cotizaciones guardará los eventos en una bandeja de salida transaccional y los entregará en segundo plano. Los fallos temporales usarán espera incremental. Los errores de validación quedarán visibles para operación y no se reintentarán indefinidamente.

La creación o actualización de una cotización no dependerá de que Oportunidades esté disponible en ese instante.

## Notificaciones

Se notificará al vendedor responsable y a usuarios con alcance gerencial cuando el estado cambie a:

- `requires_information`, incluyendo motivo y acceso a Cotizaciones;
- `issued`, incluyendo número y acceso a la solicitud;
- `rejected`, incluyendo motivo;
- `cancelled`, incluyendo motivo.

Las notificaciones serán internas y por correo mediante las capacidades existentes. Un evento duplicado no producirá una segunda notificación.

## Interfaz en Oportunidades

La oportunidad cerrada mostrará:

- estado actual con etiqueta legible;
- última actualización;
- número de solicitud;
- motivo cuando requiera información, haya sido rechazada o cancelada;
- botón `Abrir en Cotizaciones`;
- historial desplegable de cambios.

Cuando el estado sea `requires_information`, se mostrará una llamada destacada para que el vendedor atienda la solicitud en Cotizaciones. Oportunidades no incorporará un formulario paralelo de respuesta.

## Seguridad

- Secretos distintos de los tokens de usuario y almacenados solo en variables de entorno.
- Firma HMAC y comparación en tiempo constante.
- Ventana temporal contra reproducción de mensajes.
- Lista permitida de estados y límites de longitud para motivos y enlaces.
- El enlace recibido debe pertenecer al dominio configurado de Cotizaciones.
- Los endpoints de consulta mantienen autenticación servicio a servicio.

## Compatibilidad y despliegue

1. Desplegar primero Cotizaciones con el endpoint de consulta y la bandeja de eventos desactivada.
2. Desplegar Oportunidades con recepción, persistencia, conciliación e interfaz.
3. Configurar secretos y URLs en ambos servicios.
4. Activar la entrega de webhooks en Cotizaciones.
5. Conciliar las solicitudes existentes no terminales.

Los campos actuales `QuoteStatus`, número, correlación y errores se migrarán sin perder las solicitudes ya transferidas.

## Pruebas de aceptación

- Una solicitud nueva aparece como `Recibida` en ambos portales.
- La asignación de cotizador cambia Oportunidades a `En preparación`.
- `Requiere información` muestra el motivo y notifica una sola vez.
- La emisión, rechazo y cancelación convergen en ambos portales.
- Un webhook duplicado no duplica historial ni notificaciones.
- Un evento atrasado no revierte un estado más reciente.
- Si Oportunidades está caído, Cotizaciones continúa operando y reintenta.
- Si se agotan los reintentos, la conciliación recupera el estado.
- La cotización emitida permanece vinculada a su oportunidad y número de solicitud.

## Criterio de cierre de la Fase 10

La fase queda cerrada cuando los estados relevantes convergen en ambos portales, los eventos duplicados o fuera de orden son seguros, las interrupciones se recuperan automáticamente y vendedor/gerencia reciben las notificaciones correspondientes.
