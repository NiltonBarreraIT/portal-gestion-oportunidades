# Plan de mejora visual y de experiencia

## Propósito

Mejorar la claridad, coherencia visual y facilidad de uso del portal a partir de las pantallas que ya existen. Este plan describe trabajo de interfaz y validación. No reabre funcionalidades comerciales que ya están implementadas ni cambia permisos o reglas de negocio.

## Comparación con el estado actual

| Área | Estado observado en el código | Trabajo que queda |
| --- | --- | --- |
| Inicio por perfil | `Home.tsx` consulta `GET /api/inicio`, presenta grupos distintos por perfil, filtros para gerencia, estados de carga/error/vacío y acceso a registros. | Revisar jerarquía visual, lectura de filas y acción principal. Aceptar conteos y recorridos con datos conocidos y las cuatro cuentas reales. No inventar indicadores de conversión, montos o salud de integración. |
| Navegación | `access.ts` configura menús distintos por perfil. `App.tsx` renderiza Inicio, Calendario, Clientes, Tareas, Aprobaciones, Oportunidades y Planes de acción. | Validar orden con usuarios. Revisar consistencia de nombres, selección activa, navegación móvil y regreso desde detalles. El pendiente antiguo que indicaba que Tareas abría Inicio ya está resuelto. |
| Planificación de visitas | `VisitModal.tsx` tiene tres pasos, revisión, detalles opcionales, recuperación local por cuenta y perfil, guardado de borrador y clave para evitar duplicados. | Pulir presentación y comprensión de cada paso. Validar recuperación, edición por observaciones, interrupción de red y creación delegada con cuentas reales. |
| Tareas y cierre | `TasksPage.tsx` muestra lista propia, filtros, vencimientos, seguimientos y acceso al detalle. `VisitClosurePanel.tsx` implementa informe, resolución de tareas y confirmación final. | Revisar densidad, prioridad visual y consistencia de estados/acciones entre Inicio, tareas, calendario y detalle. Validar el recorrido con vendedor y gerente. |
| Calendario | `CalendarPage.tsx` ofrece mes y semana, navegación temporal, filtro por estado, vuelta a hoy y carga con reintento. | Afinar legibilidad de eventos y uso en móvil. Confirmar horarios de Santiago y navegación en dispositivos reales. |
| Oportunidades y cotizaciones | `OpportunitiesPage.tsx` presenta el embudo y estados de carga/error/vacío. `OpportunityDetail.tsx` integra seguimiento, solicitud, historial y evidencia. | Mejorar escaneo del embudo y lectura del estado de cotización. Validar con el portal conectado y datos reales de prueba, sin duplicar solicitudes. |
| Planes de acción | `ActionPlansPage.tsx` reúne planes, estrategias y métricas, seguimiento, edición, publicación, importación Excel y objetivos personales. `ActionPlanDashboard.tsx` ofrece filtros y métricas. El módulo tiene planes funcionales propios y una especificación para Zona Sur. | Incluir la experiencia de gerente/directorio/administración y la vista personal del vendedor. Revisar densidad y jerarquía entre pestañas, ficha/edición, métricas y tablas de seguimiento. Evaluar lectura móvil de la importación y del seguimiento. Coordinar cambios con los planes funcionales de Planes de acción y Zona Sur. |
| Sistema visual | La paleta verde ya es consistente en intención, pero los estilos están repartidos entre hojas por pantalla y reglas globales. Hay variación de radios, bordes, espaciado y estilos de controles. | Definir tokens pequeños y reutilizables, aplicar por prioridad y retirar duplicaciones al tocar cada pantalla. Evitar una reescritura total de CSS como primera tarea. |
| Accesibilidad y adaptación | Hay foco visible global, componentes con estados accesibles, reglas responsive y soporte de movimiento reducido en algunas interacciones. La documentación registra comprobaciones simuladas en varios anchos. | Volver a comprobar contraste, zoom, teclado, lector de pantalla, tamaños táctiles y pantallas reales. La revisión previa con respuestas simuladas no sustituye el piloto. |

## Dirección visual

