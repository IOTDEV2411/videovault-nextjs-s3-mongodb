# Uso de IA en VideoVault (`1.3.90-videos`)

## 1. Herramienta, modelo y metodología

- **Agente, entorno y modelo:** **Antigravity** (**Antigravity CLI**) con **Gemini Neon XHigh**, operando en **modo manual spec-first en 6 fases** (con aprobación explícita antes de cada bloque de modificaciones sobre el proyecto).
- **Flujo de trabajo aplicado:**
  1. **Fase 1 (solo lectura):** inspección real del repositorio, Git, Node `v24.18.0`, MongoDB local, Docker Desktop, imagen `rustfs/rustfs:1.0.7` y puertos ocupados antes de escribir una sola línea.
  2. **Fase 2:** scaffolding aislado en `%TEMP%`, auditoría de dependencias y lectura literal de `node_modules/next/dist/docs/` (`next@16.5.3`) para verificar contratos reales.
  3. **Fase 3:** dominio, validación Zod v4, auth (`bcryptjs`/`jose`), S3 desacoplado, MongoDB/índices/agregaciones y suite unitaria + integración (`46/46`).
  4. **Fase 4:** `proxy.ts`, helpers HTTP/CSRF, 10 API Routes, `AuthContext`, UI oscura VideoVault y tests de integración de rutas (`60/60`).
  5. **Fase 5:** verificación real contra `videovault-rustfs` (`rustfs/rustfs:1.0.7`) + `next start`, prueba de mutación manual (`3/3`), benchmark en 2 pasadas y `.gitlab-ci.yml` (`tags: [cloudrun]`).
  6. **Fase 6:** ADRs, `docs/benchmarks.md`, `docs/uso-de-ia.md`, `README.md` (preservando byte a byte `cc:que-se-valora`) y auditoría final.
  7. **Portafolio en GitHub:** preparación de copia limpia con `publicar-github.sh`, pipeline de GitHub Actions (`.github/workflows/ci.yml`) ejecutando `verify` + `e2e` real con Docker (RustFS `1.0.7` + MongoDB) y adaptación del `README.md` para GitHub.

---

## 2. Revisión crítica: qué se cambió respecto al borrador/enunciado y por qué

