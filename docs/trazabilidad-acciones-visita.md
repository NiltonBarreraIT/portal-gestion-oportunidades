# Trazabilidad de las acciones de una visita

En **Aprobaciones**, el total de **Acciones de la visita** suma las vinculadas al plan, las propuestas por el vendedor y las que agrega el gerente en esa revisión. Cada acción del plan muestra su nombre, entregable y avance actual.

| Etapa | Qué se puede seguir |
| --- | --- |
| Planificación | El vendedor selecciona el plan y marca sus acciones. Al guardar, la API registra cada vínculo por ID de visita e ID de asignación (`VisitActionLink`). |
| Revisión | Aprobaciones consulta el detalle de la solicitud seleccionada y muestra sus acciones del plan (`planActions`) junto a las acciones del vendedor. El aprobador puede marcar acciones de otros planes disponibles para ese cliente y vendedor. |
| Corrección | La observación aparece en el historial de la visita. Al abrir **Corregir**, el vendedor puede revisar las acciones vinculadas y reenviar la misma solicitud. |
| Aprobación | Queda registrada la decisión. Las acciones ingresadas manualmente son obligatorias para el vendedor. Las de los planes que suma el aprobador se vinculan a la misma visita y el historial registra quién las agregó, con los identificadores de las asignaciones y sus planes. |
| Cierre | Al informar el resultado de una acción pendiente del plan, se registra el avance de la visita, el comentario y la evidencia si corresponde. El movimiento queda asociado a la asignación del plan y a la visita de origen. |

## Verificación

- La [prueba de Aprobaciones](../src/frontend/test/App.access.test.tsx) comprueba el total, el plan, el entregable y el avance que ve el gerente. También comprueba que al aprobar solo se envíen las acciones adicionales que ingresó.
- La [prueba de la API](../tests/PortalOportunidades.Api.Tests/VisitActionTests.cs) sigue la asignación original desde el envío hasta la devolución y el reenvío. Verifica que al aprobar se pueda añadir una asignación de otro plan, que quede registrada en el historial y que el vendedor pueda informar el resultado de ambas acciones al cerrar.

Para revisar la solicitud de El Abra después del despliegue, abre **Aprobaciones** y busca el número de visita. Si la acción quedó sin vínculo por el problema de guardado anterior, vuelve a marcarla en **Corregir** y reenvía esa misma visita.
