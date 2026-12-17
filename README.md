# Portal de Gestión de Oportunidades

Portal para planificar y aprobar visitas comerciales, documentar sus resultados, gestionar tareas y transformar necesidades detectadas en oportunidades y solicitudes de cotización.

## Estado del proyecto

La Fase 2 tiene pruebas automatizadas de permisos, aprobación y calendario. **El cierre operativo sigue pendiente** de la construcción Docker, la validación PostgreSQL/navegador/Entra en la VPS y la aceptación del usuario.

En modo Entra, la API obtiene el rol del usuario activo en la base de Oportunidades. El vendedor ve sus propias visitas. Solo vendedor y administrador pueden crear planificación. Pueden editar o enviar una visita en estado `Draft` o `ChangesRequested` dentro de su alcance. El gerente revisa. El detalle consultivo corresponde a la Fase 3.

**La autorización por cartera depende de la Fase 8.** Cotizaciones es la fuente maestra y todavía no hay asignaciones confiables sincronizadas. El listado de clientes compartido y la selección de un cliente activo son provisionales para la demostración. La propiedad de una visita sí se exige hoy. No usar el listado provisional como control de acceso a datos comerciales de producción.

Calendario y Aprobaciones consultan la API. Inicio consulta `/api/inicio` y adapta las listas al perfil autenticado. Ver el [plan de experiencia por perfil](docs/superpowers/plans/2026-12-13-experiencia-por-perfil.md) para los criterios de conteo y la validación pendiente. El calendario permite navegar por mes y semana y agrupa las visitas por fecha y hora de Santiago. La validación en dispositivos reales se detalla en la [pauta del piloto UX6](docs/superpowers/plans/2026-12-13-piloto-ux6.md).

La especificación funcional inicial está disponible en:

- [docs/fase-0-especificacion-funcional.md](docs/fase-0-especificacion-funcional.md)
- [Plan y evidencia de Fase 2](docs/superpowers/plans/2026-12-09-fase-2-seguridad-aprobacion-calendario.md)

## Ejecución local

Requisitos: Docker Engine/Desktop con Compose v2. Para desarrollo sin contenedores: SDK .NET 9, Node 24 y PostgreSQL 17.

1. Si todavía no existe `.env`, copiar `.env.example` como `.env` y reemplazar `POSTGRES_PASSWORD`. Conservar cualquier configuración existente y no subir credenciales al repositorio.
2. Ejecutar `docker compose up -d --build`.
3. Abrir `http://localhost:8080`.

Las migraciones se aplican automáticamente dentro del despliegue Docker.

Comprobar la API a través del proxy web con `curl --fail --show-error http://localhost:8080/api/health` (`curl.exe` en PowerShell). Debe responder HTTP `200` con `status: "ok"`. Si se configuró `WEB_PORT`, usar ese puerto; la API no publica un puerto independiente en el host.

Para desarrollo sin Docker:

1. Restaurar dependencias: `dotnet restore PortalOportunidades.sln` y `npm ci --prefix src/frontend`.
2. Configurar `ConnectionStrings__DefaultConnection` como variable de entorno o User Secret.
3. Restaurar herramientas: `dotnet tool restore`.
4. Actualizar la base: `dotnet tool run dotnet-ef database update --project src/backend/PortalOportunidades.Api`.
5. Iniciar API: `dotnet run --project src/backend/PortalOportunidades.Api`.
6. Iniciar interfaz: `npm run dev --prefix src/frontend`.

La interfaz queda disponible en `http://localhost:5173`.

## Autenticación

**El modo Development solo es apto para una demostración de acceso restringido.** La configuración predeterminada de Compose acepta cabeceras de identidad demo sin verificar y publica el puerto web en el host. Restringirlo a localhost, una red privada o una VPN antes de iniciarlo. Nunca exponer este modo a Internet ni usarlo en producción. Los perfiles demo tienen identidades separadas, incluido Directorio.

En otros ambientes la API exige Microsoft Entra ID. Tras el inicio de sesión, la SPA obtiene los permisos de `/api/me`. Un token con un rol anterior no concede ese rol al usuario.

1. Registrar una aplicación para la API y exponer el scope `access_as_user`.
2. Registrar una aplicación SPA con redirección `http://localhost:5173`.
3. Configurar `AzureAd:TenantId`, `AzureAd:ClientId` y `AzureAd:Audience` mediante variables o User Secrets.
4. Copiar `src/frontend/.env.example` como `.env.local` y completar sus valores.
5. Definir los roles de aplicación `Seller`, `CommercialManager`, `Board` y `Administrator` en Entra ID.

