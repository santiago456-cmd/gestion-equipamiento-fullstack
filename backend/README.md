# Backend — EquiManage Pro

API REST para gestionar usuarios, equipos y solicitudes de préstamo. Está construida con Node.js, TypeScript, Express y Sequelize. Usa PostgreSQL para la persistencia y Redis con BullMQ para tareas asíncronas.

> Docker Compose está configurado para desarrollo local. La configuración actual no constituye por sí sola un despliegue listo para producción.

## Tecnologías

- Node.js 24
- pnpm 12.23.0
- TypeScript 7
- Express 5
- Sequelize 6
- PostgreSQL 16
- Redis 7 y BullMQ
- Zod para validar configuración y datos
- Vitest y Supertest para pruebas
- Umzug para migraciones
- OpenTelemetry para instrumentación

## Requisitos

- Node.js 24 y Corepack
- pnpm 12.23.0
- Docker Compose v2 si vas a usar PostgreSQL o Redis del proyecto
- OpenSSL para generar secretos locales

Verificá la versión de pnpm:

```bash
corepack pnpm --version
```

## Configuración local

El backend puede ejecutarse directamente en tu computadora o dentro de Docker. La dirección y el puerto de PostgreSQL dependen de dónde se ejecuta el proceso:

| Proceso | Host PostgreSQL | Puerto PostgreSQL |
| --- | --- | ---: |
| Backend ejecutado directamente en tu computadora | `localhost` | `5433` |
| Backend dentro de Docker Compose | `db` | `5432` |
| Suite de pruebas ejecutada localmente | `localhost` | `5434` |
| Pruebas en GitHub Actions | `localhost` | `5432` |

Los puertos `5433` y `5434` se publican en la máquina anfitriona y se mapean al puerto `5432` de sus respectivos contenedores. Esto permite usar PostgreSQL local en `5432` sin conflicto.

### Crear los archivos de entorno

Desde la raíz del repositorio, copiá las plantillas solo si los archivos locales todavía no existen:

```bash
cp -n .env.example .env
cp -n backend/.env.example backend/.env
```

- El archivo `.env` de la raíz configura servicios de Docker Compose, incluidas las credenciales y los puertos publicados.
- `backend/.env` configura el backend cuando lo ejecutás directamente en tu computadora.
- Al ejecutar el backend dentro de Compose, el servicio reemplaza `DB_HOST`, `DB_PORT` y `REDIS_HOST` para usar los nombres y puertos internos de la red Docker.

Completá `JWT_SECRET` y `JWT_EMAIL_SECRET` en `backend/.env` con valores distintos. Las credenciales `DB_USER`, `DB_PASSWORD` y `DB_NAME` deben coincidir entre `.env` y `backend/.env`.

Podés generar secretos locales con:

```bash
openssl rand -base64 32
```

No compartas secretos ni agregues archivos `.env` locales al repositorio. Los archivos `.env.example` contienen valores de ejemplo y no deben usarse como credenciales de producción.

### Variables principales

| Variable | Uso |
| --- | --- |
| `NODE_ENV` | Entorno: `development`, `test` o `production`. |
| `PORT` | Puerto HTTP de la API; normalmente `3000`. |
| `CORS_ORIGIN` | Origen permitido para el frontend; por ejemplo, `http://localhost:5173`. |
| `JWT_SECRET` | Secreto para tokens de autenticación. |
| `JWT_EMAIL_SECRET` | Secreto independiente para tokens relacionados con correo. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión a PostgreSQL. |
| `REDIS_HOST`, `REDIS_PORT` | Conexión a Redis. |
| `AUTH_RATE_LIMIT_MAX`, `API_RATE_LIMIT_MAX` | Límites de solicitudes para rutas de autenticación y API. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Configuración de envío de correo. |
| `LOG_LEVEL` | Nivel de logging, si está configurado. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Endpoint del colector OpenTelemetry. |

SMTP puede quedar sin configurar para iniciar la API, pero las funciones que envían correos necesitan credenciales válidas y el worker de notificaciones en ejecución.

## Desarrollo local

Iniciá PostgreSQL y Redis desde la raíz del repositorio:

```bash
docker compose up -d db redis
```

El PostgreSQL de desarrollo se publica en el puerto `5433` de la máquina y escucha internamente en el puerto `5432` del contenedor.

Desde `backend/`, instalá las dependencias, aplicá las migraciones, inicializá los datos de demostración y ejecutá la API:

```bash
pnpm install --frozen-lockfile
pnpm run migrate
pnpm run init-db
pnpm run migrate:status
pnpm run build
pnpm run dev
```

La API queda disponible en `http://localhost:3000`.

Verificá que responda:

```bash
curl http://localhost:3000/api/health
```

El endpoint `/api/health` confirma que responde la API; por sí solo no comprueba la disponibilidad de PostgreSQL, Redis ni los workers.

Para ejecutar el frontend localmente, consultá `frontend/README.md`. Normalmente queda disponible en `http://localhost:5173`.

## Base de datos

### Migraciones

El backend usa Umzug para administrar los cambios de esquema. Aplicá las migraciones pendientes antes de iniciar la aplicación contra una base nueva:

```bash
pnpm run migrate
```

Consultá el estado de las migraciones:

