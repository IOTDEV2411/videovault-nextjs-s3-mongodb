# AGENTS.md — VideoVault (`1.3.90-videos`)

Especificación cerrada y guía operativa del proyecto **VideoVault** (TAREA_08, máster MISEIA — CodeCrypto): plataforma de gestión de vídeos con **Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + MongoDB nativo + RustFS S3 con URLs prefirmadas + Auth (`bcryptjs`/`jose`)**.

---

## 1. Reglas de trabajo y restricciones permanentes

- **Metodología spec-first en 6 fases (modo manual):** pedir aprobación explícita del usuario antes de ejecutar acciones de modificación sobre el proyecto.
- **Autoría Git local:** `user.name = "IIOT_DEV"`, `user.email = "simeonvega24@gmail.com"`, `core.filemode = false`, `core.autocrlf = input`. No exponer otros correos en ningún archivo del repositorio.
- **Commits y push:** nunca ejecutar `git commit` ni `git push` sin autorización explícita.
- **Archivos protegidos:**
  - Conservar byte a byte el bloque `<!-- BEGIN cc:que-se-valora --> ... <!-- END cc:que-se-valora -->` en `README.md` (SHA-256 LF: `e2792f7d204202b02cfb6fd297634a98cffc3375e5e6f5cfb7a6f96e8c58073c`).
  - Nunca modificar `..\..\CLAUDE.md`.
- **Codificación y saltos de línea:** todos los archivos de texto del proyecto en **UTF-8 sin BOM** y saltos **LF** (`BOM=False`, `CR=0`), garantizado con `.gitattributes` y `core.autocrlf = input`.
- **Secretos:** nunca commitear `.env.local` ni secretos reales; solo `.env.example` con placeholders.
- **Aislamiento Docker:** `compose.yaml` define el servicio dedicado `videovault-rustfs` con volumen propio `videovault_rustfs_data`. Nunca detener, modificar ni borrar `documents-rustfs-1` sin confirmación explícita del usuario.
- **Documentación y material de vídeo:**
  - Dentro del repo, `docs/` contiene únicamente `docs/adr/`, `docs/benchmarks.md` y `docs/uso-de-ia.md`.
  - El material de vídeo (`..\GUION-VIDEO.md` y `..\diapositivas-cierre.html`) vive **siempre fuera del repositorio**, en `TAREAS\TAREA_08\`, nunca commiteado ni enlazado desde `README.md`.

---

## 2. Estado de las fases

- [x] **Fase 1 — Inspección del entorno y especificación cerrada:** completada.
- [x] **Fase 2 — Scaffolding y configuración base:** completada y revisada.
- [x] **Fase 3 — Dominio, validación, auth, S3/RustFS desacoplado, MongoDB y tests:** completada y revisada.
- [x] **Fase 4 — `proxy.ts`, API Routes, `context/` e interfaz oscura VideoVault:** completada y revisada.
- [x] **Fase 5 — Tests, mutación manual, E2E real con RustFS, benchmark y CI `cloudrun`:** completada y revisada (incluida prueba manual en navegador con `.mp4` real).
- [x] **Fase 6 — Documentación (`README.md`, ADRs, benchmarks, uso de IA) y cierre:** completada (pendiente de commit/push y verificación del pipeline real en `cloudrun`).

---

## 3. Modelo de acceso explícito (público vs autenticado JWT)

### 3.1 Público en lectura (sin requerir sesión)
- **Páginas:**
  - `/` — Landing VideoVault con badge, hero, 4 tarjetas de características y sección `Vídeos recientes`.
  - `/buscar` — Catálogo con búsqueda unificada (`q`), filtro por etiqueta (`tag`), filtro `kvKey`/`kvValue` y paginación.
  - `/videos/[id]` — Página de reproducción HTML5 (URL prefirmada) y ficha de metadatos públicos (edición/borrado inline solo propietario).
  - `/login` y `/register` — Pantallas públicas de autenticación.
- **Endpoints API:**
  - `GET /api/health` — Estado de la aplicación, MongoDB y almacenamiento S3/RustFS.
  - `GET /api/videos` — Listado y búsqueda paginada (`q`, `tag`, `kvKey`, `kvValue`, `page`, `limit`). Si se pasa `mine=true`, exige sesión JWT válida (`401` si no autenticado). Devuelve solo DTOs públicos (nunca `email` ni `passwordHash`).
  - `GET /api/videos/[id]` — Metadatos públicos del vídeo.
  - `GET /api/videos/[id]/play` — Genera URL prefirmada `GET` temporal (`300 s`) para reproducción en `<video>`.
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`.
  - `GET /api/auth/me` — Devuelve `200 { authenticated: true, user }` con sesión válida y `200 { authenticated: false, user: null }` sin sesión (evita `401` ruidosos en la portada pública).

