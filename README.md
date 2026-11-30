# EquiManage Pro

Aplicación para gestionar equipos y solicitudes de préstamo. Incluye una API REST, una interfaz web, procesamiento en colas y una configuración local de observabilidad.

> El stack de Docker Compose incluido es para desarrollo. No representa un despliegue de producción.

## Tecnologías

- Node.js 24
- pnpm 12.23.0, fijado en los manifiestos del backend y frontend
- Backend: TypeScript, Express, Sequelize y PostgreSQL
- Colas: Redis y BullMQ
- Frontend: React, Vite, React Router, React Hook Form y Zod
- Pruebas: Vitest y Playwright
- Observabilidad local: OpenTelemetry Collector, Jaeger, Loki y Grafana

## Requisitos

- Node.js 24
- Corepack
- Docker Compose v2 para ejecutar PostgreSQL, Redis y el stack completo
- OpenSSL para generar secretos de desarrollo

Verificá la versión de pnpm desde `backend` o `frontend`:

```bash
corepack pnpm --version
```

Debe mostrar `12.23.0`, según el campo `packageManager` de cada `package.json`.

## Configuración de entorno

Hay tres plantillas con propósitos distintos:

- `.env.example`: valores que usa Docker Compose en la raíz.
- `backend/.env.example`: configuración del backend cuando se ejecuta como proceso local.
- `frontend/.env.example`: configuración de Vite y del puerto publicado por Docker.

Creá los archivos locales solo si todavía no existen. Estos comandos no reemplazan archivos existentes:

```bash
cp -n .env.example .env
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

Completá los valores requeridos en los archivos locales. `JWT_SECRET` y `JWT_EMAIL_SECRET` deben ser secretos diferentes. Podés generar cada uno con:

```bash
openssl rand -base64 32
```

No compartas esos valores ni los agregues al repositorio. Si cambiás las credenciales de PostgreSQL entre `.env` y `backend/.env`, mantenelas sincronizadas.

Para desarrollo local, configurá `DB_HOST=localhost` en `backend/.env`. Usá el puerto host elegido para PostgreSQL; por ejemplo, `5433` si ese es el puerto publicado por tu servicio local. Dentro de Docker, el backend usa el nombre del servicio y el puerto interno de PostgreSQL: `db:5432`.

El frontend solo necesita `VITE_API_URL`. No pongas secretos, credenciales de base de datos ni claves JWT en variables del frontend.

Las variables SMTP son opcionales para iniciar la API. Para enviar correos se necesita un proveedor SMTP y un worker de notificaciones en ejecución.

## Desarrollo local

Desde la raíz del repositorio, iniciá PostgreSQL y Redis:

```bash
docker compose up -d db redis
```

En una terminal, prepará e iniciá el backend:

```bash
cd backend
pnpm install --frozen-lockfile
pnpm run init-db
pnpm run dev
```

`init-db` está limitado a desarrollo. Sincroniza las tablas y carga los datos demo que falten. No lo uses en producción.

En otra terminal, prepará e iniciá el frontend:

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Abrí el frontend en [http://localhost:5173](http://localhost:5173). La API corre en [http://localhost:3000](http://localhost:3000).

Comprobá que el proceso de la API responde:

```bash
curl http://localhost:3000/api/health
```

Este endpoint indica que la API responde; no verifica por sí mismo la disponibilidad de PostgreSQL, Redis ni los workers.

### Reiniciar la base de desarrollo

`init-db:force` elimina y recrea las tablas. Usalo solo contra una base descartable de desarrollo:

```bash
cd backend
NODE_ENV=development pnpm run init-db:force
```

No ejecutes este comando contra datos que quieras conservar.

### Envío de correos y reportes

El servidor de API no inicia los workers. Para procesar notificaciones, abrí otra terminal desde `backend`, asegurate de que el proceso de desarrollo ya haya compilado `dist/` y ejecutá:

```bash
pnpm run worker
```

El worker requiere Redis y una configuración SMTP válida.

Para procesar reportes, ejecutá en otra terminal:

```bash
pnpm run reports:worker
```

Los workers no están declarados como servicios en el Compose actual.

## Ejecutar todo con Docker Compose

Desde la raíz, después de completar los archivos de entorno:

```bash
docker compose up --build
```

El Compose reúne frontend, backend de desarrollo, PostgreSQL, PostgreSQL de pruebas, Redis y servicios de observabilidad. Los workers de notificaciones y reportes deben iniciarse por separado.

Para detener los servicios:

```bash
docker compose down
```

Los datos de PostgreSQL y Redis usan volúmenes persistentes. `db-test` es una base separada para pruebas; las pruebas del backend pueden borrar y recrear sus tablas.

## Base de datos y migraciones

`pnpm run init-db` y `pnpm run init-db:force` son comandos de desarrollo. El segundo es destructivo.

El backend incluye migraciones de Umzug:

```bash
cd backend
pnpm run migrate:status
pnpm run migrate
```

La ejecución de migraciones de producción debe hacerse como una tarea controlada antes del despliegue. El Compose incluido no configura un proceso de migración de producción. No uses `init-db` para actualizar una base productiva.

## Pruebas y compilación

### Backend

Las pruebas requieren la base de pruebas PostgreSQL configurada en `backend/.env.test`. En Compose, `db-test` publica el puerto `5434` por defecto.

```bash
docker compose up -d db-test
cd backend
pnpm test
pnpm run build
```

El setup de pruebas usa `sequelize.sync({ force: true })`; apunta únicamente a la base descartable de pruebas. No ejecutes la suite si `DB_HOST`, `DB_PORT` o `DB_NAME` identifican una base con datos que quieras conservar.

### Frontend

```bash
cd frontend
pnpm test
pnpm run test:coverage
pnpm run build
```

Los E2E usan Playwright y mocks de API:

```bash
cd frontend
pnpm exec playwright install chromium
pnpm run test:e2e
```

Estos E2E validan recorridos del frontend con respuestas simuladas; no reemplazan pruebas de integración entre frontend y backend reales.

## Integración continua

Los workflows de GitHub Actions ejecutan:

- Backend: instalación congelada, compilación y pruebas con PostgreSQL de prueba.
- Frontend: instalación congelada, build, pruebas con cobertura y E2E con Playwright.

Los workflows fijan pnpm 12.23.0. Actualizá juntos los manifiestos, lockfiles, Dockerfiles y workflows cuando cambies la versión del package manager.

## Sesión y autenticación

El inicio de sesión establece una cookie `HttpOnly`; el navegador envía esa cookie con las solicitudes. El frontend conserva información del usuario para presentar la interfaz, pero el JWT no se guarda en `localStorage`.

El backend es la autoridad para autenticar y autorizar solicitudes. Las protecciones visuales del frontend no sustituyen los controles de autorización de la API.

Las cuentas creadas por los seeders son únicamente para desarrollo local. No uses sus credenciales ni datos demo en producción.

## Observabilidad local

La configuración de Compose incluye OpenTelemetry Collector, Jaeger, Loki y Grafana. Las interfaces locales se publican en:

- Grafana: [http://localhost:3001](http://localhost:3001)
- Jaeger: [http://localhost:16686](http://localhost:16686)

La presencia de estos servicios no significa que ya existan SLO, alertas de producción o monitoreo de negocio configurados.

## API principal

### Autenticación

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/confirmar/:token`
- `POST /api/auth/recuperar-contrasena`
- `POST /api/auth/restablecer-contrasena`

