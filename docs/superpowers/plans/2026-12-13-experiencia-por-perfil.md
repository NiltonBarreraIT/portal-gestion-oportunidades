# Portal de Gestión de Oportunidades | Plan de simplificación por perfil

Propuesta para seis entregas independientes. La numeración UX convive con las fases funcionales del proyecto. El objetivo es que una persona con poca experiencia digital pueda identificar su pendiente, resolverlo y saber qué ocurre después sin consultar un manual.

## Antes de desarrollar

- [ ] Observar a vendedores y gerentes realizando tres tareas en la versión actual. Encontrar una visita con observaciones, programar una visita y revisar una solicitud. Registrar tiempo, dudas, errores y ayuda necesaria por perfil. Usar los mismos casos para comparar cada entrega.
- [ ] Contrastar los permisos de la API con `src/frontend/src/access.ts`. Hoy los cuatro perfiles pueden iniciar la creación de visitas en la interfaz y todos salvo el vendedor ven Aprobaciones. Confirmar el alcance personal, de equipo y global con el responsable comercial. Conservar las acciones autorizadas aunque cambie su ubicación.
- [ ] Acordar qué significa cada indicador, qué fecha determina el periodo y qué registros puede consultar cada perfil. Usar la hora de Chile continental para la jornada. Identificar qué datos faltan antes de estimar plazos.

## UX1 · Inicio según perfil

**Avance del 13 de diciembre de 2026.** Implementados los cuatro inicios con la consulta autenticada `GET /api/inicio`. La agenda personal incluye visitas asignadas y participaciones confirmadas o en ejecución. Los filtros de gerencia se aplican a las listas del equipo por fecha programada, sin alterar la agenda personal. Directorio compara el mes en curso con el mes anterior completo. Cuenta visitas cerradas o con informe pendiente por fecha programada y oportunidades por fecha de creación. Administración muestra errores de cotización registrados, la actualización más reciente del directorio y la última recepción de estados.

**Pendiente para aceptación.** Validar los criterios de conteo y el recorrido completo con cuatro cuentas en el entorno integrado con PostgreSQL y Entra. La revisión visual en Edge usó respuestas simuladas a 360 y 1280 píxeles. Las acciones de tareas e informes abren la visita correspondiente. El acceso directo a cada paso se abordará en UX4. Quedan pendientes los indicadores de conversión, montos y salud de integraciones.

**Primera entrega prioritaria.** Sustituir los ejemplos fijos de Inicio en `App.tsx`. Empezar con vendedor y gerente para probar el circuito de envío y revisión. Completar Directorio y Administración antes de cerrar la fase.

| Perfil | Primera pregunta | Contenido y acción |
|---|---|---|
| Vendedor | ¿Qué tengo que hacer hoy? | Próxima visita, correcciones, cierres y tareas propias. Abrir el pendiente concreto o programar una visita si la agenda está vacía. |
| Gerente comercial | ¿Qué necesita mi atención? | Solicitudes pendientes con acceso a la revisión, atrasos del equipo y agenda personal separada. Filtrar por vendedor y periodo. |
| Directorio | ¿Cómo evoluciona la actividad comercial? | Visitas realizadas y oportunidades del periodo, comparación con el periodo anterior y acceso al detalle permitido. Incorporar cotizaciones cuando se validen los estados. |
| Administrador | ¿Qué requiere intervención? | Última sincronización verificable, incidencias y accesos administrativos disponibles. Si falta información, indicar qué no se pudo consultar. |

- [ ] Revisar las consultas de visitas y oportunidades en `api.ts`. Implementar en el servidor los resúmenes y consultas de tareas o sincronización que falten, con alcance por usuario. Evitar descargar toda la cartera para calcular un total.
- [ ] Mostrar una acción principal, seguida de pendientes y contexto. Distinguir carga, ausencia de pendientes y error con opción de reintentar. Actualizar al resolver una acción y limpiar datos al cambiar de cuenta o perfil.
- [ ] Validar con cuatro cuentas y registros conocidos. Cada total debe coincidir con su listado filtrado. Comprobar que un vendedor no recibe datos de otro y que ningún perfil ve cifras de ejemplo.

**Dependencias.** La [fase 10](2026-12-13-fase-10-sincronizacion-estados.md) afecta a estados remotos de cotización. Los montos, las tasas de conversión y la supervisión de sincronizaciones requieren fuentes verificadas. Publicar primero las secciones con datos disponibles. Registrar las pendientes por separado, sin mostrar ceros ni estados saludables ficticios.

## UX2 · Navegación según el trabajo de cada persona