### 3.2 Requiere autenticación JWT válida (cookie `HttpOnly`)
Defensa en profundidad: protección en capa de entrada (`proxy.ts`/`middleware.ts` según contrato verificado de Next.js 16) **y** validación obligatoria del JWT dentro de cada Route Handler / Server Component.

- **Páginas protegidas** (redirigen a `/login?next=<ruta-segura>` anclada a `APP_URL`):
  - `/subir` — Flujo stepper de 3 pasos para subida directa a S3 y registro de metadatos.
  - `/dashboard` — Panel personal con agregación `$group` y gestión de vídeos propios.
- **Endpoints protegidos:**
  - `POST /api/videos/presign-upload` — Valida MIME permitido (`video/mp4`, `video/webm`, `video/quicktime`, `video/ogg`) y tamaño (`1 B .. MAX_VIDEO_SIZE_BYTES`, defecto `500 MB`), garantiza bucket + CORS, genera `s3Key = "users/<userId>/<uuid>-<safeFilename>"` y devuelve URL prefirmada `PUT` temporal (`300 s`).
  - `POST /api/videos` — Valida metadatos, comprueba que `s3Key` pertenece a `users/<session.userId>/` (`isOwnedVideoKey`, `403 FORBIDDEN` si ajeno), verifica existencia real mediante `HeadObject` en S3 (`404 STORAGE_OBJECT_NOT_FOUND` si falta, tomando `contentLength` y `contentType` reales de S3 como fuente de verdad) y persiste en MongoDB.
  - `PATCH /api/videos/[id]` — **Owner-only** (`video.userId === session.userId`; otro usuario → `403 FORBIDDEN`, inexistente → `404 VIDEO_NOT_FOUND`). Edita únicamente metadatos (`title`, `description`, `tags`, `kv`).
  - `DELETE /api/videos/[id]` — **Owner-only** (`video.userId === session.userId`; otro usuario → `403 FORBIDDEN`, inexistente → `404 VIDEO_NOT_FOUND`). **Verifica existencia y propiedad antes de tocar S3**, luego borra en S3 (tolerando `NoSuchKey`/`404`) y a continuación borra el documento en MongoDB.
  - `GET /api/dashboard` — Estadísticas agregadas (`$group` + `$facet`) y vídeos recientes del usuario autenticado.

---

## 4. Contrato de almacenamiento S3 / RustFS

- **Puertos (Opción A cerrada):** estándar nativo de `rustfs/rustfs:1.0.7`:
  - `127.0.0.1:9000:9000` — API S3 (`RUSTFS_ENDPOINT=http://127.0.0.1:9000`).
  - `127.0.0.1:9001:9001` — Consola web RustFS.
  - Se documentará explícitamente en `README.md` y ADR la discrepancia frente a `http://localhost:9001` del `README.md` inicial del curso.