- Mantener una identidad sobria y reconocible para gestión comercial, usando el verde actual como color de acción y una escala neutral clara para superficies y texto.
- Reservar los colores de estado para estados reales del proceso. No comunicar estados solo mediante color.
- Usar tipografía, tamaño y espacio para mostrar qué requiere acción y qué aporta contexto.
- Priorizar listas legibles y datos concretos. Usar paneles solo cuando agrupen información relacionada.
- Aplicar el mismo lenguaje a botones, filtros, campos, etiquetas de estado, avisos y ventanas.
- Mantener foco de teclado visible, contraste suficiente, movimiento reducido y operación en móvil.

## Fases de ejecución

### Fase 0: inventario confirmado y línea base

**Alcance**

- Reconciliar este plan con `2026-12-13-experiencia-por-perfil.md`, actualizando allí los pendientes que el código ya resolvió o enlazando este plan como continuación visual.
- Revisar cada pantalla con una cuenta y datos de prueba disponibles. Registrar ancho de pantalla, perfil, acción principal, problemas de lectura y defectos funcionales observados.
- Tomar como recorridos de referencia corregir visita observada, programar visita y revisar una solicitud.
- Confirmar con los responsables el significado de los indicadores y los permisos visibles por perfil antes de cambiar contenido.

**Entregable**

- Inventario con hallazgos priorizados y línea base de tiempo, dudas y errores, reutilizando la pauta UX6 existente.

**Cierre**

- Cada hallazgo apunta a una pantalla y a una evidencia reproducible.
- Las dudas de negocio y permisos quedan registradas, sin bloquear los ajustes puramente visuales.

### Fase 1: fundamentos visuales compartidos

**Alcance**

- Definir tokens para color, texto, espacio, bordes, radios, foco y estados.
- Unificar botones, campos, filtros, etiquetas de estado, avisos de carga/error/vacío y contenedores de contenido.
- Revisar contraste y foco visible en los componentes compartidos.
- Aplicar primero en el marco de la aplicación y en una pantalla representativa, comprobando que la jerarquía existente se conserva.

**Entregable**

- Guía breve de tokens y componentes en CSS reutilizable, más el marco principal actualizado.

**Cierre**

- La navegación, el encabezado y la pantalla elegida usan los mismos controles y escalas.
- No hay cambios de permisos ni de contratos de API.

### Fase 2: Inicio y navegación por perfil

**Alcance**

- Mejorar el orden visual de pendientes, agenda, contexto y filtros en Inicio.
- Hacer más escaneables las filas con cliente, fecha, responsable, estado y acción.
- Revisar orden, selección y presentación móvil del menú con cada perfil.
- Mantener los datos reales y distinguir correctamente carga, ausencia de resultados y error.

**Entregable**

- Inicio y navegación con jerarquía visual validada por rol.

**Cierre**

- Cada acceso abre la sección anunciada y conserva el contexto al volver de un detalle.
- Los conteos coinciden con los listados para datos de prueba conocidos.
- No aparecen cifras de ejemplo ni datos fuera del alcance del perfil.

### Fase 3: Planes de acción

**Alcance**

- Revisar los recorridos del vendedor y del gerente/directorio/administrador, considerando que las capacidades visibles cambian por perfil.
- Definir una jerarquía fácil de recorrer entre Planes, Estrategias y métricas, Seguimiento, Importar Excel y Nuevo plan.
- Mejorar la lectura de la ficha, iniciativas, acciones, entregables, asignaciones, avance, atrasos y pendientes de revisión.
- Afinar filtros y métricas del seguimiento, con cifras alineadas a los resultados filtrados.
- Hacer operable la vista previa de Excel en pantallas pequeñas, conservando encabezados y acceso a errores por fila.
- Coordinar cambios de interfaz con `2026-12-15-planes-accion.md` y `2026-12-15-ampliacion-plan-zona-sur.md`. Esta fase no modifica reglas de asignación, publicación o conteo.

**Entregable**

- Vistas de planes, objetivos, seguimiento, edición e importación con jerarquía coherente para cada perfil.

**Cierre**

- Gerencia puede ubicar una acción vencida o en revisión, entender su responsable y abrir su historial.
- Vendedor identifica sus asignaciones publicadas, su estado y la acción siguiente.
- Los totales coinciden con los filtros aplicados y el módulo se puede operar con teclado y móvil.
- Importar, revisar y publicar se entienden como pasos separados.

### Fase 4: calendario, tareas y recorridos de visita

**Alcance**