**Avance local.** Después de Inicio se priorizan Calendario y Tareas para ventas, Aprobaciones y Tareas para gerencia, Oportunidades y Clientes para Directorio, y Clientes y Aprobaciones para Administración. Este orden es una propuesta para el piloto. Se conservan los permisos y nombres de las secciones.

La nueva consulta autenticada `GET /api/tareas` lista tareas pendientes o en curso de visitas aprobadas, en preparación, en ejecución o con informe pendiente. Ventas ve las tareas asignadas a su usuario en sus propias visitas. Los otros tres perfiles ven las del equipo. La lista permite filtrar las vencidas y las que están en curso. Inicio y Tareas abren la visita con la tarea seleccionada. El calendario y la lista de tareas conservan sus filtros al cerrar el detalle.

**Validación pendiente en el piloto.** Confirmar el orden con usuarios de cada perfil y probar los enlaces con sus cuentas reales. La revisión en Edge usó datos simulados a 320, 360 y 1280 píxeles.

- [ ] Ordenar el menú por frecuencia de uso. Priorizar agenda y visitas para ventas, aprobaciones para gerencia, resultados para Directorio y gestión para Administración. Mantener las acciones secundarias autorizadas al alcance.
- [ ] Corregir el acceso a Tareas. Hoy figura en el menú y en `App.tsx` cae en la vista de Inicio. Darle una lista propia con acceso a la visita correspondiente.
- [ ] Comprobar que cada opción abre la vista prometida, que volver conserva los filtros y que los enlaces desde notificaciones respetan los permisos.

## UX3 · Programar una visita en tres pasos

**Avance local.** El asistente de visitas nuevas permite elegir cliente y contacto, definir fecha y lugar y revisar la visita antes de guardarla o enviarla. Las ediciones abren la revisión con la observación disponible y permiten volver a cualquier paso anterior. Las actividades, asistentes y tareas se agrupan en detalles opcionales.

El avance incompleto se conserva en la pestaña por cuenta, perfil y visita, con un espacio para una visita nueva. Al reabrir la planificación se ofrece retomarlo o descartarlo. Para continuar en otro dispositivo se requiere guardar el borrador en el portal desde el último paso. La API exige los datos obligatorios incluso para borradores. La creación utiliza una clave por planificación para evitar duplicados al repetir una solicitud tras perder la conexión.

**Pendiente para el piloto.** Comprobar la creación delegada, la recepción de observaciones y la recuperación de la pestaña con cuentas reales. Validar en terreno la facilidad de uso y el tiempo hasta enviar la solicitud.

- [ ] Adaptar `VisitModal.tsx` siguiendo el patrón de pasos del cierre existente. Primero cliente y contacto, luego fecha, horario y lugar, por último objetivo y revisión antes del envío.
- [ ] Agrupar actividades, asistentes y tareas opcionales en «Agregar detalles». Mantener visibles las obligaciones reales. Permitir volver sin perder información y corregir errores junto al campo.
- [ ] Comprobar qué datos mínimos admite el servidor para borradores. Incorporar guardado automático cuando sea viable, con indicación de guardado, fallo y reintento. Mantener el envío a aprobación como acción expresa.
- [ ] Probar creación, edición de observaciones, recuperación de borrador, interrupción de conexión y doble clic. Debe quedar una sola solicitud y una confirmación clara.

## UX4 · Siguiente acción y cierre de visita

**Avance local.** Inicio, calendario y detalle comparten los nombres de estado. El detalle muestra una orientación según los permisos de la visita. Desde Inicio el vendedor puede abrir el informe pendiente directamente, siempre que la API autorice el cierre. Las observaciones acompañan la corrección.

El cierre comienza con resultado y actividades. El resto del informe es opcional. Cada tarea pendiente requiere elegir un resultado. Las tareas que ya estaban completas mantienen esa selección. Sin tareas se explica cómo continuar. La pantalla final resume el informe y las resoluciones y exige confirmar de nuevo si se vuelve atrás. Reprogramar usa la hora de Santiago. Si se confirma el cierre y falla la consulta posterior se puede recargar sin repetir el cierre.

**Validación local.** La prueba de integración con vendedor y gerente recorre envío, devolución, corrección, aprobación, inicio, término y cierre, verificando las listas de Inicio. Se revisó el cierre en Edge a 360 y 1280 píxeles con respuestas simuladas. Falta validar con cuentas reales en el piloto. UX6 resuelve la limitación de periodo fijo del calendario.

