# Frontend — EquiManage Pro

Aplicación web para gestionar solicitudes de préstamo de equipos. Está construida con React, TypeScript y Vite, y se comunica con la API REST del backend.

## Tecnologías

- Node.js 24
- pnpm 12.23.0
- React 19 y TypeScript
- Vite
- React Router
- Axios
- React Hook Form y Zod
- Vitest y Testing Library
- Playwright para pruebas E2E
- Storybook para componentes

## Requisitos

- Node.js 24 y Corepack
- pnpm 12.23.0
- Backend disponible en `http://localhost:3000` para probar la aplicación completa

Verificá la versión de pnpm:

```bash
corepack pnpm --version
```

## Configuración local

Desde la raíz del repositorio, copiá la plantilla solo si `frontend/.env` todavía no existe:

```bash
cp -n frontend/.env.example frontend/.env
```

La configuración habitual es:

```env
VITE_API_URL=http://localhost:3000/api
FRONTEND_PORT=5173
```

- `VITE_API_URL` es la URL de la API que usa el navegador.
- `FRONTEND_PORT` es el puerto publicado por Docker Compose; no cambia el puerto de Vite cuando lo iniciás directamente.
- Las variables `VITE_*` se incorporan al bundle del frontend. No pongas secretos, contraseñas, tokens privados ni credenciales de base de datos en ellas.

El backend debe permitir el origen del frontend en `CORS_ORIGIN`, normalmente `http://localhost:5173`.

## Desarrollo local

Desde `frontend/`:

```bash
pnpm install --frozen-lockfile
pnpm run dev
```

Abrí `http://localhost:5173`.

Para compilar y revisar los tipos:

```bash
pnpm run build
pnpm run type-check
```

Para servir localmente el build de producción:

```bash
pnpm run preview
```

## Conexión y sesión

El cliente HTTP usa `VITE_API_URL` como URL base y envía credenciales con las solicitudes. El backend establece la sesión mediante una cookie `HttpOnly`; el frontend no necesita almacenar el JWT ni puede leer esa cookie desde JavaScript.

Si las solicitudes al backend fallan por CORS, verificá que:

1. El backend esté disponible en la URL indicada por `VITE_API_URL`.
2. `CORS_ORIGIN` del backend coincida con el origen del frontend.
3. El navegador esté usando el origen esperado, incluyendo protocolo, host y puerto.

## Funcionalidades y rutas

| Ruta | Funcionalidad | Acceso |
| --- | --- | --- |
| `/login` | Inicio de sesión | Pública |
| `/registro` | Registro | Pública |
| `/confirmar/:token` | Confirmación de cuenta | Pública |
| `/confirmar-cambio-email/:token` | Confirmación de cambio de correo | Pública |
| `/recuperar-contrasena` | Solicitud de recuperación | Pública |
| `/restablecer-contrasena` | Restablecimiento de contraseña | Pública |
| `/solicitudes` | Listado y filtros de solicitudes | Requiere sesión |
| `/solicitudes/nueva` | Crear solicitud | Requiere sesión |
| `/solicitudes/:id` | Ver detalle e historial | Requiere sesión |
| `/solicitudes/:id/editar` | Editar solicitud | Requiere sesión |
| `/perfil` | Ver y editar perfil | Requiere sesión |
| `/resumen` | Resumen administrativo | Rol `admin` |

La interfaz adapta las acciones disponibles al rol y al estado de cada solicitud. El backend sigue siendo responsable de validar cada operación y autorización.

## Pruebas

### Pruebas unitarias y de componentes

```bash
pnpm test
```

Modo interactivo:

```bash
pnpm run test:watch
```

Interfaz de Vitest:

```bash
pnpm run test:ui
```

Cobertura:

```bash
pnpm run test:coverage
```

### Pruebas E2E

Instalá Chromium de Playwright:

```bash
pnpm exec playwright install chromium
```

Ejecutá las pruebas:

```bash
pnpm run test:e2e
```

Para abrir el modo interactivo:

```bash
pnpm run test:e2e:ui
```

Para consultar el último reporte:

```bash
pnpm run test:e2e:report
```

Las pruebas E2E actuales usan mocks para las respuestas de API. Verifican recorridos del frontend, pero no sustituyen pruebas de integración con el backend real.

## Storybook

Iniciá Storybook:

```bash
pnpm run storybook
```

Generá su build estático:

```bash
pnpm run build-storybook
```

## Docker Compose

La configuración completa se ejecuta desde la raíz del repositorio, donde Compose lee el `.env` raíz:

```bash
docker compose up --build
```

El contenedor frontend sirve el build mediante Nginx en el puerto `80` del contenedor. `FRONTEND_PORT` determina el puerto publicado en tu computadora; por defecto, `5173`.

`VITE_API_URL` se incorpora al bundle durante el build. Si cambiás esa variable, reconstruí el servicio:

```bash
docker compose build frontend
docker compose up -d frontend
```

Para detener los servicios:

```bash
docker compose down
```

## Integración continua

El workflow del frontend instala dependencias con `pnpm install --frozen-lockfile` y ejecuta build, pruebas con cobertura y pruebas E2E con Playwright.

Mantené sincronizadas la versión de pnpm fijada en `package.json`, los workflows y el lockfile cuando actualices el package manager.

## Estructura

```text
src/
  api/          Clientes HTTP y funciones por recurso
  components/   Layout, páginas y componentes reutilizables
  context/      Estado de sesión
  routes/       Protección y redirección de rutas
  schemas/      Esquemas de validación
  styles/       Estilos globales y tokens
  test/         Configuración, utilidades y mocks de pruebas
  types/        Tipos compartidos del frontend
e2e/             Pruebas Playwright
```

## Seguridad

- No incluyas secretos en variables `VITE_*`; forman parte del código que recibe el navegador.
- No confíes en las restricciones visuales de rutas para proteger datos. La API debe verificar sesión y permisos.
- No guardes tokens privados ni credenciales de base de datos en el almacenamiento del navegador.
- Usá HTTPS y una configuración de cookies adecuada al dominio en despliegues reales.