# Rediseño responsive del detalle de visita

## Objetivo

Reorganizar el detalle operativo para que sea claro, compacto y fácil de utilizar durante la preparación o en terreno, sin cambiar las reglas de la Fase 3.

## Estructura

### Encabezado fijo

- Cliente como título principal.
- Estado, fecha, horario, lugar y vendedor.
- Acción de cierre.
- Permanece visible durante el desplazamiento.

### Progreso

- Barra de cumplimiento.
- Texto `N de M tareas completadas`.
- Resumen de pendientes y obligatorias sin completar.
- Si no hay tareas, se muestra una invitación contextual.

### Secciones plegables

1. Información de la visita.
2. Tareas, abierta inicialmente.
3. Comentarios generales.
4. Historial.

Cada sección muestra un contador cuando corresponde.

### Tarjetas de tareas

Cada tarea agrupa:

- Título, origen, responsable e indicador `Obligatoria`.
- Control segmentado: Pendiente, En progreso, Completada.
- Bitácora de avances.
- Campo y botón `Agregar avance`.

Los roles de solo lectura ven el mismo bloque sin controles de mutación.

### Pie fijo

- Botón `Cerrar`.
- Indicador: guardando, guardado o error.
- No existe guardado general porque cada operación se persiste individualmente.
- En fases posteriores podrá incorporar Informe, Cierre, Oportunidad y Cotización.

## Responsive

### Escritorio — desde 1024 px

- Modal centrado, ancho máximo aproximado de 980 px.
- Resumen en línea.
- Tarjetas distribuidas en columnas.
- Encabezado y pie fijos dentro del modal.

### Tablet — 600 a 1023 px

- Modal casi a pantalla completa, con márgenes de 16 px.
- Metadatos en dos columnas.
- Acciones debajo del encabezado de cada tarea.

### Móvil — menos de 600 px

- Vista a pantalla completa, sin márgenes ni esquinas flotantes.
- Altura `100dvh`, respetando áreas seguras.
- Encabezado compacto de dos líneas.
- Fecha, lugar y vendedor apilados.
- Una sola columna.
- Estado en tres botones adaptables y sin desplazamiento horizontal.
- Campo de avance y botón en vertical.
- Pie fijo con botones de ancho completo.
- Áreas táctiles mínimas de 44 px.
- El teclado virtual no oculta el campo activo ni la acción.

## Accesibilidad

- Acordeones con botones y `aria-expanded`.
- Estados comunicados mediante texto, no solo color.
- Foco visible y restaurado al cerrar.
- Navegación por teclado.
- Guardado con `role=status`; errores con `role=alert`.
- Contraste AA y reducción de movimiento.

## Dirección visual

- Verde profundo `#123B35`.
- Verde de acción `#147563`.
- Fondo `#F3F6F4`.
- Superficie `#FFFFFF`.
- Bordes `#D6E1DD`.
- Ámbar pendiente `#B87512`.
- Rojo reservado para rechazo y error.

Se toma de la referencia su jerarquía, encabezado/pie persistentes y agrupación plegable; no se copia su paleta azul ni su densidad de controles.

## Comportamiento preservado

- Las capacidades siguen viniendo desde la API.
- Estados y comentarios se guardan individualmente.
- Un conflicto refresca el detalle.
- Solo la actividad del vendedor cambia el estado general.
- Directorio conserva sus operaciones.
- Gerente y Administrador permanecen en consulta.

## Criterios de aceptación

- La tarea y sus controles se entienden como una unidad.
- El progreso se comprende sin recorrer todo el modal.
- En móvil todas las funciones se completan sin zoom.
- No hay contenido cortado, superpuesto ni desplazamiento horizontal en 360, 390, 768, 1024 y 1440 px.
- Las pruebas funcionales de Fase 3 permanecen verdes.
