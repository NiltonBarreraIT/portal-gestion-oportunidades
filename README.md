# Portal de Gestión de Oportunidades

Portal para planificar y aprobar visitas comerciales, documentar sus resultados, gestionar tareas y transformar necesidades detectadas en oportunidades y solicitudes de cotización.

## Estado del proyecto

La **Fase 2: seguridad, aprobación y calendario** está implementada y cuenta con pruebas automatizadas. Su cierre operativo queda pendiente de construir y validar el stack Docker y repetir la validación manual en la VPS con autorización de publicación.

La API deriva la identidad desde la sesión y limita las visitas del vendedor a sus propios registros. Solo `Draft` y `ChangesRequested` permiten editar o enviar; una visita aprobada muestra un aviso y no abre el editor. El detalle consultivo completo corresponde a la Fase 3.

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

En desarrollo se usa un perfil local seleccionable desde la barra lateral. En otros ambientes, la API exige Microsoft Entra ID.

1. Registrar una aplicación para la API y exponer el scope `access_as_user`.
2. Registrar una aplicación SPA con redirección `http://localhost:5173`.
3. Configurar `AzureAd:TenantId`, `AzureAd:ClientId` y `AzureAd:Audience` mediante variables o User Secrets.
4. Copiar `src/frontend/.env.example` como `.env.local` y completar sus valores.
5. Definir los roles de aplicación `Seller`, `CommercialManager`, `Board` y `Administrator` en Entra ID.

Para Docker con Entra ID, configurar `.env` con `ASPNETCORE_ENVIRONMENT=Production`, `AUTHENTICATION_MODE=Entra` y las variables `AZURE_AD_*` y `VITE_ENTRA_*` de `.env.example`. Registrar también la URL real de la SPA en Entra. Los valores `VITE_*` se incorporan durante el build. Los usuarios deben existir activos en `AppUser`, con su `EntraObjectId` y rol interno; el registro de aplicaciones por sí solo no los aprovisiona.

## Verificación automatizada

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

El 10-12-2026 pasaron 22 pruebas API y 93 pruebas frontend, lint y build. Lint conserva tres advertencias preexistentes `react(only-export-components)` en `src/frontend/src/auth.tsx` (líneas 9–11). Los comandos Docker no pudieron ejecutarse porque esta estación no tiene el CLI instalado. La ejecución del workflow en GitHub y las pruebas manuales Docker/VPS siguen pendientes.

## Validación manual de Fase 2

Ejecutar sobre un stack de prueba con usuarios y clientes preparados, tras `docker compose up -d --build`. En desarrollo usar el selector de perfiles; en producción usar cuentas Entra equivalentes. Registrar fecha, commit, entorno y resultado de cada paso:

1. Como Seller, crear y enviar una visita propia; comprobar que queda pendiente y que no se listan visitas de otros vendedores.
2. Comprobar que Seller no ve la navegación ni la tarjeta de Aprobaciones y que una llamada de aprobación a la API recibe `403`.
3. Como CommercialManager, abrir pendientes, agregar una tarea y aprobar; comprobar su asignación al vendedor de la visita.
4. En desarrollo, permanecer en Aprobaciones y cambiar de Manager a Seller: debe cerrar los modales y regresar a Inicio.
5. Abrir la visita aprobada desde el calendario: debe mostrar el aviso funcional y no abrir edición.
6. Consultar `/api/health` a través del puerto web y comprobar HTTP `200`.

Las pruebas API usan EF InMemory y las de interfaz usan componentes con respuestas simuladas. Sus resultados no sustituyen esta validación con PostgreSQL, Docker, navegador y Entra reales.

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
curl --fail --show-error http://127.0.0.1:8080/api/health
```

Usar el `WEB_PORT` configurado en la URL (por ejemplo, `4000` si así está definido en esa VPS). Revisar `docker compose logs --tail=100 api web` de forma local si falla el healthcheck, evitando compartir credenciales o datos de clientes. Además del `200`, repetir los seis pasos manuales y registrar la aceptación antes de iniciar Fase 3. Este endpoint comprueba disponibilidad HTTP de la API; no valida por sí solo la conexión a la base ni la autenticación.

Para volver al código anterior, usar el SHA registrado y verificar primero que sea compatible con el esquema actual:

```bash
set -e
# En una sesión nueva, asignar PREVIOUS_COMMIT al SHA guardado en la bitácora.
git switch --detach "${PREVIOUS_COMMIT:?Definir el SHA previo registrado}"
docker compose up -d --build
docker compose ps
curl --fail --show-error http://127.0.0.1:8080/api/health
```

El rollback reconstruye el código previo y conserva `portal_pgdata`; no ejecutar `docker compose down -v`, `docker volume rm` ni eliminar datos. No revierte migraciones automáticamente: si la versión anterior no admite el esquema actual, detener el rollback de código y preparar una recuperación desde el respaldo. Para una actualización posterior, volver a la rama de despliegue antes de `git pull --ff-only`.

## Hoja de ruta

El orden y alcance vigentes de las fases están en el [diseño maestro](docs/superpowers/specs/2026-12-09-plan-maestro-portales-comerciales-design.md). La siguiente fase es detalle y preparación de visita; requiere cerrar primero la validación operativa de Fase 2.

