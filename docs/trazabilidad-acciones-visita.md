# Trazabilidad de las acciones de una visita

En **Aprobaciones**, el total de **Acciones de la visita** suma las vinculadas al plan, las propuestas por el vendedor y las que agrega el gerente en esa revisión. Cada acción del plan muestra su nombre, entregable y avance actual.

| Etapa | Qué se puede seguir |
| --- | --- |
| Planificación | El vendedor selecciona el plan y marca sus acciones. Al guardar, la API registra cada vínculo por ID de visita e ID de asignación (`VisitActionLink`). |
| Revisión | Aprobaciones consulta el detalle de la solicitud seleccionada y muestra sus acciones del plan (`planActions`) junto a las acciones del vendedor. |
| Corrección | La observación aparece en el historial de la visita. Al abrir **Corregir**, el vendedor puede revisar las acciones vinculadas y reenviar la misma solicitud. |
| Aprobación | Queda registrada la decisión. Las acciones adicionales se guardan como obligatorias para el vendedor y las del plan conservan su vínculo con la visita. |
| Cierre | Al informar el resultado de una acción pendiente del plan, se registra el avance de la visita, el comentario y la evidencia si corresponde. El movimiento queda asociado a la asignación del plan y a la visita de origen. |

## Verificación

- La [prueba de Aprobaciones](../src/frontend/test/App.access.test.tsx) comprueba el total, el plan, el entregable y el avance que ve el gerente. También comprueba que al aprobar solo se envíen las acciones adicionales que ingresó.
- La [prueba de la API](../tests/PortalOportunidades.Api.Tests/VisitActionTests.cs) sigue la misma asignación desde el envío hasta la devolución, el reenvío y la aprobación. También comprueba que el cierre registra el resultado de la acción sin duplicarlo al reintentar.

Para revisar la solicitud de El Abra después del despliegue, abre **Aprobaciones** y busca el número de visita. Si la acción quedó sin vínculo por el problema de guardado anterior, vuelve a marcarla en **Corregir** y reenvía esa misma visita.
