# Portal de Gestión de Oportunidades

Portal para planificar y aprobar visitas comerciales, documentar sus resultados, gestionar tareas y transformar necesidades detectadas en oportunidades y solicitudes de cotización.

## Estado del proyecto

El proyecto se encuentra en la **Fase 1: clientes, contactos y planificación de visitas**.

La especificación funcional inicial está disponible en:

- [docs/fase-0-especificacion-funcional.md](docs/fase-0-especificacion-funcional.md)

## Ejecución local

1. Copiar `.env.example` como `.env` y reemplazar `POSTGRES_PASSWORD`.
2. Ejecutar `docker compose up -d --build`.
3. Abrir `http://localhost:8080`.

Las migraciones se aplican automáticamente dentro del despliegue Docker.

Para desarrollo sin Docker:

1. Configurar `ConnectionStrings__DefaultConnection` como variable de entorno o User Secret.
2. Restaurar herramientas: `dotnet tool restore`.
3. Actualizar la base: `dotnet tool run dotnet-ef database update --project src/backend/PortalOportunidades.Api`.
4. Iniciar API: `dotnet run --project src/backend/PortalOportunidades.Api`.
5. Iniciar interfaz: `npm run dev --prefix src/frontend`.

La interfaz queda disponible en `http://localhost:5173`.

> En esta estación Docker y PostgreSQL no están instalados; la aplicación y la migración compilan, pero la conexión real requiere iniciar uno de esos servicios.

## Autenticación

En desarrollo se usa un perfil local seleccionable desde la barra lateral. En otros ambientes, la API exige Microsoft Entra ID.

1. Registrar una aplicación para la API y exponer el scope `access_as_user`.
2. Registrar una aplicación SPA con redirección `http://localhost:5173`.
3. Configurar `AzureAd:TenantId`, `AzureAd:ClientId` y `AzureAd:Audience` mediante variables o User Secrets.
4. Copiar `src/frontend/.env.example` como `.env.local` y completar sus valores.
5. Definir los roles de aplicación `Seller`, `CommercialManager`, `Board` y `Administrator` en Entra ID.

## Fases previstas

1. Definición y diseño.
2. Clientes, contactos y planificación de visitas.
3. Ejecución y cierre de visitas.
4. Gestión de oportunidades.
5. Integración con el Portal de Cotizaciones.
6. Indicadores y administración.
7. Optimización e integraciones externas.