```bash
pnpm run migrate:status
```

El comando siguiente revierte la última migración aplicada:

```bash
pnpm run migrate:down
```

Revisá la migración antes de revertirla: su operación `down` puede quitar estructuras o datos creados por esa migración.

En producción, ejecutá las migraciones como una tarea controlada antes de desplegar la versión que las necesita. No uses `init-db` ni `init-db:force` para actualizar esquemas productivos.

### Datos de demostración

`pnpm run init-db` está limitado a `NODE_ENV=development`. Sincroniza los modelos y ejecuta seeders idempotentes para agregar los datos de demostración que falten.

```bash
pnpm run init-db
```

El comando destructivo `init-db:force` elimina y vuelve a crear tablas. Usalo únicamente contra una base descartable de desarrollo:

```bash
NODE_ENV=development pnpm run init-db:force
```

## Pruebas y compilación

Las pruebas usan la configuración de `backend/.env.test` y una base PostgreSQL separada. No apuntes ese archivo a una base con datos que quieras conservar.

Desde la raíz del repositorio, iniciá la base de pruebas:

```bash
docker compose up -d db-test
```

`db-test` publica el puerto `5434` en la máquina y escucha en el puerto `5432` dentro del contenedor.

Luego, desde `backend/`:

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm run test:coverage
pnpm run build
```

También podés ejecutar Vitest en modo interactivo:

```bash
pnpm run test:watch
```

Antes de correr las pruebas, el setup verifica que `NODE_ENV=test`, que la base se llame `test_db` y que el host esté permitido. Después revierte las migraciones y vuelve a aplicarlas con Umzug. La preparación del esquema es destructiva para esa base de pruebas.

## Workers y tareas asíncronas

La API no inicia automáticamente los workers de correo ni de reportes. Con PostgreSQL y Redis disponibles, ejecutá cada worker desde `backend/` en una terminal separada.

Worker de notificaciones:

```bash
pnpm run worker
```

Worker de reportes:

```bash
pnpm run reports:worker
```

Los workers en modo desarrollo pueden requerir que `dist/` esté compilado. Para compilar y ejecutar el worker de notificaciones compilado:

```bash
pnpm run build
pnpm run worker:start
```

El worker de notificaciones necesita una configuración SMTP válida. En el Compose actual, los workers no están declarados como servicios separados.

Para encolar un reporte manualmente:

```bash
pnpm run reports:trigger
```

## Observabilidad local

El Compose del proyecto incluye servicios para recolectar y consultar telemetría. Cuando estén iniciados, sus interfaces y endpoints locales son:

| Servicio | Dirección |
| --- | --- |
| Jaeger | `http://localhost:16686` |
| Grafana | `http://localhost:3001` |
| Loki | `http://localhost:3100` |
| OTLP HTTP Collector | `http://localhost:4318` |
| OTLP gRPC Collector | Puerto `4317` |

El backend en Docker usa el endpoint interno `http://otel-collector:4318`. Un backend ejecutado directamente en la máquina puede usar `http://localhost:4318`.

La disponibilidad de estos servicios no implica que todas las métricas, dashboards o alertas estén configurados para cada entorno.

## API principal

Todas las rutas usan el prefijo `/api`.

### Autenticación

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/confirmar/:token`
- `POST /api/auth/recuperar-contrasena`
- `POST /api/auth/restablecer-contrasena`

La sesión se administra mediante una cookie `HttpOnly`. El navegador debe enviar credenciales y el origen del frontend debe coincidir con `CORS_ORIGIN`.

### Equipos

- `GET /api/equipos`

### Usuarios

- `GET /api/usuarios`
- Las demás rutas de usuarios requieren autenticación y autorización según el rol.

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

El resumen del dashboard requiere rol `admin`. La API valida autenticación, autorización, parámetros y datos de entrada en el servidor. Las validaciones del frontend no reemplazan esos controles.

## Ejecutar con Docker Compose

La configuración de Compose se administra desde la raíz del repositorio. Para iniciar los servicios definidos:

```bash
docker compose up --build -d
```

Compose configura el backend para conectarse a PostgreSQL mediante `db:5432` y a Redis mediante `redis:6379`. Esos son los nombres y puertos internos de la red Docker; no son los puertos publicados en tu computadora.

Compose no aplica las migraciones ni carga los datos de demostración automáticamente. Después de iniciar los servicios, ejecutá:

```bash
docker compose exec backend pnpm run migrate
docker compose exec backend pnpm run init-db
docker compose exec backend pnpm run migrate:status
```

Comprobá la API desde la máquina anfitriona:

```bash
curl http://localhost:3000/api/health
```

Para construir las imágenes de desarrollo del backend y frontend:

```bash
docker compose build backend frontend
```

Para construir también el target de producción del backend:

```bash
docker build \
  --file backend/Dockerfile \
  --target prod \
  --tag equimanage-backend:stage0-prod \
  backend
```

La configuración Compose actual está orientada al desarrollo local. Construir una imagen de producción no configura por sí solo un despliegue productivo.

Para detener los servicios:

```bash
docker compose down
```

La base de desarrollo y Redis usan volúmenes persistentes. `db-test` no usa un volumen persistente. Evitá `docker compose down -v` si necesitás conservar los datos de los volúmenes.