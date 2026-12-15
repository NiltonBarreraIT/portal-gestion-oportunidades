# Plan de implementación de Planes de Acción

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo** — Asignar acciones comerciales y demostrar su cumplimiento desde Tareas o Visitas.

**Arquitectura** — Cada asignación es la fuente del estado. Tareas combina las asignaciones con las tareas actuales de visitas. Una relación entre visita y asignación conserva el resultado de cada intervención.

**Tecnologías** — ASP.NET Core, EF Core, React, TypeScript y Vitest.

**Diseño** — [Reglas y recorrido del piloto](../specs/2026-12-15-planes-accion-design.md)

## Entregas y verificación

Las fases 1 a 3 forman la primera entrega operativa. Probar cada fase en desarrollo. Usar el ejemplo de Laja con datos de prueba antes de importar información real. Las rutas de backend parten de `src/backend/PortalOportunidades.Api` y las de interfaz de `src/frontend/src`.

En cada fase crear primero los casos indicados en `tests/PortalOportunidades.Api.Tests` y `src/frontend/test`. Ejecutar la prueba nueva y comprobar el fallo esperado. Tras implementar, ejecutar desde la raíz y registrar el resultado de cada comando.

```powershell
dotnet test PortalOportunidades.sln
npm --prefix src/frontend test
npm --prefix src/frontend run build
```

## 1 · Crear y publicar planes

- [x] En `ActionPlanTests.cs` probar publicación sin responsable, acceso de otro vendedor y publicación repetida.
- [x] Crear `Domain/ActionPlans.cs` con plan, iniciativa, acción y asignación. Registrar en `Data/AppDbContext.cs` y generar migración aditiva en `Data/Migrations`. Exigir unicidad por acción y vendedor.
- [x] Registrar en `Program.cs` el grupo protegido `/planes` para listar, crear, editar y publicar. Validar permisos y alcance en el servidor. Publicar en una transacción.
- [x] Integrar `ActionPlansPage.tsx` en `access.ts`, `App.tsx` y `api.ts`. Incluir zona, objetivo, fechas, indicador, entregable, prioridad, marca, cliente y planta opcionales y requisito de visita.
- [x] Verificar en `ActionPlansPage.test.tsx` la vista personal y el envío del borrador con dos responsables. Verificar aislamiento y publicación en ActionPlanTests.cs.

## 2 · Incorporar las acciones a Tareas

- [x] En `ActionTaskTests.cs` probar una asignación sin visita, filtros por vendedor, vencimientos y paginación combinada.
- [x] Adaptar `Services/TaskListQuery.cs` con una proyección común identificada por origen e identificador. Ordenar y paginar después de combinar. Conservar el filtro de seguimiento de terreno.
- [x] En `TasksPage.tsx`, `Home.tsx` y `api.ts` mostrar origen, prioridad, alertas de plazo y acceso al detalle. Guardar avances, comentarios y resultado sin crear visitas ficticias.
- [x] Comprobar en `PlanTask.test.tsx` que revisar contratos puede completarse directamente y que una acción que exige visita permanece abierta sin resultado de terreno.

## 3 · Vincular visitas y registrar resultados

- [x] En `VisitActionTests.cs` cubrir visita sin plan, cliente incompatible, asignación ajena, cancelación y dos visitas sucesivas para una misma acción.
- [x] Agregar la relación visita–asignación con clave única, resultado, comentario y referencia a evidencia. Generar migración. Validar vendedor, plan publicado y cliente en creación y edición.
- [x] En `VisitModal.tsx` sugerir acciones por cliente y permitir seleccionar plan y acciones. Mostrar los vínculos como tareas en el detalle de visita sin duplicar pendientes en Tareas.
- [x] Integrar `VisitClosurePanel.tsx` y `Services/VisitClosureService.cs`. Guardar cierre y resultados en la misma transacción. Admitir pendiente, parcial y cumplida. Conservar los requisitos actuales del informe.
- [x] Probar en `VisitActionTests.cs` y `VisitClosurePanel.test.tsx` que un resultado parcial permite otra visita y que repetir el envío no duplica el avance.

## 4 · Validar y supervisar

- [x] En `ActionReviewTests.cs` probar devolución con motivo, reenvío, aprobación, anulación y permisos.
- [x] Crear `Services/ActionReviewService.cs` para registrar actor, fecha, estado anterior y nuevo. Reservar aprobación y devolución al gerente. Preservar cumplimientos históricos.
- [x] Crear `ActionPlanDashboard.tsx` con filtros por zona, plan, vendedor, iniciativa y período de vencimiento. Separar pendientes, vencidas y en revisión. Contar visitas distintas.
- [x] En `ActionPlanDashboard.test.tsx` probar el denominador vacío y que una acción aprobada y una pendiente dan 50 % aunque existan tres visitas.