- [ ] Relacionar cada estado real con una explicación y la acción permitida para cada perfil. Reutilizar la misma regla en Inicio, calendario y detalle.
- [ ] Para una visita observada, mostrar el comentario y «Corregir visita». Para una solicitud en revisión, mostrar «Ver solicitud» al vendedor y «Revisar» al responsable autorizado.
- [ ] Adaptar `VisitClosurePanel.tsx` conservando sus tres pasos y confirmación final. Mostrar los campos obligatorios primero. El paso de tareas debe explicar cómo continuar si no hay tareas.
- [ ] Recorrer envío, devolución, corrección, aprobación y cierre con dos cuentas. Verificar que el pendiente desaparece al resolverse. El fin del horario por sí solo no acredita que la visita se realizó.

## UX5 · Continuidad entre tareas, oportunidades y cotizaciones

**Avance local.** La visita cerrada permite terminar sin registrar una oportunidad. Cuando se detectó una necesidad, el formulario propone título, descripción y próxima acción editables. Se heredan cliente, contacto y vendedor de la visita. Solo se vinculan los documentos seleccionados. Los reintentos del mismo formulario usan la misma clave de creación.

En Tareas, «Después del cierre» muestra los seguimientos registrados al cerrar, con visita de origen, responsable y vencimiento. Esta vista es de consulta para preservar el informe y sus resoluciones.

La ficha permite revisar el paso a «Lista para cotizar» y guardar el seguimiento antes de preparar la solicitud. La fecha de entrega se completa por separado del cierre comercial estimado. Si ya existe una solicitud, se muestra su estado y se puede volver a consultar el último registro local sincronizado. Directorio conserva acceso de consulta.

**Pendiente para el piloto.** Probar con cuentas reales y el portal de Cotizaciones conectado. Confirmar recepción, cambios remotos, tiempos de sincronización y acceso al enlace de la solicitud. La revisión local en Edge usó datos simulados a 360 y 1280 píxeles.

- [ ] Desde la visita cerrada, ofrecer crear una oportunidad cuando haya una necesidad o finalizar sin crearla. Reutilizar cliente, contacto y antecedentes disponibles, con revisión previa.
- [ ] Vincular tareas con su origen, responsable y vencimiento. Desde la oportunidad, mostrar la solicitud de cotización existente antes de ofrecer otra.
- [ ] Probar un cierre sin oportunidad y otro con solicitud. Comprobar que reintentar tras un fallo no duplica registros. Validar los estados remotos con la fase 10 y distinguir una actualización pendiente de un rechazo.

## UX6 · Prueba en terreno y despliegue gradual

**Avance local.** El calendario ahora permite consultar otras semanas y meses, volver a hoy y abrir visitas fuera del horario de oficina. En pantallas pequeñas se presenta como agenda. Se añadieron avisos de conexión, reintentos de consulta y navegación con teclado en ventanas de detalle y edición.

**Verificación.** En Edge con datos simulados se comprobó el retorno del foco al cerrar Nueva visita, la recuperación del calendario tras interrumpir una consulta y el ancho de Calendario, Clientes y Oportunidades a 320, 360, 768 y 1280 píxeles. Se repitieron los recorridos de planificación, cierre, oportunidad y tareas. La [pauta de terreno](2026-12-13-piloto-ux6.md) incluye consignas por perfil y criterios de avance. Aún no hay resultados de usuarios ni comparación con la medición inicial.

- [ ] Desde UX1 probar pantalla pequeña, teclado, foco visible, contraste y controles con texto. En esta fase repetir el recorrido completo en teléfonos reales y con conexión inestable.
- [ ] Observar a personas con poca experiencia digital sin explicarles dónde pulsar. Incluir lectura de resultados por Directorio e identificación de una incidencia por Administración. Añadir ayudas breves solo donde se repitan dudas.
- [ ] Meta propuesta para el piloto comercial de cada recorrido prioritario, con cinco participantes del perfil correspondiente cuando sea posible. Al menos cuatro deben completarlo sin ayuda. Comparar tiempos y errores con la medición inicial. Registrar el resultado real de cada perfil con muestras menores.
- [ ] Corregir bloqueos antes de ampliar el piloto. Detener el despliegue ante pérdida de datos, duplicados o exposición de registros ajenos. Conservar una vía para volver a la versión anterior.

## Seguimiento

Al terminar cada entrega, registrar qué se probó, con qué perfiles, qué quedó pendiente y qué cambió respecto de la medición inicial. Estimar duración después del inventario de datos y permisos. La primera demostración será una visita devuelta por gerencia que el vendedor encuentra en Inicio, corrige y vuelve a enviar.