- Pulir la lectura del calendario mensual/semanal y sus eventos.
- Reducir ruido en filtros y filas de Tareas, destacando vencimiento, responsable y siguiente acción.
- Revisar visualmente los pasos de planificación y cierre, incluyendo errores junto al campo, progreso y confirmación.
- Alinear nombres de estados y acciones entre Inicio, calendario, tareas, aprobación y detalle.

**Entregable**

- Recorridos de programación, corrección, aprobación, ejecución y cierre con presentación coherente.

**Cierre**

- Vendedor y gerente completan el recorrido con cuentas de prueba.
- Se mantiene la información al avanzar y retroceder, y los reintentos no producen duplicados.
- Fechas y horarios se entienden como hora de Santiago.

### Fase 5: oportunidades y cotizaciones

**Alcance**

- Mejorar el escaneo de etapas, próximas acciones y atrasos del embudo.
- Dar jerarquía clara al estado actual de cotización, sus incidencias, historial y acciones permitidas.
- Mantener el acceso a visita, cliente, tareas y documentos de origen.
- Validar estados y reintentos con el Portal de Cotizaciones conectado.

**Entregable**

- Embudo y detalle de oportunidad consistentes con el resto del sistema visual.

**Cierre**

- El usuario distingue estado comercial, estado de solicitud y error de integración.
- Reintentar o volver a consultar no crea solicitudes duplicadas.
- Directorio conserva la vista de consulta que corresponde a sus permisos.

### Fase 6: piloto, accesibilidad y correcciones finales

**Alcance**

- Ejecutar la pauta UX6 con los cuatro perfiles y los recorridos de referencia.
- Probar teléfonos reales, escritorio, zoom al 200 %, teclado, lector de pantalla y conexión interrumpida.
- Comparar resultados con la línea base y registrar tamaño real de cada muestra.
- Corregir bloqueos antes de ampliar el piloto y documentar los pendientes conocidos.

**Entregable**

- Registro de resultados y decisión de avance del piloto por perfil.

**Cierre**

- Hay evidencia por dispositivo, perfil y recorrido.
- No quedan bloqueos de lectura, pérdida de datos, duplicados ni exposición de datos entre perfiles.
- La meta orientativa existente es que cuatro de cinco participantes completen cada recorrido sin ayuda, cuando se consiga esa muestra. Con una muestra menor se informa el resultado observado sin extrapolarlo.

## Orden de prioridad

1. Fase 0 para separar defectos comprobados de preferencias visuales.
2. Fase 1 para evitar que cada pantalla acumule estilos distintos.
3. Fase 2 por su impacto en el uso diario y el acceso a las funciones.
4. Fase 3 por el alcance transversal y la densidad de información del módulo Planes de acción.
5. Fase 4 por la frecuencia y relevancia operativa de los recorridos de visita.
6. Fase 5 para cerrar la continuidad con Cotizaciones.
7. Fase 6 para comprobar el resultado con personas y dispositivos reales.

## Relación con planes existentes

- `2026-12-13-experiencia-por-perfil.md` conserva el historial de las entregas UX y sus reglas funcionales. Este plan toma sus pendientes de aceptación y los reorganiza según el estado actual del código.
- `2026-12-13-piloto-ux6.md` sigue siendo la pauta de observación en terreno. Se reutiliza en Fase 0 y Fase 5.
- El plan maestro funcional continúa siendo la fuente para alcance de negocio, seguridad, integración y publicación. Este documento no cambia su orden ni declara cerradas fases funcionales.

## Estado inicial de este plan

Plan creado tras revisar el código actual. Las funciones descritas como existentes están identificadas por inspección de componentes. No se volvió a ejecutar el frontend, las pruebas ni el piloto durante esta revisión. La validación visual previa documentada usa datos simulados y sigue pendiente su aceptación con usuarios reales.

## Revisión del borrador Zona Sur y la PPT

El 16 de diciembre de 2026 se inspeccionó en Edge, sin editar ni guardar, el borrador local **Plan de Negocios Zona Sur** (16-12-2026 a 16-03-2027) y la presentación abierta Plan_de_Accion_SMART_Zona_Sur.pptx:

