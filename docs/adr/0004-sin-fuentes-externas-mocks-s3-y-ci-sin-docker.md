# ADR-0004: Cero fuentes externas, configuración Next.js 16, `StorageService` inyectable y CI `cloudrun` sin Docker

- **Estado:** Aceptada
- **Fecha:** 2026-12-30

## Contexto

Durante el desarrollo con Next.js 16 + Tailwind CSS v4 y el despliegue de pipelines en GitLab del curso (`gitlab.codecrypto.academy`), existen cuatro restricciones técnicas verificadas:

1. **Fuentes externas y Turbopack:** importar Google Fonts mediante `@import url(...)` en CSS con Tailwind v4 o `next/font/google` provoca errores de compilación en Turbopack (observado en clase) y rompe compilaciones en entornos sin salida a internet.
2. **Semántica de Next.js `16.5.3`:** el scaffold oficial activa `cacheComponents: true` y externaliza solo un subconjunto de paquetes de servidor (`mongodb` y `@aws-sdk/client-s3`, pero no `@aws-sdk/s3-request-presigner` ni `bcryptjs`). Además, las páginas con `loading.tsx` inician streaming `HTTP 200` antes de resolver `notFound()`.
3. **Runner de CI sin Docker:** el runner compartido del curso (`tags: [cloudrun]`) usa ejecutor **shell** (ignora `image:` y `services:` y no dispone de Docker para levantar RustFS ni MongoDB).

## Decisión

1. **Pilas tipográficas del sistema en `app/globals.css` y `app/layout.tsx`:**
   - Cero llamadas a `next/font/google` y cero `@import url(...)` externos; tema oscuro `#07070f` / `#0d0d1a` con `@tailwindcss/turbopack@4.3.3` y `lang="es"`.
2. **Configuración explícita en `next.config.ts` y renderizado dinámico:**
   - `cacheComponents: false` para mantener un modelo dinámico predecible con `export const dynamic = "force-dynamic"` en `/` (`ƒ /`), `/dashboard` y `/videos/[id]`, evitando que la portada quede congelada vacía en `next build`.
   - `serverExternalPackages: ["mongodb", "@aws-sdk/client-s3", "@aws-sdk/s3-request-presigner", "bcryptjs"]` para garantizar resolución nativa uniforme en Node.js y evitar desajustes de instancias entre paquetes AWS SDK.
   - En `/videos/[id]`, se conserva `loading.tsx` para ofrecer skeleton inmediato al usuario; cuando el ID no existe, la página emite el streaming `HTTP 200` propio de App Router con `<meta name="robots" content="noindex">` y la UI de `not-found.tsx`, mientras que los endpoints `/api/videos/[id]` y `/api/videos/[id]/play` devuelven estrictamente `400` (ID malformado) y `404` (inexistente).
3. **Desacoplamiento de almacenamiento (`lib/storage/`) y pruebas en dos niveles:**
   - Interfaz `StorageService` con implementación real `createS3StorageService` (`lib/storage/s3.ts`) e inyección controlada `setStorageServiceForTests` (`lib/storage/index.ts`) usada con `InMemoryStorageService` (`tests/helpers/mock-storage.ts`).
   - En **CI `cloudrun` (`.gitlab-ci.yml`)**, el job `verify` (`tags: [cloudrun]`) cachea `.npm/` y `MONGOMS_DOWNLOAD_DIR` (`$CI_PROJECT_DIR/.cache/mongodb-binaries`), y ejecuta `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:coverage` (Vitest + `mongodb-memory-server@12.1.0` + `InMemoryStorageService`) y `npm run build` sin requerir Docker.
   - En **local**, `scripts/e2e-rustfs.mjs` complementa la suite ejecutando el flujo real completo contra `videovault-rustfs` (`rustfs/rustfs:1.0.7`), MongoDB local y `next start`.

## Consecuencias

- **Positivas:** compilación `next build` reproducible y offline sin errores de fuentes; pipeline GitLab `cloudrun` rápido y 100 % autónomo sin Docker; separación limpia entre tests deterministas de CI (`60/60`, `89.15%` líneas) y validación E2E real contra RustFS en local.
- **Trade-offs:** los tests de CI no ejercitan el servidor HTTP real de RustFS ni preflights CORS de red (por ausencia de Docker en el runner), por lo que la validación de `PutBucketCors`, `OPTIONS` y `Range: bytes=0-31` (`206`) depende de ejecutar `scripts/e2e-rustfs.mjs` y la prueba manual en local antes de cada entrega.