En Planes de acción → Seguimiento, el gerente puede aprobar, devolver con motivo o anular con motivo. El directorio consulta resultados. Al devolver una asignación se recupera su último porcentaje inferior al 100 %. Si exige visita, el vendedor registra el nuevo resultado desde otra visita. La migración `ActionReview` conserva como aprobados los cierres anteriores sin atribuirlos a un gerente.

## 5 · Relacionar oportunidades

- [x] En `ActionOpportunityTests.cs` y `planOpportunities.test.ts` comprobar permisos y que una oportunidad vinculada a varias acciones se contabiliza una vez por plan.
- [x] Incorporar vínculos en el modelo, migración, API y `OpportunityDetail.tsx`. Sugerir las acciones de la visita de origen y confirmar la asociación.
- [x] Conciliar oportunidades y cotizaciones con el detalle del portal. Mostrar ventas y margen solo si existen fuentes verificables de órdenes y costos. Señalar datos ausentes como «Sin datos».

En una visita cerrada, el vendedor responsable o el gerente selecciona las acciones al crear la oportunidad. Para oportunidades previas, puede usar Origen → Editar vínculos. La migración `OpportunityActions` deja sin vincular los registros existentes hasta su confirmación. El directorio consulta los vínculos.

En Seguimiento, los filtros se aplican a las asignaciones vigentes según su vencimiento. El monto estimado suma los importes en CLP disponibles una vez por oportunidad. Las solicitudes recibidas se cuentan por identificador externo y las cotizaciones emitidas requieren además el estado `issued`. La etapa ganada y el monto estimado no acreditan ventas ni costos.

## 6 · Importar y ejecutar el piloto Zona Sur

- [x] En `ActionImportTests.cs` probar responsable desconocido, planta ambigua, fecha inválida e importación repetida.
- [x] Crear `Services/ActionImportService.cs` y `ActionImportPage.tsx`. Ofrecer plantilla, validación por fila y vista previa. Confirmar en una transacción hacia borrador con identificador estable por fila.
- [x] Preparar las diez iniciativas de la PPT, incluidas automatización y contratos de servicio de la última lámina. Contrastar plantas, contactos y aplicaciones con los Excel.
- [x] Ensayar con datos de prueba de directorio, gerente y dos vendedores. Una acción de oficina y otra con dos visitas producen dos cumplimientos, con trazabilidad hasta el resultado.

### Piloto Zona Sur

#### Importación directa del plan de negocios

En Importar Excel se puede seleccionar directamente `Plan de Negocios Zona Sur.xlsx`. La vista previa se abre al adjuntarlo. La columna A de Ideas empieza en la fila 1 y cada idea genera una acción. Las otras tres hojas se consultan desde el plan y solo están disponibles para administración, directorio y gerencia. Las notas finales se muestran separadas de las filas. No se modifica el directorio de clientes ni de contactos.

La fecha de inicio propuesta es el día de carga en Santiago. Se proponen 90 días y prioridad media. Revisar las acciones que requieren visita, ajustar las fechas y asignar responsables en Editar borrador. El selector de asignación masiva respeta las filas ya asignadas. Un archivo idéntico de la misma zona no crea otro plan. Si se cambia el contenido, se propone un borrador nuevo.

#### Plantilla estructurada y ejemplo SMART

En Planes de acción → Importar Excel, descargar el piloto o la plantilla. Completar las hojas Plan y Acciones según la hoja Guía. La carga admite hasta 500 acciones y 2 MB. Una segunda confirmación del mismo plan conserva el borrador original. Para corregir un plan importado, editarlo en el portal.

El piloto propone 28 acciones, 17 de oficina y 11 de visita. Desde el 4 de enero de 2027, los hitos se cumplen el 3 de febrero, el 5 de marzo y el 4 de abril. Para la iniciativa 3 se usa la lámina de 60 días y se prepara el calendario en los primeros 30. Las plantas son referencias de trabajo. Se omiten nombres personales y correos de los archivos fuente.

- [ ] Antes de la publicación comercial, gerencia debe confirmar fechas, seleccionar las cuentas del portal y asignar los vendedores reales. Sin cliente, la acción estará disponible para cualquier cliente del vendedor. Sin vendedor, la publicación queda bloqueada.

## Despliegue

La API aplica migraciones al iniciar cuando `Database:ApplyMigrations` está habilitado. Probar cada migración sobre una copia de la base y verificar visitas históricas antes del despliegue. Activar primero para el piloto. Ante fallos, deshabilitar la función y conservar los registros para diagnóstico.
