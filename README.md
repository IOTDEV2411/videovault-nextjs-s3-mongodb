# VideoVault — Plataforma de Vídeos con Next.js 16 + RustFS S3 + MongoDB

[![pipeline status](https://gitlab.codecrypto.academy/simeonvega24/1.3.90-videos/badges/main/pipeline.svg)](https://gitlab.codecrypto.academy/simeonvega24/1.3.90-videos/-/pipelines)
[![coverage report](https://gitlab.codecrypto.academy/simeonvega24/1.3.90-videos/badges/main/coverage.svg)](https://gitlab.codecrypto.academy/simeonvega24/1.3.90-videos/-/graphs/main/charts)

Plataforma full-stack de **gestión y reproducción de vídeos** donde los binarios se suben directamente desde el navegador a almacenamiento compatible con S3 (**RustFS 1.0.7**) mediante **URLs prefirmadas temporales**, mientras los metadatos, usuarios, búsquedas y estadísticas agregadas viven en **MongoDB** (driver nativo).

## Qué hace VideoVault

- **Subida directa navegador → RustFS S3** mediante asistente stepper de 3 pasos (`1 Archivo` → `2 Metadatos` → `3 Subida`), con validación de MIME/tamaño (`<= 500 MB`), barra de progreso real con `XMLHttpRequest` (`xhr.upload.onprogress`), cancelación (`xhr.abort()`) y confirmación en servidor tras verificar el objeto real con `HeadObject`.
- **Reproducción HTML5 con *seeking* (`206 Partial Content`)**: el reproductor `<video controls>` reproduce directamente contra URLs prefirmadas `GET` temporales (`300 s`, `Cache-Control: no-store`) y permite renovar el enlace.
- **Autenticación clásica con endurecimiento de seguridad**: registro/login con `bcryptjs` (contraseña mínima de 8 caracteres) y sesión JWT `HS256` (`jose`) en cookie **`HttpOnly`** (`SameSite=Lax`, `Secure` derivado de `APP_URL`, cero tokens en `localStorage`), protegida con `proxy.ts` (Next.js 16) y defensa en profundidad en cada Route Handler.
- **Búsqueda y metadatos flexibles**: texto libre (`q` con `escapeRegex`), etiquetas normalizadas (`tags`), pares clave-valor libres (`kv: Array<{ key, value }>` filtrados con `$elemMatch`) y paginación acotada.
- **Control *owner-only* y dashboard por agregación**: edición inline (`PATCH`) y eliminación con confirmación inline (`DELETE`, comprobando propiedad antes de borrar en S3 y luego en MongoDB), además de `/dashboard` alimentado por un pipeline MongoDB `$match` + `$facet` + `$group`.

## Arquitectura

```mermaid
flowchart LR
  Browser["Navegador (UI oscura VideoVault)"]
  Proxy["proxy.ts (Next.js 16 Node.js)"]
  API["Next.js 16 API Routes"]
  Mongo["MongoDB (BD: videovault)"]
  RustFS["RustFS 1.0.7 S3 (:9000 API / :9001 Consola)"]

  Browser -- "1. Auth / Presign / Metadatos / Play" --> Proxy
  Proxy -- "Sin sesion en /subir o /dashboard -> 307 /login?next=..." --> Browser
  Proxy --> API
  API -- "2. HeadBucket / CreateBucket / PutBucketCors + Firma PUT/GET" --> RustFS
  Browser -- "3. PUT binario directo (XHR + progreso real)" --> RustFS
  API -- "4. HeadObject real (404 si falta) + CRUD / $facet $group" --> Mongo
  API -- "4. HeadObject / DeleteObject (owner-first)" --> RustFS
  Browser -- "5. GET Range: bytes=0-31 -> 206 Partial Content (<video>)" --> RustFS
```

## Stack y versiones verificadas

| Capa | Tecnología y versión exacta |
|---|---|
| Framework y UI | `next@16.5.3` (App Router + `proxy.ts`), `react@19.3.1`, `react-dom@19.3.1`, `tailwindcss@4.3.3` (`@tailwindcss/turbopack@4.3.3`, sin Google Fonts externas) |
| Lenguaje y calidad | `typescript@5.9.3`, `eslint@10.17.0`, `eslint-config-next@16.5.3`, `zod@4.6.7` |
| Autenticación | `bcryptjs@3.0.3` (tipos propios), `jose@6.3.1` (`HS256` en cookie `HttpOnly`) |
| Storage S3 | `@aws-sdk/client-s3@3.1199.0`, `@aws-sdk/s3-request-presigner@3.1199.0`, Docker `rustfs/rustfs:1.0.7` |
| Base de datos | `mongodb@7.10.1` (driver nativo, BD `videovault`) |
| Testing y CI | `vitest@4.1.12`, `@vitest/coverage-v8@4.1.12`, `mongodb-memory-server@12.1.0`, GitLab CI `tags: [cloudrun]` |

## Estructura del proyecto

```text
1.3.90-videos/
├── proxy.ts                       # Protección de rutas /subir, /dashboard, /login, /register
├── app/
│   ├── layout.tsx, globals.css, not-found.tsx
│   ├── page.tsx                   # Landing pública (force-dynamic, Vídeos recientes)
│   ├── buscar/page.tsx            # Catálogo con búsqueda q, tag, kvKey/kvValue y paginación
│   ├── login/page.tsx, register/page.tsx
│   ├── subir/page.tsx             # Stepper 3 pasos + subida directa XHR
│   ├── dashboard/page.tsx         # Panel personal con agregación $group
│   ├── videos/[id]/{page,loading}.tsx
│   └── api/                       # health, auth/*, videos/presign-upload, videos/*, dashboard
├── components/                    # Navbar, VideoCard, AuthForm, SearchCatalog, UploadStepper,
│                                  # VideoPlayer, VideoDetailActions, DashboardClient
├── context/AuthContext.tsx        # Estado global sincronizado con GET /api/auth/me
├── lib/
│   ├── types.ts, env.ts, http.ts, validation.ts, format.ts, mongodb.ts
│   ├── auth/{password,jwt,session,request}.ts
│   ├── storage/{types,keys,s3,index}.ts
│   └── db/{common,indexes,users,videos,dashboard}.ts
├── scripts/
│   ├── e2e-rustfs.mjs             # E2E real contra next start + MongoDB + RustFS 1.0.7
│   └── benchmark-search.mjs       # Benchmark determinista en 2 pasadas (IXSCAN vs COLLSCAN)
├── tests/                         # helpers/, unit/ (8 suites), integration/ (2 suites)
├── docs/                          # adr/ (4 ADRs), benchmarks.md, uso-de-ia.md
├── compose.yaml                   # Servicio aislado videovault-rustfs (rustfs/rustfs:1.0.7)
├── .env.example                   # Plantilla de variables sin secretos
└── .gitlab-ci.yml                 # Pipeline shell sin Docker (tags: [cloudrun])
```

## Instalación y variables de entorno

### Requisitos previos
- Node.js `>= 20.19.0` (verificado en `v24.18.0`) y `npm` (`11.x`).
- MongoDB local escuchando en `127.0.0.1:27017` (en Windows: servicio `MongoDB`).
- Docker + Docker Compose para levantar `videovault-rustfs` en local.

### 1. Instalar dependencias

```bash
npm install
```

### 2. Arrancar RustFS aislado (`compose.yaml`)

> **Aclaración importante sobre puertos de RustFS (`1.0.7`):** el borrador inicial del curso indicaba `RUSTFS_ENDPOINT=http://localhost:9001`, pero la imagen oficial `rustfs/rustfs:1.0.7` expone nativamente la **API S3 en el puerto `9000`** (`http://127.0.0.1:9000/health/ready`) y la **Consola web en el puerto `9001`**. VideoVault usa los puertos nativos (`9000` S3 / `9001` consola) con un servicio y volumen propios (`videovault-rustfs` y `videovault_rustfs_data`). Ver [ADR-0001](docs/adr/0001-urls-prefirmadas-rustfs-y-cors.md).

```bash
docker compose up -d
docker ps --filter "name=videovault-rustfs"
```

Verifica que RustFS responde listo:

```powershell
curl.exe -sS -i http://127.0.0.1:9000/health/ready
```

### 3. Variables de entorno (`.env.example`)

Consulta [`.env.example`](.env.example). Todas las variables se validan de forma *lazy* con Zod v4 en `lib/env.ts`:

| Variable | Descripción | Ejemplo |
|---|---|---|
| `MONGODB_URI` | URI `mongodb://` o `mongodb+srv://` (usar `127.0.0.1` en Node 24 para evitar fallback IPv6) | `mongodb://127.0.0.1:27017` |
| `MONGODB_DB` | Nombre de la base de datos | `videovault` |
| `APP_URL` | URL pública base (controla redirecciones y flag `Secure` de la cookie) | `http://127.0.0.1:3000` |
| `RUSTFS_ENDPOINT` | Endpoint HTTP de la API S3 de RustFS (`:9000`) | `http://127.0.0.1:9000` |
| `RUSTFS_REGION` | Región S3 | `us-east-1` |
| `RUSTFS_ACCESS_KEY` | Access Key S3 (solo servidor) | `rustfsadmin` |
| `RUSTFS_SECRET_KEY` | Secret Key S3 (solo servidor) | `rustfsadmin` |
| `RUSTFS_BUCKET` | Nombre del bucket S3 (se crea + CORS automáticamente) | `videos` |
| `JWT_SECRET` | Secreto HS256 obligatorio (**mínimo 32 caracteres**) | *(generar aleatorio)* |

## Despliegue local verificable

> **Aviso de entorno:** `npm run start` (`next start`) **NO carga variables automáticamente** si no existe un archivo `.env.local` en la raíz del proyecto. Puedes elegir cualquiera de estas dos opciones:
> 1. **Opción 1 (archivo local ignorado por Git):** copia `.env.example` a `.env.local` y sustituye `JWT_SECRET` por un secreto aleatorio de al menos 32 caracteres (`.env.local` está excluido en `.gitignore` y nunca debe commitearse).
> 2. **Opción 2 (variables explícitas en la consola, sin crear `.env.local`):** exporta las variables en el proceso que ejecuta `npm run start` como se muestra abajo.

### Compilación y arranque en producción local (PowerShell — Windows)

```powershell
docker compose up -d
npm run build

$env:MONGODB_URI = "mongodb://127.0.0.1:27017"
$env:MONGODB_DB = "videovault"
$env:APP_URL = "http://127.0.0.1:3000"
$env:RUSTFS_ENDPOINT = "http://127.0.0.1:9000"
$env:RUSTFS_REGION = "us-east-1"
$env:RUSTFS_ACCESS_KEY = "rustfsadmin"
$env:RUSTFS_SECRET_KEY = "rustfsadmin"
$env:RUSTFS_BUCKET = "videos"
$env:JWT_SECRET = -join ((1..32) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) })

npx next start -H 127.0.0.1 -p 3000
```

### Compilación y arranque en producción local (Bash — Linux/macOS)

```bash
docker compose up -d
npm run build

MONGODB_URI="mongodb://127.0.0.1:27017" \
MONGODB_DB="videovault" \
APP_URL="http://127.0.0.1:3000" \
RUSTFS_ENDPOINT="http://127.0.0.1:9000" \
RUSTFS_REGION="us-east-1" \
RUSTFS_ACCESS_KEY="rustfsadmin" \
RUSTFS_SECRET_KEY="rustfsadmin" \
RUSTFS_BUCKET="videos" \
JWT_SECRET="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')" \
npx next start -H 127.0.0.1 -p 3000
```

### Comprobación de arranque (en otra terminal)

```powershell
curl.exe -sS -i http://127.0.0.1:3000/api/health
```

Respuesta esperada: `HTTP/1.1 200 OK` con `{"status":"ok","checks":{"mongodb":"ok","storage":"ok"},...}`.

El despliegue público queda aplazado intencionadamente en esta entrega.

## Pantallas y Endpoints API

### Pantallas (App Router)
| Ruta | Acceso | Descripción |
|---|---|---|
| `/` | Público | Landing VideoVault con hero, 4 características y `Vídeos recientes` dinámicos (`force-dynamic`) |
| `/buscar` | Público | Búsqueda libre (`q`), filtro por etiqueta (`tag`), filtro `kvKey`+`kvValue` y paginación |
| `/videos/[id]` | Público | Reproductor `<video>` HTML5 con URL prefirmada + ficha de metadatos; edición y borrado inline solo propietario |
| `/login` y `/register` | Público | Formularios controlados React 19 (conservan inputs ante error) con redirección segura `?next=` |
| `/subir` | JWT (`proxy.ts`) | Stepper de 3 pasos con subida directa `PUT` por `XMLHttpRequest`, progreso real y cancelación |
| `/dashboard` | JWT (`proxy.ts`) | Métricas `$group` (`Vídeos subidos`, `Espacio ocupado`, `Etiquetas principales`) y gestión de vídeos propios |

### Endpoints API
| Método y ruta | Auth | Respuestas clave |
|---|---|---|
| `GET /api/health` | Público | `200` (MongoDB + RustFS OK) / `503` degradado sin filtrar credenciales |
| `POST /api/auth/register` | Público | `201 { user }` + cookie `HttpOnly` / `400` validación / `409 EMAIL_ALREADY_EXISTS` |
| `POST /api/auth/login` | Público | `200 { user }` + cookie `HttpOnly` / `401 INVALID_CREDENTIALS` |
| `POST /api/auth/logout` | Público | `200 { ok: true }` limpiando `videovault_session` (`Max-Age=0`) |
| `GET /api/auth/me` | Público | Siempre `200 { authenticated: boolean, user }` (cero `401` ruidosos) |
| `POST /api/videos/presign-upload` | JWT | `201 { uploadUrl, s3Key, contentType, expiresInSeconds, maxSizeBytes }` (crea bucket + `PutBucketCors`) |
| `GET /api/videos` | Público (`scope=mine`: JWT) | `200 { items, total, page, limit, totalPages }` / `401` si `scope=mine` anónimo |
| `POST /api/videos` | JWT | `201 { video }` tras `isOwnedVideoKey` (`403`) + `HeadObject` (`404` si falta), imponiendo tamaño real de S3 |
| `GET /api/videos/[id]` | Público | `200 { video }` / `400` ID malformado / `404 VIDEO_NOT_FOUND` |
| `PATCH /api/videos/[id]` | JWT (owner-only) | `200 { video }` / `401` / `403 FORBIDDEN` / `404 VIDEO_NOT_FOUND` |
| `DELETE /api/videos/[id]` | JWT (owner-only) | Comprueba propiedad (`403`) y existencia (`404`) antes de `deleteObject` en S3 y borrado en MongoDB → `200 { ok: true, id }` |
| `GET /api/videos/[id]/play` | Público | `200 { playUrl, expiresInSeconds, contentType, sizeBytes }` con `Cache-Control: no-store` |
| `GET /api/dashboard` | JWT | `200 DashboardStatsDto` (`$match` + `$facet` + `$group`) con `Cache-Control: no-store` |

## Ejemplo de uso y verificación con `curl.exe`

```powershell
# 1. Salud del stack (MongoDB + RustFS)
curl.exe -sS -i http://127.0.0.1:3000/api/health

# 2. Sesión anónima (200 sin error en consola) y redirección de proxy.ts en ruta privada (307)
curl.exe -sS http://127.0.0.1:3000/api/auth/me
curl.exe -sS -i http://127.0.0.1:3000/subir

# 3. Casos de error explícitos (400 ID malformado, 404 inexistente, 401 dashboard anónimo)
curl.exe -sS -i http://127.0.0.1:3000/api/videos/id-invalido
curl.exe -sS -i http://127.0.0.1:3000/api/videos/507f1f77bcf86cd799439099
curl.exe -sS -i http://127.0.0.1:3000/api/dashboard

# 4. Registro guardando la cookie HttpOnly (y comprobación de duplicado 409)
'{"name":"Demo VideoVault","email":"demo@videovault.local","password":"Password123"}' | curl.exe -sS -i -c cookies.txt -H "Content-Type: application/json" -d "@-" http://127.0.0.1:3000/api/auth/register

# 5. Solicitud de URL prefirmada PUT (requiere cookie)
'{"filename":"clip.mp4","contentType":"video/mp4","sizeBytes":4096}' | curl.exe -sS -i -b cookies.txt -H "Content-Type: application/json" -d "@-" http://127.0.0.1:3000/api/videos/presign-upload

# 6. Catálogo y búsqueda combinada
curl.exe -sS "http://127.0.0.1:3000/api/videos?q=demo&tag=rustfs&kvKey=proyecto&kvValue=videovault"
```

### Scripts automatizados de verificación y benchmark en local
- **E2E real completo (levanta `next start`, prueba `PutBucketCors`, `OPTIONS`, `PUT` MP4 `4 KB` directo a RustFS, `HeadObject`, `GET /`, `Range: bytes=0-31` → `206 Partial Content`, `/api/dashboard`, `DELETE` + `HeadObject` `404` y limpia la BD temporal `videovault_smoke`):**
  ```powershell
  node scripts/e2e-rustfs.mjs
  ```
- **Benchmark determinista de MongoDB (2 pasadas, `N = 200, 1000, 3000` con `explain("executionStats")`):**
  ```powershell
  node scripts/benchmark-search.mjs
  ```

## Tests, cobertura, mutación y CI (`cloudrun`)

```bash
npm run lint
npm run typecheck
npm run test
npm run test:coverage
npm run build
```

- **Suite automatizada (`npm run test:coverage`):** `10/10` archivos, **`60/60` tests en verde** (unitarios + integración con `mongodb-memory-server@12.1.0` e `InMemoryStorageService`, sin dependencia de Docker):
  - **Statements:** `88.77%` (`601/677`)
  - **Branches:** `80.81%` (`358/443`)
  - **Functions:** `93.22%` (`110/118`)
  - **Lines:** **`89.15%`** (`600/673`)
  - Destacados por módulo: `lib/db/*` `96.06%`, `proxy.ts` `95.45%`, `lib/auth/*` `92.72%`, `lib/*` `91.17%`, `app/api/videos/[id]/route.ts` `100%`, `app/api/dashboard/route.ts` `100%`.
- **Prueba de mutación manual (`3/3` cazadas):** se inyectaron y revirtieron byte a byte (verificado por SHA-256) 3 fallos críticos — omisión del owner check previo a `deleteObject` (`1/60` fallo), desactivación de `escapeRegex` (`1/60` fallo) y apertura de `//` en `sanitizeNextPath` (`2/60` fallos).
- **CI GitLab ([`.gitlab-ci.yml`](.gitlab-ci.yml)):** configurado para el runner shell **`tags: [cloudrun]`** (sin Docker), con caché de `.npm/` y `MONGOMS_DOWNLOAD_DIR` (`$CI_PROJECT_DIR/.cache/mongodb-binaries`), ejecutando `npm ci`, `lint`, `typecheck`, `test:coverage` (reportando `Lines` y `coverage/cobertura-coverage.xml`) y `npm run build`.

## Decisiones técnicas y documentación

- **Trade-offs principales:**
  1. **URLs prefirmadas directas + `HeadObject` vs proxy en Next.js:** evita pasar cientos de MB por Node.js y garantiza veracidad de `sizeBytes` y `contentType` reales en S3; a cambio, las subidas interrumpidas antes de `POST /api/videos` pueden dejar objetos temporales en RustFS (ver [ADR-0001](docs/adr/0001-urls-prefirmadas-rustfs-y-cors.md)).
  2. **`kv` como array indexado + `escapeRegex` vs mapa dinámico / motor de búsqueda:** impide inyección `.`/`$` y logra `IXSCAN` constante (`~1.6–2.6 ms` en `N = 3000`) en filtros de usuario, etiqueta, `kv` y dashboard `$facet`, asumiendo `COLLSCAN` lineal (`~21.5–32.3 ms` en `N = 3000`) en la búsqueda libre `q` por subcadena (ver [ADR-0002](docs/adr/0002-modelo-kv-array-escape-regex-e-indices.md) y [docs/benchmarks.md](docs/benchmarks.md)).
  3. **Cookie `HttpOnly` + `proxy.ts` + defensa en profundidad:** protege contra XSS y open redirects siguiendo el contrato nativo de Next.js `16.5.3` (ver [ADR-0003](docs/adr/0003-auth-jwt-cookie-httponly-y-proxy-next16.md)).
  4. **Cero Google Fonts externas + `StorageService` inyectable:** evita errores `@import` en Turbopack y permite CI 100 % autónoma sin Docker complementada con E2E real en local (ver [ADR-0004](docs/adr/0004-sin-fuentes-externas-mocks-s3-y-ci-sin-docker.md)).

### Documentos de referencia en el repositorio
- **ADRs:** [0001 — URLs prefirmadas, RustFS y CORS](docs/adr/0001-urls-prefirmadas-rustfs-y-cors.md) · [0002 — Modelo `kv`, `escapeRegex` e índices](docs/adr/0002-modelo-kv-array-escape-regex-e-indices.md) · [0003 — Auth JWT `HttpOnly` y `proxy.ts`](docs/adr/0003-auth-jwt-cookie-httponly-y-proxy-next16.md) · [0004 — Sin fuentes externas, mocks S3 y CI sin Docker](docs/adr/0004-sin-fuentes-externas-mocks-s3-y-ci-sin-docker.md)
- **Benchmarks cuantitativos (2 pasadas):** [docs/benchmarks.md](docs/benchmarks.md)
- **Uso de IA y revisión crítica:** [docs/uso-de-ia.md](docs/uso-de-ia.md)
- **Especificación operativa:** [AGENTS.md](AGENTS.md)

<!-- BEGIN cc:que-se-valora -->
¡Hola! Aquí te explico qué miraremos con lupa cuando corrijamos tu proyecto de "Videos".

## 📋 Qué se valora

Nos fijaremos, **lo que más pesa**, en que tu aplicación funcione correctamente y cumpla con todo lo que se pide en el enunciado. También es **importante** que tu código esté bien escrito, sea fácil de entender y que la estructura general de tu proyecto sea sólida. El vídeo demo es **importante** porque nos ayuda a ver cómo funciona tu aplicación y qué has conseguido. Finalmente, le daremos un **peso menor** a cómo has documentado tus decisiones y el porqué de algunas elecciones que hayas hecho.

Recuerda que el enunciado del proyecto es la guía principal y la evaluación no te penalizará por cosas que no se pidan explícitamente allí.
<!-- END cc:que-se-valora -->