Para Docker con Entra ID, configurar `.env` con `ASPNETCORE_ENVIRONMENT=Production`, `AUTHENTICATION_MODE=Entra` y las variables `AZURE_AD_*` y `VITE_ENTRA_*` de `.env.example`. Registrar también la URL real de la SPA en Entra. Los valores `VITE_*` se incorporan durante el build. Los usuarios deben existir activos en `AppUser`, con su `EntraObjectId` y rol interno; el registro de aplicaciones por sí solo no los aprovisiona.

## Verificación automatizada

## Fase 10: estados de cotización sincronizados

La solicitud se cierra comercialmente en Oportunidades al ser recibida por Cotizaciones. Desde entonces, Cotizaciones publica estados firmados (`received`, `in_preparation`, `requires_information`, `issued`, `rejected` o `cancelled`) y Oportunidades mantiene su historial, notifica al vendedor y al gerente, y reconcilia periódicamente cualquier webhook perdido.

Configure en producción las variables de `.env.example`. En ASP.NET Core, los nombres equivalentes son `QuotesPortal__BaseUrl`, `QuotesPortal__ApiToken`, `QuoteStatusWebhook__Secret`, `QuoteStatusWebhook__AllowedBaseUrl`, `QuoteStatusWebhook__MaxAgeMinutes` y `QuoteStatusReconciliation__IntervalSeconds`. El secreto debe coincidir con `QUOTE_STATUS_WEBHOOK_SECRET` de Cotizaciones.

Validación manual mínima después de desplegar ambos portales:

1. Transferir una oportunidad y confirmar estado `Recibida`, número y enlace a Cotizaciones.
2. Asignar cotizador y confirmar `En preparación` en Oportunidades.
3. Solicitar información con motivo y comprobar aviso, historial y notificaciones sin crear una próxima acción local.
4. Emitir, rechazar o cancelar una solicitud de prueba y confirmar que el estado terminal no retrocede ante eventos antiguos.
5. Detener temporalmente la entrega, cambiar el estado y confirmar que la reconciliación lo recupera en el intervalo configurado.
6. Verificar que una firma inválida, un evento vencido y una URL externa sean rechazados.

El workflow [ci.yml](.github/workflows/ci.yml) se ejecuta en cada push y pull request, con jobs de .NET 9, Node 24 y validación de Compose. El job Compose usa una contraseña ficticia y `--quiet` para no imprimir la configuración resuelta. El pipeline no publica ni despliega.

```powershell
dotnet restore PortalOportunidades.sln
dotnet test PortalOportunidades.sln --no-restore
npm ci --prefix src/frontend
npm run test --prefix src/frontend
npm run lint --prefix src/frontend
npm run build --prefix src/frontend
docker compose config --quiet
docker compose build
```

Para ejecutar solo las pruebas, usa el SDK de .NET 9 y Node 24 con npm. Desde la raíz, ejecuta los primeros cuatro comandos del bloque anterior. Vitest usa dos procesos para limitar la competencia por CPU entre entornos jsdom. Las suites locales incluyen decisiones concurrentes en SQLite relacional y pruebas de permisos con EF InMemory. El frontend usa jsdom con respuestas simuladas. Los resultados y sus límites constan en el [plan de Fase 2](docs/superpowers/plans/2026-12-09-fase-2-seguridad-aprobacion-calendario.md). Docker no está instalado en esta estación. La ejecución del workflow y la validación del stack real siguen pendientes.

## Validación manual de Fase 2

Ejecutar sobre un stack de prueba con usuarios y clientes preparados, tras `docker compose up -d --build`. En desarrollo usar el selector de perfiles; en producción usar cuentas Entra equivalentes. Registrar fecha, commit, entorno y resultado de cada paso:

1. Como Seller, crear y enviar una visita propia; comprobar que queda pendiente y que no se listan visitas de otros vendedores.
2. Comprobar que Seller no ve la navegación ni la tarjeta de Aprobaciones y que una llamada de aprobación a la API recibe `403`.
3. Como CommercialManager, abrir pendientes, agregar una tarea y aprobar; comprobar su asignación al vendedor de la visita.
4. En desarrollo, permanecer en Aprobaciones y cambiar de Manager a Seller: debe cerrar los modales y regresar a Inicio.
5. Abrir la visita aprobada desde el calendario: debe mostrar el aviso funcional y no abrir edición.
6. Consultar `/api/health` a través del puerto web y comprobar HTTP `200`.
7. En PostgreSQL, preparar una visita pendiente y aprobarla simultáneamente desde dos sesiones autorizadas, con una tarea adicional por solicitud. Debe haber un `200` y un `409`. Verificar para esa visita una tarea de gerente, una notificación y auditoría por destinatario (vendedor y Directorio) y un solo correo pendiente para el vendedor. Repetir con rechazo frente a corrección en otra visita y confirmar que solo se registra la decisión ganadora.