- La lámina general consolida entregables con responsable/líder, tiempo, estado y comentarios; las láminas siguientes detallan actividades por iniciativa en los periodos 30, 60 y 90 días.
- El borrador está creando ocho acciones en la iniciativa 1. Sus fechas límite visibles coinciden con el término del plan; varios resultados esperados usan el texto genérico «Registrar hallazgos y próximos pasos». Se ve una acción con «Requiere visita» marcada, mientras el formulario avisa que no hay vendedores activos disponibles.
- En el editor actual, «Entregables e hitos» está antes de las iniciativas. Cada entregable puede tener plazo, fecha objetivo, comentario y asociaciones a acciones existentes, pero la asociación requiere ID de acción; las acciones nuevas del borrador aún no tienen ID. Esto dificulta armar la relación acción–entregable al mismo tiempo que se redacta el plan.
- La propuesta de experiencia debe mantener dos niveles con objetivos distintos: (1) entregables o resultados de cada horizonte 30/60/90, responsables y comentarios; (2) acciones concretas bajo cada iniciativa, con responsable operativo, vencimiento propio y estado/avance. Un entregable puede agrupar varias acciones y una acción no debe asumir automáticamente que su fecha límite equivale al horizonte del entregable.
- La UI puede hacer esta relación directa al crear/editar borrador, agrupar la definición por horizonte y por iniciativa y resumir luego el estado en una vista ejecutiva. La PPT no define si cada acción pertenece a un solo entregable, puede apoyar varios, o si los periodos son acumulativos; validar esa regla antes de cambiar modelo/contratos.

## Fase 0 en curso: inventario y línea base

### Inventario por pantalla y perfil

| Pantalla | Perfiles | Estado funcional observado | Revisión visual pendiente |
| --- | --- | --- | --- |
| Inicio | Vendedor, gerente comercial, Directorio y administrador | Resumen por perfil, filtros de gerencia, agenda, pendientes y estados de carga/error/vacío. | Confirmar qué destaca primero, la lectura de cada fila y los conteos frente a registros conocidos. |
| Navegación y encabezado | Cuatro perfiles | Menú definido por rol, página activa, notificaciones y acceso a nueva visita. | Confirmar orden y nombres con usuarios, y comprobar menú móvil y retorno de foco. |
| Calendario | Cuatro perfiles con acciones según permiso | Vistas de mes y semana, filtros por estado, navegación temporal y retorno a hoy. | Revisar densidad de eventos, operación en móvil y lectura de horario chileno. |
| Tareas | Vendedor y equipo según rol | Filtros de tareas, vencimientos, seguimiento y entrada al detalle correspondiente. | Revisar prioridad visual y claridad de responsable, origen y próxima acción. |
| Aprobaciones | Gerente, Directorio y administrador según acceso actual | Bandeja de solicitudes, detalle y decisiones del gerente con estados de carga/error/vacío. | Observar si la comparación de solicitud y decisión es fácil de entender y operar. |
| Visita y planificación | Vendedor y otros perfiles autorizados | Asistente de tres pasos, recuperación local, guardado de borrador y revisión antes de enviar. | Revisar comprensión de pasos, errores, detalles opcionales y accesibilidad del diálogo. |
| Cierre de visita | Vendedor asignado según capacidades | Informe, resultado de tareas, revisión y confirmación final. | Revisar orden de campos obligatorios, progreso, resumen y mensajes de validación. |
| Oportunidades | Vendedor, gerente, Directorio y administrador conforme a permisos | Embudo, próximas acciones, ficha, vínculos de origen, solicitud de cotización e historial. | Revisar escaneo de columnas, lectura de estado y adaptación de tablas/formularios. |
| Planes de acción | Vendedor, gerente, Directorio y administrador con capacidades distintas | Planes, estrategias y métricas, seguimiento, ficha/edición, asignaciones, importación Excel y objetivos personales. | Revisar jerarquía entre vistas, lectura de avance y estados, filtros, tabla de seguimiento y vista previa en móvil. |
| Clientes | Cuatro perfiles con capacidades distintas | Listado de clientes y acceso relacionado a visitas u oportunidades. | Comprobar búsqueda, densidad de filas, restricciones de consulta y adaptación móvil. |

### Hallazgos iniciales del código

