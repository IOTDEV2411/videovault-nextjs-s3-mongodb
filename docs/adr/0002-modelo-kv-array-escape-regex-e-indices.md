# ADR-0002: Modelo `kv` como array tipado, `escapeRegex`, índices y trade-off de búsqueda libre

- **Estado:** Aceptada
- **Fecha:** 2026-12-30

## Contexto

El enunciado exige soportar metadatos libres clave-valor por vídeo (`proyecto: demo`, `cliente: acme`), búsqueda por nombre, descripción, etiquetas y metadatos, además de un dashboard personal con número de vídeos y espacio ocupado calculados mediante agregación MongoDB.

Guardar `kv` como un objeto/diccionario dinámico `{ [key]: value }` en MongoDB presenta tres problemas conocidos:

1. **Restricciones y riesgos de inyección NoSQL:** claves introducidas por el usuario con `.` o `$` (p. ej. `$where`, `a.b`) pueden romper escrituras, provocar comportamientos inesperados en consultas o abrir vectores de inyección de operadores.
2. **Indexación inviable:** un mapa de claves arbitrarias requiere índices comodín (`wildcard`) costosos o escaneos completos en lugar de un único índice compuesto predecible.
3. **Búsqueda libre con regex:** construir `$regex` directamente desde el parámetro `q` sin escapar permite fallos de sintaxis y riesgos de ReDoS con entradas legítimas como `C++` o `(demo)`.

## Decisión

1. **Almacenar `kv` como `Array<{ key: string; value: string }>` (`lib/types.ts`, `lib/validation.ts`):**
   - Máximo `20` pares por vídeo, claves validadas con `^[a-zA-Z0-9_-]{1,40}$` (rechaza `.`, `$`, espacios y caracteres de control), sin claves duplicadas (comprobación insensible a mayúsculas) y valores de `1..200` caracteres.
   - Consultas de filtrado `kvKey` + `kvValue` ejecutadas con **`$elemMatch`** (`lib/db/videos.ts`) para garantizar que clave y valor coincidan sobre el **mismo** elemento del array.
2. **Escapado obligatorio con `escapeRegex`:**
   - Toda búsqueda por `q` y por `kvValue` escapa metacaracteres de expresión regular (`/[.*+?^${}()|[\]\\]/g`), evitando errores y coincidencias espurias (verificado con pruebas de integración para `C++ (demo)` y prueba de mutación manual).
3. **Índices idempotentes con `WeakMap<Db, Promise<void>>` (`lib/db/indexes.ts`):**
   - `users`: `{ email: 1 }` (`unique: true`).
   - `videos`: `{ s3Key: 1 }` (`unique: true`), `{ userId: 1, createdAt: -1 }`, `{ createdAt: -1 }`, `{ tags: 1 }` (multikey) y `{ "kv.key": 1, "kv.value": 1 }`.
4. **Pipeline `$match` + `$facet` + `$group` para `/api/dashboard` (`lib/db/dashboard.ts`):**
   - Un único viaje a MongoDB filtra por `userId` (aprovechando `videos_user_created_desc` en `IXSCAN`) y calcula simultáneamente `summary` (`totalVideos`, `totalBytes`, `avgBytes`, `maxBytes`, `latestUploadAt`), `topTags` (`$unwind` + `$group`) y `recentVideos`.

## Consecuencias

- **Positivas:** elimina inyección de claves `.`/`$` en MongoDB; permite un único índice compuesto `{ "kv.key": 1, "kv.value": 1 }` con planes `IXSCAN` estables (`~1.6–2.6 ms` hasta `N = 3000`); el dashboard se resuelve en una sola agregación indexada (`IXSCAN`, `~3.0–4.6 ms`).
- **Trade-off asumido (documentado en `docs/benchmarks.md`):** la búsqueda libre `q` insensible a mayúsculas sobre `title`, `description`, `tags` y `kv.value` (`$or` con `$regex` no anclado) ejecuta **`COLLSCAN`** y escala linealmente con el número de documentos (`~4.2 ms` en `N = 200` hasta `~21.5–32.3 ms` en `N = 3000`). Se acepta conscientemente porque permite coincidencias por subcadena y símbolos literales (`C++`, `(demo)`) sin infraestructura adicional; para catálogos de cientos de miles de vídeos, la evolución natural sería un índice de texto completo (`$text`) o un motor dedicado (MongoDB Atlas Search / Meilisearch).