- **Cliente AWS SDK v3 (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`):**
  - `forcePathStyle: true` obligatorio.
  - `requestChecksumCalculation: "WHEN_REQUIRED"` y `responseChecksumValidation: "WHEN_REQUIRED"` para evitar cabeceras/parámetros de checksum automático en URLs prefirmadas `PUT` que fallan en subidas directas desde navegador con CORS/RustFS.
  - Credenciales solo en servidor (`RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY`); prohibido exponer en `NEXT_PUBLIC_*`.
- **Inicialización idempotente del bucket `videos` + CORS (`ensureBucketWithCors()`):**
  - `HeadBucket` → si no existe (`404`/`NotFound`/`NoSuchBucket`), `CreateBucket` (tolerando `BucketAlreadyOwnedByYou`/`BucketAlreadyExists`).
  - `PutBucketCors`:
    - `AllowedMethods`: `["GET", "PUT", "HEAD"]`
    - `AllowedOrigins`: orígenes derivados de `APP_URL` (más par loopback `localhost`/`127.0.0.1` en desarrollo)
    - `AllowedHeaders`: `["Content-Type", "Range"]`
    - `ExposeHeaders`: `["Accept-Ranges", "Content-Range", "Content-Length", "ETag"]`
    - `MaxAgeSeconds`: `3600`
  - Nota: verificado empíricamente en Fase 5 contra `rustfs/rustfs:1.0.7` real (`videovault-rustfs`): `PutBucketCors` responde OK (`GetBucketCors` devuelve las reglas intactas), `OPTIONS` preflight responde `200` para `PUT/content-type` y `GET/range`, `PUT` directo responde `200`, y `GET` con `Range: bytes=0-31` responde `206 Partial Content` con `Accept-Ranges: bytes`, `Content-Range` y `Content-Length`.
- **Aislamiento e integridad:**
  - Formato estricto de `s3Key`: `users/<userId>/<uuid>-<safeFilename>` (`buildVideoObjectKey` / `isOwnedVideoKey`).
  - `HeadObject` obligatorio antes de crear el documento en MongoDB.
  - En borrado (`DELETE`), eliminación en S3 primero (tolerando `NoSuchKey`/`NotFound`/`404`) y luego MongoDB.
- **Abstracción inyectable (`lib/storage/`):** interfaz `StorageService` con `createS3StorageService` (`lib/storage/s3.ts`), `getStorageService()` / `setStorageServiceForTests()` (`lib/storage/index.ts`) e `InMemoryStorageService` (`tests/helpers/mock-storage.ts`).

---

## 5. Esquema MongoDB (`videovault`, driver nativo)

- Conexión singleton cacheada en `globalThis` (resiliente a HMR en `next dev`) con `ensureIndexes()` idempotente.
- **Colección `users`:**
  - `{ _id: ObjectId, name: string, email: string, passwordHash: string, createdAt: Date, updatedAt: Date }`
  - Índices: `{ email: 1 }` (`unique: true`).
- **Colección `videos`:**
  - `{ _id: ObjectId, userId: ObjectId, ownerName: string, s3Key: string, title: string, description: string, tags: string[], kv: Array<{ key: string, value: string }>, contentType: string, sizeBytes: number, createdAt: Date, updatedAt: Date }`
  - `kv` como array de pares `{ key, value }` (máx. 20 pares, `key` con patrón seguro `^[a-zA-Z0-9_-]{1,40}$`, sin claves duplicadas, `value` 1–200) para impedir inyección NoSQL y restricciones de `.` / `$` en claves de documento.
  - Índices (`ensureIndexes(db)` con `WeakMap<Db, Promise<void>>`):
    - `{ s3Key: 1 }` (`unique: true`)
    - `{ userId: 1, createdAt: -1 }`
    - `{ createdAt: -1 }`
    - `{ tags: 1 }`
    - `{ "kv.key": 1, "kv.value": 1 }`
- **Pipeline `$group` del dashboard (`getDashboardStats` / `GET /api/dashboard`):**
  - `$match: { userId }` → `$facet`:
    - `summary`: `$group` (`totalVideos`, `totalBytes`, `avgBytes`, `maxBytes`, `latestUploadAt`).
    - `topTags`: `$unwind: "$tags"` → `$group` por tag (`count`, `totalBytes`) → `$sort` → `$limit: 10`.
    - `recentVideos`: últimos vídeos del usuario ordenados por `createdAt: -1`.

---

## 6. Seguridad de Autenticación (`bcryptjs` + `jose` HS256)

- Contraseñas: mínimo **8 caracteres** (documentar la mejora frente a los 6 caracteres de clase en `docs/uso-de-ia.md`), hash con `bcryptjs` (coste `10`).
- JWT (`jose`): firma y verificación estrictas con `algorithms: ["HS256"]`, TTL `7d`, claims mínimos `{ sub: userId, email, name }`.
- `JWT_SECRET`: obligatorio, `>= 32` caracteres; fallo explícito (fail-fast) si falta o es débil.
- Cookie `videovault_session`: `HttpOnly: true`, `SameSite: "lax"`, `Path: "/"`, `Secure: APP_URL.startsWith("https://")`.
- Prohibido `passwordHash` en DTOs y prohibido guardar tokens en `localStorage` o `sessionStorage`.
- Validación de `?next=` en `/login`: aceptar únicamente rutas relativas que empiecen por `/` y **no** por `//` ni `\`; descartar cualquier otro valor hacia `/dashboard` o `/`. Redirecciones server-side ancladas a `APP_URL`.
- Contrato uniforme de errores JSON: `{ error: { code: string, message: string, details?: unknown } }`.

---

## 7. UI oscura estilo VideoVault (Next.js 16 + React 19 + Tailwind v4)

- **Sin `src/`:** carpetas `app/`, `components/`, `context/`, `lib/` directamente en la raíz del repositorio.
- **Sin Google Fonts externas:** cero `next/font/google` y cero `@import url(...)` externos en `app/globals.css`; pilas tipográficas del sistema, `lang="es"` en `app/layout.tsx`, fondo base oscuro `#07070f`.
- **Configuración Next.js 16:** `cacheComponents: false` en `next.config.ts` (y `serverExternalPackages` verificados contra `node_modules/next/dist/docs/`).
- **Estado global:** `context/AuthContext.tsx` consumiendo `GET /api/auth/me` (`200` siempre) para sincronizar sesión y navegación.
- **Formularios controlados React 19:** conservan los inputs introducidos cuando ocurre un error (`4xx`/`5xx`) y solo limpian en éxito.
- **Estados explícitos de UI:** skeletons de carga, estados vacíos y errores recuperables en todas las vistas; prohibido usar `window.alert()` o `window.confirm()` nativos (usar diálogo modal propio).
- **Stepper de 3 pasos en `/subir`:**
  1. Selección de archivo con validación client-side (MIME/tamaño) y preview local.
  2. Metadatos controlados (`nombre`, `descripcion`, `fecha`, chips de `tags` y editor dinámico `kv`).
  3. Subida directa a RustFS con **`XMLHttpRequest` (`xhr.upload.onprogress`)** mostrando progreso real (%), bytes transferidos y cancelación, seguida de confirmación en `POST /api/videos`.

---

## 8. Estrategia de tests, verificación y CI `cloudrun` sin Docker

- **Unitarios e integración (`Vitest` + `@vitest/coverage-v8`):**
  - MongoDB real en memoria (`mongodb-memory-server`) + `InMemoryVideoStorage` para ejecutar en local y CI sin Docker.
  - Cobertura objetivo: `>80%` global y `>85%` en `lib/`, con reporte `cobertura` (`coverage/cobertura-coverage.xml`) y `text-summary` (`Lines: XX.XX%`).
- **E2E real en local contra RustFS Docker + MongoDB local:** `scripts/e2e-rustfs.mjs` validando `PUT` directo real a RustFS, `HeadObject`, reproducción con cabecera `Range`, búsqueda por tag/`kv`, dashboard `$group` y `DELETE` verificando borrado en bucket.
- **Benchmark cuantitativo (2 pasadas):** `scripts/benchmark-search.mjs` → `docs/benchmarks.md`.
- **CI GitLab (`.gitlab-ci.yml`):** `tags: [cloudrun]`, ejecutor shell sin Docker, cache de `node_modules` y `MONGOMS_DOWNLOAD_DIR` dentro de `$CI_PROJECT_DIR`, jobs de `lint`, `test` (con cobertura) y `build`.

---

## 9. Estructura de carpetas objetivo (sin `src/`)

```text
1.3.90-videos/
├── AGENTS.md
├── README.md                    # Conservando exacto <!-- BEGIN cc:que-se-valora --> ...
├── .env.example
├── .gitattributes
├── .gitignore
├── .gitlab-ci.yml
├── compose.yaml                 # Servicio dedicado videovault-rustfs (rustfs/rustfs:1.0.7)
├── package.json / package-lock.json
├── next.config.ts
├── tsconfig.json
├── eslint.config.mjs
├── postcss.config.mjs
├── vitest.config.mts
├── proxy.ts                     # Protección de rutas /subir, /dashboard, /login, /register
├── app/
│   ├── layout.tsx
│   ├── globals.css
│   ├── not-found.tsx
│   ├── page.tsx
│   ├── buscar/page.tsx
│   ├── login/page.tsx
│   ├── register/page.tsx
│   ├── subir/page.tsx
│   ├── dashboard/page.tsx
│   ├── videos/[id]/{page,loading}.tsx
│   └── api/
│       ├── health/route.ts
│       ├── auth/{register,login,logout,me}/route.ts
│       ├── videos/presign-upload/route.ts
│       ├── videos/route.ts
│       ├── videos/[id]/route.ts
│       ├── videos/[id]/play/route.ts
│       └── dashboard/route.ts
├── components/
│   ├── Navbar.tsx
│   ├── VideoCard.tsx
│   ├── AuthForm.tsx
│   ├── SearchCatalog.tsx
│   ├── UploadStepper.tsx
│   ├── VideoPlayer.tsx
│   ├── VideoDetailActions.tsx
│   └── DashboardClient.tsx
├── context/
│   └── AuthContext.tsx
├── lib/
│   ├── types.ts
│   ├── env.ts
│   ├── http.ts
│   ├── validation.ts
│   ├── format.ts
│   ├── mongodb.ts
│   ├── auth/
│   │   ├── password.ts
│   │   ├── jwt.ts
│   │   ├── session.ts
│   │   └── request.ts
│   ├── storage/
│   │   ├── types.ts
│   │   ├── keys.ts
│   │   ├── s3.ts
│   │   └── index.ts
│   └── db/
│       ├── common.ts
│       ├── indexes.ts
│       ├── users.ts
│       ├── videos.ts
│       └── dashboard.ts
├── scripts/
│   ├── ci-mongo.mjs
│   ├── e2e-rustfs.mjs
│   └── benchmark-search.mjs
├── tests/
│   ├── unit/
│   └── integration/
└── docs/
    ├── adr/
    ├── benchmarks.md
    └── uso-de-ia.md
```

---

## 10. Notas técnicas verificadas de Next.js 16 y RustFS (Fase 2)

- **Next.js `16.5.3` (`node_modules/next/dist/docs/`):**
  - **`proxy.ts` obligatorio (`middleware.ts` deprecado):** `app/api-reference/file-conventions/middleware.md` y `messages/middleware-to-proxy.md` confirman literalmente que `middleware.js|ts` está **deprecado** en Next.js 16 y renombrado a **`proxy.ts`** (`export function proxy(request: NextRequest)` + `export const config = { matcher: [...] }`) en la raíz del proyecto (junto a `app/`).
  - **Runtime de `proxy.ts`:** ejecuta siempre en runtime **Node.js** y **no admite** `runtime` dentro de `export const config` (configurar `runtime` provoca fallo en `next build`). Además, `proxy.md` recomienda defensa en profundidad: validar autenticación y autorización dentro de cada Route Handler / Server Function.
  - **`cacheComponents: false`:** confirmado en `cacheComponents.md` como opción booleana top-level en `next.config.ts` (desactiva Cache Components / PPR y se omite `partialPrefetching`).
  - **`serverExternalPackages`:** según `serverExternalPackages.md`, Next.js excluye automáticamente por defecto `mongodb` y `@aws-sdk/client-s3`, pero **no** `@aws-sdk/s3-request-presigner` ni `bcryptjs`. Se declaran explícitamente los cuatro (`["mongodb", "@aws-sdk/client-s3", "@aws-sdk/s3-request-presigner", "bcryptjs"]`) en `next.config.ts` para evitar desajustes de instancias entre paquetes AWS SDK y asegurar resolución nativa Node.js.
  - **Tailwind CSS v4 en Next.js `16.5.3`:** el scaffold oficial usa `@tailwindcss/turbopack@4.3.3` en `next.config.ts` (`turbopack.rules["*.css"]`), sin necesidad de `postcss.config.mjs`.
- **RustFS `rustfs/rustfs:1.0.7` (inspección solo lectura sin modificar `documents-rustfs-1`):**
  - Expone internamente `9000/tcp` (API S3) y `9001/tcp` (Consola web).
  - Healthcheck verificado: `curl -fsS http://localhost:9000/health/ready`.
  - Variables observadas en la imagen/contenedor: `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY`, `RUSTFS_REGION`, `RUSTFS_VOLUMES=/data`, `RUSTFS_CONSOLE_ENABLE=true`, `RUSTFS_CONSOLE_CORS_ALLOWED_ORIGINS`, `RUSTFS_OBS_LOGGER_LEVEL=warn`, `RUSTFS_OBS_ENVIRONMENT=production`, `RUSTFS_OBS_LOG_DIRECTORY=""`.
  - `RUSTFS_CONSOLE_CORS_ALLOWED_ORIGINS` aplica a la consola web; el CORS de la API S3 del bucket `videos` (`GET`, `PUT`, `HEAD`, `Range`, `Accept-Ranges`, `Content-Range`, `Content-Length`, `ETag`) fue verificado en Fase 5 contra `rustfs/rustfs:1.0.7` real: `PutBucketCors` y los preflights `OPTIONS` responden `200 OK` y `Range: bytes=0-31` devuelve `206 Partial Content`.
- **Dependencias auditadas (Node `v24.18.0` / CI `cloudrun`, `0` vulnerabilidades en `npm audit`):**
  - Producción: `next@16.5.3`, `react@19.3.1`, `react-dom@19.3.1`, `mongodb@7.10.1` (`node >=20.19.0`, evitando `mongodb@8.0.0` que exige `>=22.24.0`), `zod@4.6.7`, `bcryptjs@3.0.3` (incluye tipos propios `umd/index.d.ts`, sin `@types/bcryptjs`), `jose@6.3.1`, `@aws-sdk/client-s3@3.1199.0`, `@aws-sdk/s3-request-presigner@3.1199.0`.
  - Desarrollo: `vitest@4.1.12`, `@vitest/coverage-v8@4.1.12`, `mongodb-memory-server@12.1.0`, `tailwindcss@4.3.3`, `@tailwindcss/turbopack@4.3.3`, `typescript@5.9.3`, `eslint@10.17.0`, `eslint-config-next@16.5.3`.