- Los estilos de Planes de acción usan controles azulados (`#174970`, `#155785`, `#b7c7d8`) junto con variables verdes del portal. Esto crea una diferencia visible de lenguaje que conviene confirmar en ejecución.
- La previsualización de Excel tiene un ancho mínimo de 900 px. En móvil requiere desplazamiento horizontal. En la inspección visual se debe comprobar si esto permite completar la revisión de forma práctica.
- Seguimiento de planes tiene filtros por zona, plan, iniciativa, vendedor, cliente, estado y vencimiento, más métricas y resultados. La carga de la respuesta completa en el navegador hace importante comprobar que los totales y la explicación de filtros sean claros, sin cambiar el cálculo funcional en esta fase.
- El menú ya incluye Planes de acción para los cuatro perfiles. La propuesta de orden difiere por rol, pero todavía requiere validación con usuarios.
- `ActionPlansPage.tsx` ofrece accesos distintos para vendedor y roles de gestión. La línea base debe recorrer ambos modos, sin asumir que el vendedor tiene herramientas de publicación o importación.
- La pauta anterior registra anchos probados y respuestas simuladas. No hay resultados de observación con participantes reales en los documentos revisados.

### Línea base propuesta para registrar

Para cada intento se anotará versión/commit, perfil, pantalla, recorrido, ancho y dispositivo, tiempo, si terminó sin ayuda, dudas, errores, pasos repetidos y resultado persistido. Si el recorrido no se pudo ejecutar por falta de una cuenta o datos de prueba, quedará como pendiente y no se registrará como validado.

| Código | Perfil | Recorrido de referencia | Resultado que debe quedar comprobado |
| --- | --- | --- | --- |
| B1 | Vendedor | Encontrar una visita devuelta, corregirla y reenviarla. | La misma visita queda pendiente de revisión una sola vez y conserva la observación. |
| B2 | Gerente comercial | Revisar una solicitud y devolverla o aprobarla. | La decisión y su efecto aparecen con claridad para ambos perfiles. |
| B3 | Vendedor | Encontrar una asignación publicada de Planes de acción y registrar su avance permitido. | La asignación, estado, responsable y siguiente paso se entienden; si requiere visita, el avance queda asociado a resultado de visita. |
| B4 | Gerente comercial | En Seguimiento, filtrar y encontrar una acción vencida o en revisión. | Se identifica acción, iniciativa, plan, responsable y detalle/historial correcto. |
| B5 | Gerente o administrador | Importar un archivo de prueba, revisar errores y vista previa, guardar borrador. | La revisión distingue filas válidas y problemáticas, y el plan no se publica sin la acción explícita. |
| B6 | Vendedor | Programar una visita y consultar su agenda. | Se conserva la información al retroceder y fecha/hora se muestran en hora de Santiago. |
| B7 | Vendedor | Cerrar una visita de prueba con y sin oportunidad. | El informe queda guardado, el resultado de las tareas es entendible y no se duplica la oportunidad. |
| B8 | Directorio | Revisar visitas y oportunidades del periodo. | Los totales y periodos corresponden a los datos de prueba y el acceso permanece en modo consulta. |

### Límites de esta línea base

- El código y los documentos permiten inventariar funciones, estilos y recorridos, pero no medir tiempos ni facilidad de uso de participantes.
- No hay en esta revisión evidencia de cuentas de prueba, datos preparados ni entorno integrado activo. Los recorridos B1–B8 quedan planificados, no ejecutados.
- El estado de permisos se tomó de las listas de `access.ts` y del plan UX existente. La autorización final debe verificarse con las cuentas y el servidor antes de cambiar visibilidad o alcance.
- La inspección detectó oportunidades de consistencia visual. No confirma su severidad ni sustituye una captura de la interfaz en ejecución.

### Inspección visual local del 16 de diciembre de 2026

- Se inició Vite en `http://127.0.0.1:5173/` y se abrió en Edge con el perfil de demostración Vendedor.
- El workspace está en `main`, commit `0194fae` (`Vincula entregables al seguimiento de acciones`). Se consultó GitHub y `refs/heads/main` devolvió el mismo SHA completo `0194faea814121e3d8c0a35efbc4ee0199ec4eb4`. El preview corresponde a la punta actual de `main`.
- En una captura de 1216 × 648 px, Inicio muestra barra lateral verde oscura, navegación vertical, fecha y título de jornada, botón de notificaciones y acción principal «Nueva visita».
- El contenido del resumen muestra «No se pudo cargar el resumen» y «Reintentar». La causa observable es que no hay API activa en este entorno. No se evaluaron los datos de Inicio ni se deben interpretar como pantalla vacía de negocio.
- El servicio PostgreSQL local está activo, pero el repositorio no contiene `.env`, `ConnectionStrings:DefaultConnection` está vacío y el proyecto no define `UserSecretsId`. No se iniciaron la API ni migraciones sin una cadena de conexión configurada.
- La navegación lateral y la identidad se pudieron revisar visualmente. No se completó la inspección visual de Planes de acción ni otros módulos, porque el foco del escritorio pasó a VS Code durante la sesión.
- El preview local anterior se detuvo para liberar el puerto 5173 y reiniciarlo con la URL de API correcta. La aplicación requiere backend y datos de prueba para revisar estados reales.