## Publicación y rollback en VPS

Publicar únicamente después de autorización explícita. Los siguientes comandos son para una sesión Bash en el directorio del Portal de Gestión de Oportunidades en la VPS, sobre la rama de despliegue y con el árbol de trabajo limpio. Conservar el `.env` existente y realizar un respaldo de PostgreSQL antes de actualizar; las migraciones se aplican al iniciar la API.

```bash
set -e
# Registrar también este SHA en la bitácora, para poder usarlo en otra sesión.
PREVIOUS_COMMIT=$(git rev-parse HEAD)
git status --short
git pull --ff-only
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl --fail --show-error --retry 10 --retry-connrefused --retry-delay 2 --max-time 5 --retry-max-time 35 http://127.0.0.1:8080/api/health
```

Usar el `WEB_PORT` configurado en la URL (por ejemplo, `4000` si así está definido en esa VPS). Revisar `docker compose logs --tail=100 api web` de forma local si falla el healthcheck, evitando compartir credenciales o datos de clientes. Además del `200`, repetir los siete pasos manuales y registrar la aceptación antes de iniciar Fase 3. Este endpoint comprueba disponibilidad HTTP de la API; no valida por sí solo la conexión a la base ni la autenticación.

Para volver al código anterior, usar el SHA registrado y verificar primero que sea compatible con el esquema actual:

```bash
set -e
# En una sesión nueva, asignar PREVIOUS_COMMIT al SHA guardado en la bitácora.
git switch --detach "${PREVIOUS_COMMIT:?Definir el SHA previo registrado}"
docker compose up -d --build
docker compose ps
curl --fail --show-error --retry 10 --retry-connrefused --retry-delay 2 --max-time 5 --retry-max-time 35 http://127.0.0.1:8080/api/health
```

El rollback reconstruye el código previo y conserva `portal_pgdata`; no ejecutar `docker compose down -v`, `docker volume rm` ni eliminar datos. No revierte migraciones automáticamente: si la versión anterior no admite el esquema actual, detener el rollback de código y preparar una recuperación desde el respaldo. Para una actualización posterior, volver a la rama de despliegue antes de `git pull --ff-only`.

## Validación manual de Fase 5

La Fase 5 agrega cierre guiado e idempotente de visitas y descarga del informe PDF. Después de desplegar, validar como vendedor asignado una visita cuyo horario haya finalizado y esté en `Informe pendiente`:

1. Confirmar que el asistente no permite avanzar con resumen o actividades vacíos.
2. Resolver tareas como completada, reprogramada, reemplazada y cerrada sin cumplir; las tres últimas deben exigir sus datos adicionales.
3. Confirmar el cierre y comprobar estado `Cerrada`, detalle de solo lectura, historial y notificación al gerente.
4. Descargar el PDF y revisar planificación, informe, resoluciones, seguimientos, evidencias, saltos de página y numeración.
5. Confirmar que un segundo intento no duplica tareas, auditoría ni notificaciones.

Para publicar esta fase en la VPS, conservar el `.env` y la base actuales:

```bash
set -e
PREVIOUS_COMMIT=$(git rev-parse HEAD)
git status --short
git pull --ff-only
docker compose config --quiet
docker compose up -d --build api web
docker compose ps
docker compose logs --tail=100 api web
curl --fail --show-error --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:4000/api/health
```

La API aplica automáticamente la migración `AddVisitClosure`. No cerrar la fase hasta registrar el resultado de la prueba manual en la VPS. Para rollback, usar `PREVIOUS_COMMIT` siguiendo el procedimiento anterior; nunca eliminar el volumen de PostgreSQL.

## Hoja de ruta

El orden y alcance vigentes de las fases están en el [diseño maestro](docs/superpowers/specs/2026-12-09-plan-maestro-portales-comerciales-design.md). La siguiente fase es detalle y preparación de visita; requiere cerrar primero la validación operativa de Fase 2.

