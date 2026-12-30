# ADR-0001: URLs prefirmadas S3 contra RustFS 1.0.7, CORS nativo, `HeadObject` y orden de borrado

- **Estado:** Aceptada
- **Fecha:** 2026-12-30

## Contexto

VideoVault necesita subir archivos de vídeo de hasta `500 MB` y reproducirlos en el elemento `<video>` HTML5 con *seeking* (peticiones HTTP `Range`). Hacer pasar el binario por los Route Handlers de Next.js saturaría la memoria y el ancho de banda del servidor de aplicación, además de duplicar la latencia.

Adicionalmente, al inspeccionar el entorno local y la imagen `rustfs/rustfs:1.0.7`, se detectaron tres detalles críticos de integración:

1. **Discrepancia de puertos frente al `README.md` inicial del curso:** el borrador inicial indicaba `RUSTFS_ENDPOINT=http://localhost:9001`, pero `rustfs/rustfs:1.0.7` expone nativamente la **API S3 en `:9000`** y la **Consola web en `:9001`** (healthcheck en `http://localhost:9000/health/ready`).
2. **Aislamiento Docker:** en la máquina existía otro contenedor RustFS (`documents-rustfs-1` de otra tarea), por lo que era imprescindible aislar contenedor y volumen.
3. **Checksums automáticos en AWS SDK v3 (`>= 3.729`) y CORS:** las versiones recientes de `@aws-sdk/client-s3` (`3.1199.0`) añaden por defecto parámetros/cabeceras CRC32 a URLs prefirmadas `PUT` que rompen subidas directas desde navegador cuando el servidor S3 o el preflight CORS no los espera.

## Decisión

1. **URLs prefirmadas en ambos sentidos (`@aws-sdk/client-s3@3.1199.0` + `@aws-sdk/s3-request-presigner@3.1199.0`):**
   - Subida: `POST /api/videos/presign-upload` genera una URL prefirmada `PUT` (TTL `300 s`) con clave aislada por propietario `users/<userId>/<uuid>-<safeFilename>`. El navegador realiza el `PUT` directo a RustFS con `XMLHttpRequest` (`xhr.upload.onprogress`).
   - Reproducción: `GET /api/videos/[id]/play` genera una URL prefirmada `GET` (TTL `300 s`, `Cache-Control: no-store`) usada directamente por `<video src={playUrl}>`.
   - Las credenciales `RUSTFS_ACCESS_KEY` y `RUSTFS_SECRET_KEY` residen exclusivamente en servidor (cero `NEXT_PUBLIC_*`).
2. **Puertos nativos (Opción A) y servicio Docker aislado (`compose.yaml`):**
   - Servicio dedicado `videovault-rustfs` (`rustfs/rustfs:1.0.7`) con volumen propio `videovault_rustfs_data`, mapeando `127.0.0.1:9000:9000` (API S3, `RUSTFS_ENDPOINT=http://127.0.0.1:9000`) y `127.0.0.1:9001:9001` (Consola web).
3. **Configuración del cliente S3 (`lib/storage/s3.ts`):**
   - `forcePathStyle: true` (obligatorio para endpoints S3 locales sin subdominios).
   - `requestChecksumCalculation: "WHEN_REQUIRED"` y `responseChecksumValidation: "WHEN_REQUIRED"` para evitar firmas CRC32 incompatibles en subidas directas desde navegador.
   - Timeout de control (`5000 ms`) con `AbortSignal.timeout` en `headObject`, `ensureBucketWithCors`, `deleteObject` y `pingStorage` para que `/api/health` falle rápido si RustFS cae.
4. **Inicialización idempotente del bucket `videos` + `PutBucketCors` nativo:**
   - `ensureBucketWithCors()` ejecuta `HeadBucket` → `CreateBucket` (tolerando `BucketAlreadyOwnedByYou`/`BucketAlreadyExists`) → `PutBucketCors` permitiendo `GET`, `PUT`, `HEAD`, orígenes derivados de `APP_URL` (más par loopback `127.0.0.1`/`localhost` en desarrollo), `AllowedHeaders: ["Content-Type", "Range"]` y `ExposeHeaders: ["Accept-Ranges", "Content-Range", "Content-Length", "ETag"]`.
   - Verificado empíricamente contra `rustfs/rustfs:1.0.7` real (`scripts/e2e-rustfs.mjs`): `PutBucketCors` responde OK nativamente, los preflights `OPTIONS` devuelven `200`, `PUT` directo responde `200` y `GET` con `Range: bytes=0-31` responde `206 Partial Content`.
5. **Integridad de persistencia (`HeadObject`) y orden seguro en `DELETE`:**
   - En `POST /api/videos` se comprueba `isOwnedVideoKey(user.id, s3Key)` (`403` si es ajeno) y se ejecuta `HeadObject` en RustFS (`404 STORAGE_OBJECT_NOT_FOUND` si el binario no existe), guardando en MongoDB el `sizeBytes` y `contentType` reales reportados por S3 (nunca el valor enviado por el cliente).
   - En `DELETE /api/videos/[id]` se comprueba primero existencia (`404`) y propiedad (`403`) **antes** de tocar S3; después se borra el objeto en S3 (`deleteObject`, tolerando `NoSuchKey`/`404`) y por último el documento en MongoDB.

## Consecuencias

- **Positivas:** el servidor Next.js no procesa binarios pesados; no se pueden registrar vídeos inexistentes ni falsificar cuotas de almacenamiento; un usuario no propietario nunca puede provocar un borrado en S3; el reproductor HTML5 soporta *seeking* nativo (`206 Partial Content`).
- **Trade-offs / Riesgos asumidos:** si un usuario sube el binario a RustFS y abandona antes de completar `POST /api/videos`, puede quedar un objeto huérfano en el bucket (mitigable en evolución futura con una política de expiración *lifecycle* o tarea de limpieza periódica). Además, el cambio de puerto `:9001` → `:9000` respecto al enunciado inicial exige documentarse con claridad en `README.md` y `.env.example`.