### Equipos

- `GET /api/equipos`

### Solicitudes

- `GET /api/solicitudes`
- `GET /api/solicitudes/:id`
- `POST /api/solicitudes`
- `PUT /api/solicitudes/:id`
- `PATCH /api/solicitudes/:id/cancelar`
- `PATCH /api/solicitudes/:id/aprobar`
- `PATCH /api/solicitudes/:id/rechazar`
- `PATCH /api/solicitudes/:id/devolver`
- `GET /api/solicitudes/:id/historial`
- `GET /api/solicitudes/dashboard/resumen`

El resumen del dashboard requiere rol `admin`. Los filtros disponibles para el listado se validan en el backend.

## Estructura

```text
backend/
  src/
    config/       Configuración y conexiones
    controllers/  Controladores HTTP
    middlewares/  Autenticación, validación y errores
    migrations/   Migraciones de base de datos
    models/       Modelos Sequelize
    queues/       Colas BullMQ
    repositories/ Consultas y persistencia
    routes/       Rutas Express
    schemas/      Validaciones Zod
    scripts/      Inicialización, migraciones y seeders
    services/     Reglas de aplicación
    workers/      Procesamiento asíncrono
  tests/

frontend/
  e2e/            Pruebas Playwright
  src/
    api/          Clientes de API
    components/   Páginas y componentes React
    context/      Estado de sesión
    routes/       Rutas públicas y protegidas
    schemas/      Validaciones de formularios
    test/         Configuración y mocks

.github/workflows/
  backend-ci.yml
  frontend-ci.yml
```

## Reglas para configuración y datos

- No versionar `.env` locales ni compartir secretos en issues, logs o chat.
- Mantener en `.env.example` únicamente valores de ejemplo y nombres de variables.
- Usar credenciales sintéticas en `.env.test`; ese archivo está versionado.
- Mantener la base de pruebas separada de las bases de desarrollo y producción.
- No ejecutar comandos `--force` fuera de una base descartable.