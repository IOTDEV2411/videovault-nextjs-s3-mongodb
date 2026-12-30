# ADR-0003: Autenticación JWT en cookie `HttpOnly`, endurecimiento de seguridad y `proxy.ts` en Next.js 16.5.3

- **Estado:** Aceptada
- **Fecha:** 2026-12-30

## Contexto

VideoVault combina un catálogo público en lectura (`/`, `/buscar`, `/videos/[id]`, reproducción) con operaciones privadas por usuario (`/subir`, `/dashboard`, edición y borrado *owner-only*). Al adoptar **Next.js `16.5.3`**, la lectura de `node_modules/next/dist/docs/` confirmó que la convención `middleware.ts` mencionada en el enunciado inicial está **deprecada** en Next.js 16 y sustituida por **`proxy.ts`** (ejecutado siempre en runtime Node.js y sin admitir `runtime` en `export const config`).

Además, el modelo de autenticación clásico con contraseña y JWT debía evitar vulnerabilidades habituales: exposición de tokens a XSS en `localStorage`, redirecciones abiertas en `?next=`, contraseñas excesivamente débiles, errores `401` ruidosos en la portada pública y ataques CSRF en mutaciones con cookie.

## Decisión

1. **Hashing y firma JWT (`lib/auth/password.ts`, `lib/auth/jwt.ts`):**
   - Contraseñas validadas con mínimo **8 caracteres** (endurecimiento frente a los 6 caracteres usados en clase, registrado en `docs/uso-de-ia.md`) y hasheadas con `bcryptjs@3.0.3` (coste `10`, tipos TypeScript propios).
   - Tokens firmados y verificados con `jose@6.3.1` exigiendo explícitamente `algorithms: ["HS256"]`, TTL `7d`, claims mínimos `{ sub, email, name }` y `JWT_SECRET` obligatorio de al menos `32` caracteres (validación lazy fail-fast en `lib/env.ts`).
2. **Cookie `HttpOnly` `videovault_session` (`lib/auth/session.ts`):**
   - `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `maxAge: 604800`, y `secure: APP_URL.startsWith("https://")` (permite pruebas reales con `next start` sobre `http://127.0.0.1:3000` y activa `Secure` automáticamente en HTTPS). Prohibido guardar tokens en `localStorage`/`sessionStorage`.
   - `GET /api/auth/me` devuelve siempre **`200 { authenticated: false, user: null }`** sin sesión (o `{ authenticated: true, user }` con sesión válida), evitando `401` ruidosos en la consola del navegador en vistas públicas.
   - `POST /api/auth/login` responde `401 INVALID_CREDENTIALS` con mensaje genérico para evitar enumeración de correos; `PublicUserDto` nunca incluye `passwordHash`.
3. **Protección de entrada con `proxy.ts` + defensa en profundidad:**
   - `proxy.ts` en la raíz con `matcher: ["/subir/:path*", "/dashboard/:path*", "/login", "/register"]` (sin `runtime` en `config`).
   - Redirecciones ancladas a `APP_URL` y destinos `?next=` filtrados por `sanitizeNextPath` (solo rutas relativas que empiecen por `/`, rechazando `//`, `\`, esquemas `http:`/`https:`/`javascript:`/`data:` y caracteres de control).
   - Cada Route Handler privado vuelve a validar la sesión mediante `requireSessionUser` (que verifica firma JWT y existencia real en MongoDB con `findPublicUserById`) y aplica `assertSameOriginIfPresent(request)` en mutaciones para mitigar CSRF cuando llega la cabecera `Origin`.

## Consecuencias

- **Positivas:** el JWT es inaccesible desde JavaScript del navegador (mitigación XSS); `proxy.ts` cumple el contrato vigente de Next.js `16.5.3` sin avisos de deprecación; las redirecciones abiertas y las mutaciones cross-origin quedan bloqueadas y cubiertas por tests unitarios y de mutación.
- **Trade-offs:** el JWT es *stateless* por firma, pero `requireSessionUser` realiza una lectura ligera por `_id` en MongoDB para confirmar que el usuario sigue existiendo (un coste mínimo aceptable frente a mantener sesiones válidas de usuarios eliminados). La revocación individual de tokens antes de su expiración (`7d`) requeriría una *blocklist* o tabla de sesiones en BD en futuras iteraciones.