### Inspección visual local complementaria del 16 de diciembre de 2026

- Se retomó http://localhost:5173/ en Edge con modo demostración **Administrador**, la misma pantalla de Inicio que aparece en la captura local compartida. El encabezado y el menú coinciden con esa evidencia. En Inicio, los dos elementos de actividad muestran «Sin registro» en esta sesión; la diferencia con producción corresponde a actividad/datos que el entorno local no presenta, no a una diferencia de maquetación observada.
- Se abrió **Planes de acción**. La pantalla muestra «Estrategias y métricas», «Planes», «Seguimiento», «Importar Excel» y «Nuevo plan». El listado local está vacío y muestra «Crea un plan para organizar las acciones de tu equipo». No se creó ni publicó ningún registro.
- En **Seguimiento**, con perfil Administrador, se comprobaron filtros de zona, plan, iniciativa, vendedor, cliente, estado y vencimiento; indicadores de cumplimiento, revisión, plazo, vencidas y visitas; periodo de publicación; resultados comerciales; agrupación de cumplimiento y lista de asignaciones. Los resultados son cero o «Sin datos», así que no se pudo evaluar la jerarquía con datos representativos ni verificar totales filtrados.
- La vista personal del vendedor está separada en ActionPlansPage.tsx y PersonalObjectives (PlanObjectives.tsx). No se cambió el perfil de demostración en esta sesión; esa comprobación sigue pendiente.
- El CSS confirma controles azulados (#174970, #155785, #b7c7d8) junto con verdes del portal. Queda como oportunidad para contrastar con la identidad compartida al comenzar Fase 1, no como defecto funcional confirmado.
- No se probaron importación, creación/edición/publicación ni avance personal: para mantener el inventario sin escrituras, se observaron solo vistas de lectura.

### Cierre de la Fase 0

La comparación documental, el inventario de código y la inspección local de Inicio y de vistas de lectura de Planes de acción están completados con perfil Administrador. La línea base con participantes, datos representativos, vista personal del vendedor y recorridos funcionales B1–B8 siguen pendientes. No se declaran aceptadas las decisiones visuales antes de completar esas observaciones. Se puede iniciar Fase 1 con los fundamentos visuales compartidos en el marco y una pantalla representativa, manteniendo la validación funcional para el piloto.



### Fase 1 iniciada: fundamentos visuales compartidos

- Se agregaron tokens de superficie, foco, verde de interacción, radios y espacio de control a App.css sin cambiar el marco general.
- Se alineó ActionPlansPage.css y ActionPlanDashboard.css: botones y controles usan los colores, bordes y foco del portal; las superficies de acciones y tarjetas dejan los azules específicos del módulo.
- Pendiente de cierre: revisar captura con datos representativos, contraste/teclado y ancho móvil; luego decidir si se extienden estos tokens a otra pantalla. La API, los permisos y las reglas del módulo no se modificaron.






### Cambio aplicado: etapas por acción

- El editor deja de ofrecer los botones «Agregar hito de 30/60/90 días» y el bloque independiente «Entregables e hitos». Cada acción incorpora «Etapa del plan» con opciones Primeros 30 días, Hasta 60 días y Hasta 90 días; la fecha límite sigue siendo independiente.
- La ficha del plan agrupa acciones por etapa, indicando iniciativa, fecha límite y estado de asignación. Los borradores existentes sin etapa se interpretan como primeros 30 días.
- Se añadió HorizonDays a la acción y migración de base de datos con valor inicial 30 y restricción a 30/60/90. El contrato acepta la etapa opcionalmente con valor por defecto para solicitudes antiguas.
- Se mantienen los datos históricos de entregables almacenados, pero el editor y las tarjetas dejan de mostrarlos para evitar dos estructuras simultáneas. No se eliminan registros existentes.
- Frontend y backend compilaron correctamente. Las migraciones de etapa, comentario y líder quedan incluidas para aplicarse durante el despliegue.