| Borrador inicial / hallazgo | Cambio aplicado | Motivo técnico y verificación |
|---|---|---|
| `README.md` inicial del curso indicaba `RUSTFS_ENDPOINT=http://localhost:9001` y `:9001` para S3 | Se adoptó la **Opción A**: `127.0.0.1:9000` para API S3 (`RUSTFS_ENDPOINT=http://127.0.0.1:9000`) y `127.0.0.1:9001` para Consola web | `docker image inspect rustfs/rustfs:1.0.7` y el healthcheck real (`/health/ready` en `:9000`) confirmaron que `:9000` es la API S3 nativa y `:9001` la consola. Documentado en [ADR-0001](adr/0001-urls-prefirmadas-rustfs-y-cors.md). |
| Enunciado mencionaba `middleware.ts` para proteger rutas | Se implementó **`proxy.ts`** en la raíz (`export async function proxy(request: NextRequest)` sin `runtime` en `config`) | La documentación empaquetada `node_modules/next/dist/docs/` de `next@16.5.3` marca `middleware.ts` como deprecado a favor de `proxy.ts` (y falla el build si se declara `runtime`). Ver [ADR-0003](adr/0003-auth-jwt-cookie-httponly-y-proxy-next16.md). |
| Google Fonts vía `next/font/google` o `@import url(...)` en Tailwind v4 (error en Turbopack visto en clase) | Cero Google Fonts externas; pilas tipográficas del sistema en `app/globals.css` con base oscura `#07070f` | Evita fallos CSS `@import` en Turbopack y garantiza compilación 100 % offline en CI `cloudrun`. Ver [ADR-0004](adr/0004-sin-fuentes-externas-mocks-s3-y-ci-sin-docker.md). |
| Contraseña mínima de `6` caracteres vista en clase y riesgo de guardar JWT en cliente | Contraseña mínima de **`8` caracteres**, JWT HS256 solo en cookie `HttpOnly` (`SameSite=Lax`, `Secure` derivado de `APP_URL`) y `GET /api/auth/me` devolviendo `200` anónimo | Endurece contraseñas, impide robo de token por XSS (cero `localStorage`) y evita `401` ruidosos en la portada pública. |
| Instalación por defecto proponía `mongodb@8.0.0`, `vitest@5.1.2` y `@types/bcryptjs` | Se fijaron `mongodb@7.10.1` (`node >=20.19.0`), `vitest@4.1.12` (`node ^20 \|\| ^22 \|\| >=24`) y se omitió `@types/bcryptjs` (`deprecated`) | Evita incompatibilidades de motor en el runner `cloudrun` y conflictos `ERESOLVE`; `bcryptjs@3.0.3` ya incluye `umd/index.d.ts`. `npm audit` dio `0` vulnerabilidades. |
| En Fase 3, `tsc --noEmit` falló con `source: NodeJS.ProcessEnv` en tests (Next.js exige `NODE_ENV`), `sanitizeFilename("mi video (1).mp4")` dejó un guion antes del punto (`mi-video-1-.mp4`), y en Fase 5 ESLint avisó de `regBody` sin usar en `scripts/e2e-rustfs.mjs` | Se cambió el parámetro a `Record<string, string \| undefined>`, se limpiaron guiones adyacentes al punto (`/-+\./g -> .`) en `lib/validation.ts` y se añadió aserción sobre `regBody.user?.id` | Detectado automáticamente por `tsc`, Vitest y ESLint; los tres quedaron con `0` errores y `0` warnings. |
| Posible colisión de puertos `9000`/`9001` con `documents-rustfs-1` de otra tarea del entorno | Servicio y volumen aislados (`videovault-rustfs` y `videovault_rustfs_data`) en `compose.yaml`, sin detener ni borrar `documents-rustfs-1` | Garantiza aislamiento total de datos entre tareas del máster. |
| Riesgo de confiar en `sizeBytes` del cliente, borrar objetos S3 ajenos en `DELETE` y comportamiento de `loading.tsx` + `notFound()` | `POST /api/videos` verifica `isOwnedVideoKey` (`403`) + `HeadObject` (`404` si falta) e impone el tamaño real de S3; `DELETE` comprueba propiedad **antes** de `deleteObject`; `scripts/e2e-rustfs.mjs` verifica el streaming `HTTP 200` + `noindex` + UI 404 de `loading.tsx` y el `404` estricto de la API | Probado empíricamente en E2E real (cliente mintió `999999999` → persistió `4096`), en tests con espía sobre `deleteObject` y en mutación manual. |
| Propuesta genérica de guardar el guion del vídeo en `docs/guion-video.md` | `docs/` dentro del repo contiene únicamente `docs/adr/`, `docs/benchmarks.md` y `docs/uso-de-ia.md`; guion y diapositivas se guardan fuera del repo en `TAREAS\TAREA_08\` | Cumple la regla de estructura de entregas del curso (`CLAUDE.md`) y evita mezclar guiones personales con la documentación técnica del proyecto. |

---

## 3. Verificación objetiva ejecutada

- **Tests automatizados (`npm run test:coverage`):** `10/10` archivos, **`60/60` tests en verde** sobre `mongodb-memory-server@12.1.0` + `InMemoryStorageService` (sin Docker):
  - **Statements:** `88.77%` (`601/677`)
  - **Branches:** `80.81%` (`358/443`)
  - **Functions:** `93.22%` (`110/118`)
  - **Lines:** **`89.15%`** (`600/673`)
  - Por áreas clave: `proxy.ts` `95.45%`, `lib/db/*` `96.06%`, `lib/auth/*` `92.72%`, `lib/*` `91.17%`, `app/api/videos/[id]/route.ts` `100%`, `app/api/dashboard/route.ts` `100%`.
- **Lint, tipos y compilación:** `npm run lint` (`0` errores, `0` warnings), `npm run typecheck` (`0` errores) y `npm run build` (`next@16.5.3` Turbopack en verde con `ƒ Proxy (Middleware)`).
- **Prueba de mutación manual (`3/3` cazadas y revertidas byte a byte con SHA-256 idéntico):**
  1. Omitir owner check previo a `deleteObject` en `app/api/videos/[id]/route.ts` → `1/60` fallo en `tests/integration/routes.test.ts` (espía detectó llamada indebida a `deleteObject` en `403`).
  2. Desactivar `escapeRegex` en `lib/db/videos.ts` → `1/60` fallo en `tests/integration/db.test.ts` (`q="C++ (demo)"` devolvió `0`).
  3. Permitir `//` en `sanitizeNextPath` (`lib/validation.ts`) → `2/60` fallos en `tests/unit/validation.test.ts` y `tests/unit/proxy.test.ts`.
- **E2E real contra RustFS `1.0.7` + MongoDB + `next start` (`node scripts/e2e-rustfs.mjs`):** `PASS` completo — `PutBucketCors` nativo OK, `OPTIONS` CORS `200`, `PUT` directo `200`, `HeadObject` imponiendo `4096` frente a `999999999`, `GET /` dinámico (`ƒ /`), `Range: bytes=0-31` → `206 Partial Content` (`Accept-Ranges: bytes`, `ftyp`), `DELETE` eliminando en RustFS (`HeadObject` → `404`) y MongoDB, y prueba manual posterior en navegador con un `.mp4` real.
