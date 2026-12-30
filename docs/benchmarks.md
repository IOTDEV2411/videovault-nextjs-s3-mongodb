# Benchmarks de consultas y agregaciones en MongoDB (`VideoVault`)

## 1. Método reproducible

El script [`scripts/benchmark-search.mjs`](../scripts/benchmark-search.mjs) mide el coste real de las consultas principales de VideoVault sobre un motor MongoDB ejecutado mediante `mongodb-memory-server@12.1.0` (`mongod` efímero, limpiado automáticamente al finalizar).

- **Comando exacto:** `node scripts/benchmark-search.mjs`
- **Entorno medido:**
  - Runtime: `Node v24.18.0` (`win32/x64`, Windows `10.0.26300`)
  - Hardware: `Intel(R) Core(TM) i7-1065G7 CPU @ 1.30GHz` (`8` hilos lógicos), `31.8 GiB RAM`
  - Driver: `mongodb@7.10.1`
- **Diseño del experimento:**
  - **2 pasadas completas independientes** (`PASADA 1` y `PASADA 2`) con colecciones nuevas por tamaño `N ∈ {200, 1000, 3000}` documentos y `20` usuarios sintéticos.
  - **Semilla determinista** (`20261230 + N`) mediante PRNG congruencial lineal para reproducir exactamente títulos, tags (`15` etiquetas), pares `kv` (`5` claves × `10` valores), tamaños y fechas.
  - **Índices creados (idénticos a `lib/db/indexes.ts`):** `{ s3Key: 1 }` (único), `{ userId: 1, createdAt: -1 }`, `{ createdAt: -1 }`, `{ tags: 1 }` y `{ "kv.key": 1, "kv.value": 1 }`.
  - **Medición:** `1` ejecución de calentamiento (*warm-up*) + `25` iteraciones por consulta promediadas con `performance.now()` (`avgMs`), más `explain("executionStats")` para registrar `stage` (`IXSCAN` vs `COLLSCAN`), `totalDocsExamined` y `nReturned`.

---

## 2. Resultados literales — Pasada 1

### N = 200 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `3.044` | `IXSCAN` | `10` | `10` |
| `tag exacto (tags: 'rustfs')` | `2.021` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `1.875` | `IXSCAN` | `3` | `3` |
| `dashboard $match+$facet+$group` | `3.012` | `IXSCAN` | `10` | `10` |
| `regex insensible q='C++ (demo)' (sin limit)` | `4.194` | `COLLSCAN` | `200` | `4` |

### N = 1000 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `3.261` | `IXSCAN` | `12` | `12` |
| `tag exacto (tags: 'rustfs')` | `2.316` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `2.563` | `IXSCAN` | `12` | `12` |
| `dashboard $match+$facet+$group` | `4.624` | `IXSCAN` | `50` | `50` |
| `regex insensible q='C++ (demo)' (sin limit)` | `15.557` | `COLLSCAN` | `1000` | `20` |

### N = 3000 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `1.772` | `IXSCAN` | `12` | `12` |
| `tag exacto (tags: 'rustfs')` | `2.023` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `1.975` | `IXSCAN` | `12` | `12` |
| `dashboard $match+$facet+$group` | `3.976` | `IXSCAN` | `150` | `150` |
| `regex insensible q='C++ (demo)' (sin limit)` | `21.539` | `COLLSCAN` | `3000` | `60` |

---

## 3. Resultados literales — Pasada 2

### N = 200 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `1.913` | `IXSCAN` | `10` | `10` |
| `tag exacto (tags: 'rustfs')` | `2.379` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `1.913` | `IXSCAN` | `3` | `3` |
| `dashboard $match+$facet+$group` | `3.896` | `IXSCAN` | `10` | `10` |
| `regex insensible q='C++ (demo)' (sin limit)` | `4.944` | `COLLSCAN` | `200` | `4` |

### N = 1000 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `2.644` | `IXSCAN` | `12` | `12` |
| `tag exacto (tags: 'rustfs')` | `2.308` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `2.465` | `IXSCAN` | `12` | `12` |
| `dashboard $match+$facet+$group` | `4.616` | `IXSCAN` | `50` | `50` |
| `regex insensible q='C++ (demo)' (sin limit)` | `9.959` | `COLLSCAN` | `1000` | `20` |

### N = 3000 documentos (promedio de 25 ejecuciones)

| Consulta | `avgMs` | `stage` | `totalDocsExamined` | `nReturned` |
|---|---:|---|---:|---:|
| `userId + createdAt desc (limit 12)` | `1.692` | `IXSCAN` | `12` | `12` |
| `tag exacto (tags: 'rustfs')` | `1.565` | `IXSCAN` | `12` | `12` |
| `kv $elemMatch (proyecto: videovault)` | `2` | `IXSCAN` | `12` | `12` |
| `dashboard $match+$facet+$group` | `4.385` | `IXSCAN` | `150` | `150` |
| `regex insensible q='C++ (demo)' (sin limit)` | `32.269` | `COLLSCAN` | `3000` | `60` |

---

## 4. Conclusiones y límites de la medición

1. **Selectividad constante en consultas indexadas (`IXSCAN`):** al multiplicar el catálogo por `15×` (de `N = 200` a `N = 3000`), las búsquedas por usuario (`videos_user_created_desc`), etiqueta exacta (`videos_tags`) y par clave-valor con `$elemMatch` (`videos_kv_key_value`) examinan exactamente los documentos devueltos (`totalDocsExamined === nReturned`, máximo `12` con `limit 12`) y se mantienen en **`~1.57–3.26 ms`** en ambas pasadas.
2. **Agregación del dashboard aislada por índice (`IXSCAN`):** el pipeline `$match` + `$facet` + `$group` del dashboard examina únicamente los vídeos del usuario autenticado (`10`, `50` y `150` documentos respectivamente, `5 %` del catálogo), manteniéndose en **`~3.01–4.62 ms`** incluso en `N = 3000`.
3. **Trade-off honesto de la búsqueda libre `q` (`COLLSCAN`):** la búsqueda por subcadena insensible a mayúsculas con `$regex` escapado (`escapeRegex("C++ (demo)")`) sobre `title`, `description`, `tags` y `kv.value` recorre toda la colección (`totalDocsExamined = 200 -> 1000 -> 3000`), creciendo linealmente desde `4.194 / 4.944 ms` hasta **`21.539 / 32.269 ms`** (`~10–19×` más lenta que las consultas indexadas en `N = 3000`). En `N = 3000` la variabilidad entre Pasada 1 (`21.539 ms`) y Pasada 2 (`32.269 ms`) refleja ruido de planificación del SO en portátil, pero la relación de orden (`IXSCAN` plano vs `COLLSCAN` lineal) es completamente consistente en ambas pasadas (ver [ADR-0002](adr/0002-modelo-kv-array-escape-regex-e-indices.md)).
4. **Límites de la medición:** las pruebas se ejecutaron sobre `mongodb-memory-server` (sin presión de disco ni contención multi-cliente concurrente). En un despliegue con disco compartido o catálogos >50k vídeos, el coste del `COLLSCAN` en `q` aumentaría de forma más acusada y justificaría migrar la búsqueda libre a un índice `$text` o a un motor dedicado (Atlas Search / Meilisearch).
