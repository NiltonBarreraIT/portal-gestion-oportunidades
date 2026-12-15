# Ampliación del Plan de Negocios Zona Sur

El gerente podrá ampliar Zona Sur durante su vigencia y seguir cada acción desde la asignación hasta el resultado comercial. La primera entrega usa la estructura del portal **Plan → Iniciativa → Acción**. Una iniciativa comparte el objetivo y el indicador del plan de negocios. Un plan asociado tendría sus propias metas, fechas y publicación.

El portal permite añadir iniciativas y acciones a un borrador. La publicación bloquea esa edición y el importador de Excel crea un borrador de plan nuevo. La ampliación de un plan vigente necesita un flujo propio que conserve los identificadores de las acciones y asignaciones ya publicadas.

## Fase 1 · Ampliar el plan vigente

**Entrega.** Incorporar **Agregar iniciativa** a la ficha de Zona Sur y **Agregar acción** dentro de una iniciativa. El gerente podrá guardar cambios en borrador, revisarlos y elegir **Publicar acciones nuevas**. El vendedor verá las nuevas asignaciones una vez publicadas.

- Reutilizar los permisos de gestión de planes y la validación de vendedor, cartera, entregable y vencimiento. Si la acción requiere visita, exigir un cliente de la cartera del vendedor.
- Publicar las altas en una transacción y conservar los identificadores, avances, evidencias y vínculos de las asignaciones existentes. Registrar quién publicó cada ampliación, cuándo y qué acciones incorporó.
- Proteger la publicación contra duplicados por reintento y detectar cambios concurrentes. Mostrar el resultado en la ficha del plan.

**Aceptación.** En un entorno de prueba, agregar una acción para El Abra a una iniciativa de Zona Sur que ya tenga una visita vinculada. Mientras la ampliación sea borrador, el vendedor ve sus asignaciones vigentes. Al publicar, la acción aparece una vez en Tareas y se ofrece en la planificación y aprobación de una visita compatible. La visita anterior conserva su acción y su historial.

## Fase 2 · Mejorar la ficha y el seguimiento

**Entrega.** Mostrar Zona Sur como una ficha de trabajo. La vista principal usa una tabla de iniciativas expandibles con el estado de las acciones y los próximos vencimientos. Mantener **Seguimiento** para revisar resultados y **Referencias** para consultar el material de trabajo.

- Filtrar por cliente, vendedor, iniciativa, estado y período. Destacar las acciones vencidas y las pendientes de revisión con texto y color. Al abrir una acción, mostrar su historial y los enlaces disponibles a visitas, oportunidades y cotizaciones.
- Mantener la definición actual de cumplimiento. Mostrar también cuántas acciones se publicaron en el período para explicar los cambios en el total de asignaciones. Contar cada visita y cada oportunidad una vez en el total filtrado.
- En pantalla amplia, alinear nombres a la izquierda y fechas y cifras por columna. En móvil, mostrar las acciones como una lista al abrir cada iniciativa. Usar Manrope con fondo `#F3F6F3`, superficie `#FFFFFF`, texto `#18312D`, bordes `#DBE3DF` y verde `#176C5A` para la acción principal.

**Aceptación.** El gerente filtra por El Abra, identifica qué acción está vencida o en revisión y accede a su historial desde la misma ficha. Los totales coinciden con el conjunto filtrado y la vista es operable con teclado y en pantalla móvil.

## Fase 3 · Importar acciones a Zona Sur

**Entrega.** Agregar **Importar acciones** dentro del plan vigente. La vista previa del Excel permite elegir la iniciativa de destino o preparar una nueva, asignar responsables y resolver filas con carteras o fechas inválidas. Las filas seleccionadas entran al borrador de ampliación de la fase 1.

- Reutilizar el lector y las validaciones del importador existente cuando corresponda. Mostrar qué filas se agregarán, cuáles ya se importaron y cuáles requieren corrección.
- Identificar filas repetidas mediante su identificador de origen cuando exista. Marcar posibles coincidencias para revisión si el Excel carece de un identificador estable. Mantener la revisión y la publicación como pasos separados.

**Aceptación.** Una carga de prueba con acciones nuevas, repetidas y pendientes de corrección permite revisar cada resultado. Reimportar la misma carga conserva un solo ejemplar de cada acción incorporada y mantiene los vínculos anteriores de Zona Sur.

## Fase 4 · Incorporar planes asociados si se confirma la necesidad

**Condición de entrada.** Un frente de Zona Sur necesita sus propios objetivos, indicadores, vigencia y publicación. Si sus acciones comparten el objetivo general, se gestionan como iniciativas con las fases anteriores.

**Entrega.** Asociar planes existentes o nuevos al Plan de Negocios Zona Sur. Cada plan conserva su gestión individual. La ficha de Zona Sur permite abrir cada plan asociado y consultar un consolidado comercial que cuenta cada visita y cada oportunidad una vez.

**Aceptación.** Publicar uno de dos planes asociados respeta el estado del otro. Una visita u oportunidad vinculada a acciones de ambos aparece una sola vez en el consolidado de Zona Sur. El vendedor ve únicamente sus asignaciones publicadas.

## Validación y entrega

Validar cada fase en desarrollo, primero con datos de prueba y después con un piloto de Zona Sur. Revisar las pruebas de API y frontend y compilar el frontend antes de subir cada entrega. El despliegue a producción es manual. Para la fase 1, verificar además que una ampliación publicada se pueda seguir desde Tareas, Visitas y Aprobaciones antes de iniciar la fase 2.
