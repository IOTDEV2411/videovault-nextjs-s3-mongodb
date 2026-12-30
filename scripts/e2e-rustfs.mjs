import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  GetBucketCorsCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { MongoClient } from "mongodb";

const APP_URL = "http://127.0.0.1:3000";
const MONGODB_URI = "mongodb://127.0.0.1:27017";
const MONGODB_DB = "videovault_smoke";
const RUSTFS_ENDPOINT = "http://127.0.0.1:9000";
const RUSTFS_REGION = "us-east-1";
const RUSTFS_ACCESS_KEY = process.env.RUSTFS_ACCESS_KEY || "rustfsadmin";
const RUSTFS_SECRET_KEY = process.env.RUSTFS_SECRET_KEY || "rustfsadmin";
const RUSTFS_BUCKET = "videos";
const TEMP_JWT_SECRET = randomBytes(32).toString("hex");

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function buildMinimalMp4Buffer(sizeBytes = 4096) {
  const buf = Buffer.alloc(sizeBytes, 0);
  buf.writeUInt32BE(24, 0);
  buf.write("ftyp", 4, "ascii");
  buf.write("isom", 8, "ascii");
  buf.writeUInt32BE(512, 12);
  buf.write("isom", 16, "ascii");
  buf.write("iso2", 20, "ascii");
  buf.writeUInt32BE(sizeBytes - 24, 24);
  buf.write("free", 28, "ascii");
  return buf;
}

function extractCorsHeaders(headers) {
  const out = {};
  for (const [k, v] of headers.entries()) {
    if (
      k.toLowerCase().startsWith("access-control-") ||
      k.toLowerCase() === "vary"
    ) {
      out[k] = v;
    }
  }
  return out;
}

function startNextServer() {
  const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
  const child = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", "3000"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      MONGODB_URI,
      MONGODB_DB,
      APP_URL,
      RUSTFS_ENDPOINT,
      RUSTFS_REGION,
      RUSTFS_ACCESS_KEY,
      RUSTFS_SECRET_KEY,
      RUSTFS_BUCKET,
      JWT_SECRET: TEMP_JWT_SECRET,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const serverLogs = [];
  child.stdout.on("data", (chunk) => serverLogs.push(chunk.toString("utf8")));
  child.stderr.on("data", (chunk) => serverLogs.push(chunk.toString("utf8")));

  return { child, serverLogs };
}

function stopProcessTree(child) {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
}

async function waitForHealth(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${APP_URL}/api/health`);
      if (res.status === 200 || res.status === 503) {
        return res;
      }
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Timeout esperando a que next start responda en /api/health");
}

async function main() {
  const mongoClient = new MongoClient(MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
  });
  await mongoClient.connect();
  await mongoClient.db(MONGODB_DB).dropDatabase();

  const s3 = new S3Client({
    endpoint: RUSTFS_ENDPOINT,
    region: RUSTFS_REGION,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: RUSTFS_ACCESS_KEY,
      secretAccessKey: RUSTFS_SECRET_KEY,
    },
  });

  const { child, serverLogs } = startNextServer();

  try {
    console.log("1) Esperando next start en http://127.0.0.1:3000 ...");
    const healthRes = await waitForHealth();
    const healthBody = await healthRes.json();
    console.log(
      `GET /api/health -> HTTP ${healthRes.status} | body=${JSON.stringify(healthBody)}`,
    );
    assert(healthRes.status === 200, "GET /api/health debe devolver 200");

    // 2) GET /api/auth/me anonimo
    const anonMeRes = await fetch(`${APP_URL}/api/auth/me`);
    const anonMeBody = await anonMeRes.json();
    console.log(
      `GET /api/auth/me (anon) -> HTTP ${anonMeRes.status} | body=${JSON.stringify(anonMeBody)}`,
    );
    assert(
      anonMeRes.status === 200 &&
        anonMeBody.authenticated === false &&
        anonMeBody.user === null,
      "GET /api/auth/me anonimo debe devolver 200 { authenticated: false, user: null }",
    );

    // 3) POST /api/auth/register -> 201 + cookie + duplicado 409
    const regRes = await fetch(`${APP_URL}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: APP_URL,
      },
      body: JSON.stringify({
        name: "Usuario E2E",
        email: "e2e@videovault.local",
        password: "PasswordSegura123",
      }),
    });
    const setCookie = regRes.headers.get("set-cookie") || "";
    const regBody = await regRes.json();
    console.log(
      `POST /api/auth/register -> HTTP ${regRes.status} | Set-Cookie=${setCookie.replace(/videovault_session=[^;]+/, "videovault_session=<JWT_REDACTED>")}`,
    );
    assert(
      regRes.status === 201 && typeof regBody.user?.id === "string",
      "POST /api/auth/register debe devolver 201 con user.id",
    );
    assert(
      setCookie.toLowerCase().includes("httponly") &&
        setCookie.toLowerCase().includes("samesite=lax") &&
        !setCookie.toLowerCase().includes("; secure"),
      "Cookie debe incluir HttpOnly, SameSite=Lax y NO Secure en http://",
    );
    const cookieMatch = setCookie.match(/videovault_session=([^;]+)/);
    assert(cookieMatch?.[1], "Cookie videovault_session ausente");
    const cookieHeader = `videovault_session=${cookieMatch[1]}`;

    const dupRes = await fetch(`${APP_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: APP_URL },
      body: JSON.stringify({
        name: "Usuario Duplicado",
        email: "e2e@videovault.local",
        password: "PasswordSegura123",
      }),
    });
    const dupBody = await dupRes.json();
    console.log(
      `POST /api/auth/register (duplicado) -> HTTP ${dupRes.status} | body=${JSON.stringify(dupBody)}`,
    );
    assert(dupRes.status === 409, "Registro duplicado debe devolver 409");

    // 4) POST /api/videos/presign-upload -> 201 + verificar PutBucketCors real
    const payload = buildMinimalMp4Buffer(4096);
    const presignRes = await fetch(`${APP_URL}/api/videos/presign-upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
        Origin: APP_URL,
      },
      body: JSON.stringify({
        filename: "demo-rustfs-e2e.mp4",
        contentType: "video/mp4",
        sizeBytes: payload.length,
      }),
    });
    const presignBody = await presignRes.json();
    console.log(
      `POST /api/videos/presign-upload -> HTTP ${presignRes.status} | s3Key=${presignBody.s3Key} | expiresInSeconds=${presignBody.expiresInSeconds}`,
    );
    assert(presignRes.status === 201, `Presign falló: ${JSON.stringify(presignBody)}`);

    try {
      const corsRes = await s3.send(
        new GetBucketCorsCommand({ Bucket: RUSTFS_BUCKET }),
      );
      console.log(
        `GetBucketCors (${RUSTFS_BUCKET}) -> OK | rules=${JSON.stringify(corsRes.CORSRules)}`,
      );
    } catch (corsReadErr) {
      console.log(
        `GetBucketCors (${RUSTFS_BUCKET}) -> ERROR ${corsReadErr?.name || corsReadErr?.Code}: ${corsReadErr?.message}`,
      );
    }

    // 5) Preflights CORS reales (OPTIONS) contra uploadUrl para PUT y GET/Range
    const optPutRes = await fetch(presignBody.uploadUrl, {
      method: "OPTIONS",
      headers: {
        Origin: APP_URL,
        "Access-Control-Request-Method": "PUT",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    console.log(
      `OPTIONS (PUT/content-type) -> HTTP ${optPutRes.status} | headers=${JSON.stringify(extractCorsHeaders(optPutRes.headers))}`,
    );

    const optGetRes = await fetch(presignBody.uploadUrl, {
      method: "OPTIONS",
      headers: {
        Origin: APP_URL,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "range",
      },
    });
    console.log(
      `OPTIONS (GET/range) -> HTTP ${optGetRes.status} | headers=${JSON.stringify(extractCorsHeaders(optGetRes.headers))}`,
    );

    // 6) PUT directo a RustFS con payload MP4 4 KB
    const putRes = await fetch(presignBody.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        Origin: APP_URL,
      },
      body: payload,
    });
    console.log(
      `PUT directo RustFS -> HTTP ${putRes.status} | ETag=${putRes.headers.get("etag")} | cors=${JSON.stringify(extractCorsHeaders(putRes.headers))}`,
    );
    assert(putRes.status === 200, `PUT directo a RustFS devolvió ${putRes.status}`);

    // 7) POST /api/videos mintiendo sizeBytes: 999999999 -> debe persistir 4096 real
    const videoTitle = "Demo E2E RustFS C++";
    const createRes = await fetch(`${APP_URL}/api/videos`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
        Origin: APP_URL,
      },
      body: JSON.stringify({
        s3Key: presignBody.s3Key,
        title: videoTitle,
        description: "Prueba E2E real contra RustFS 1.0.7 y MongoDB",
        tags: ["rustfs", "e2e"],
        kv: [{ key: "entorno", value: "smoke-local" }],
        sizeBytes: 999999999,
      }),
    });
    const createBody = await createRes.json();
    console.log(
      `POST /api/videos (sizeBytes mentido=999999999) -> HTTP ${createRes.status} | id=${createBody.video?.id} | persistedSizeBytes=${createBody.video?.sizeBytes} | contentType=${createBody.video?.contentType}`,
    );
    assert(createRes.status === 201, `POST /api/videos falló: ${JSON.stringify(createBody)}`);
    assert(
      createBody.video.sizeBytes === payload.length,
      `Se esperaba sizeBytes=${payload.length} leído por HeadObject, recibido ${createBody.video.sizeBytes}`,
    );
    const videoId = createBody.video.id;

    // 8) GET / verifica que el video recien subido aparece visible (no congelado)
    const homeRes = await fetch(`${APP_URL}/`);
    const homeHtml = await homeRes.text();
    const visibleOnHome = homeHtml.includes(videoTitle);
    console.log(
      `GET / -> HTTP ${homeRes.status} | videoVisibleEnHTML=${visibleOnHome}`,
    );
    assert(
      homeRes.status === 200 && visibleOnHome,
      "GET / debe mostrar el vídeo recién subido dinámicamente",
    );

    // 9) GET /api/videos?q=...&tag=...&kvKey=...&kvValue=...
    const searchUrl = `${APP_URL}/api/videos?q=${encodeURIComponent("C++")}&tag=rustfs&kvKey=entorno&kvValue=smoke-local`;
    const searchRes = await fetch(searchUrl);
    const searchBody = await searchRes.json();
    console.log(
      `GET /api/videos (q+tag+kv) -> HTTP ${searchRes.status} | total=${searchBody.total} | matchedId=${searchBody.items?.[0]?.id}`,
    );
    assert(
      searchRes.status === 200 &&
        searchBody.total === 1 &&
        searchBody.items[0].id === videoId,
      "Búsqueda combinada debe devolver el vídeo",
    );

    // 10) GET /api/videos/[id]/play + GET Range: bytes=0-31 contra playUrl
    const playRes = await fetch(`${APP_URL}/api/videos/${videoId}/play`);
    const playBody = await playRes.json();
    console.log(
      `GET /api/videos/${videoId}/play -> HTTP ${playRes.status} | Cache-Control=${playRes.headers.get("cache-control")} | expiresInSeconds=${playBody.expiresInSeconds}`,
    );
    assert(
      playRes.status === 200 &&
        playRes.headers.get("cache-control")?.includes("no-store") &&
        playBody.playUrl,
      "Play debe devolver 200 + Cache-Control: no-store + playUrl",
    );

    const rangeRes = await fetch(playBody.playUrl, {
      method: "GET",
      headers: {
        Origin: APP_URL,
        Range: "bytes=0-31",
      },
    });
    const rangeBytes = Buffer.from(await rangeRes.arrayBuffer());
    console.log(
      `GET playUrl (Range: bytes=0-31) -> HTTP ${rangeRes.status} | Accept-Ranges=${rangeRes.headers.get("accept-ranges")} | Content-Range=${rangeRes.headers.get("content-range")} | Content-Length=${rangeRes.headers.get("content-length")} | receivedBytes=${rangeBytes.length} | ftyp=${rangeBytes.subarray(4, 8).toString("ascii")} | cors=${JSON.stringify(extractCorsHeaders(rangeRes.headers))}`,
    );
    assert(
      rangeRes.status === 206 &&
        rangeBytes.length === 32 &&
        rangeBytes.subarray(4, 8).toString("ascii") === "ftyp",
      "GET con Range debe devolver 206 Partial Content con los 32 bytes y cabecera ftyp",
    );

    // 11) GET /api/dashboard
    const dashRes = await fetch(`${APP_URL}/api/dashboard`, {
      headers: { Cookie: cookieHeader },
    });
    const dashBody = await dashRes.json();
    console.log(
      `GET /api/dashboard -> HTTP ${dashRes.status} | totalVideos=${dashBody.totalVideos} | totalBytes=${dashBody.totalBytes} | topTags=${JSON.stringify(dashBody.topTags)}`,
    );
    assert(
      dashRes.status === 200 &&
        dashBody.totalVideos === 1 &&
        dashBody.totalBytes === payload.length,
      "Dashboard debe devolver totalVideos=1 y totalBytes=4096",
    );

    // 12) DELETE /api/videos/[id] + HeadObject directo + listado en 0
    const delRes = await fetch(`${APP_URL}/api/videos/${videoId}`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader, Origin: APP_URL },
    });
    const delBody = await delRes.json();
    console.log(
      `DELETE /api/videos/${videoId} -> HTTP ${delRes.status} | body=${JSON.stringify(delBody)}`,
    );
    assert(delRes.status === 200 && delBody.ok === true, "DELETE debe devolver 200");

    let headAfterDeleteStatus = "STILL_EXISTS";
    try {
      await s3.send(
        new HeadObjectCommand({ Bucket: RUSTFS_BUCKET, Key: presignBody.s3Key }),
      );
    } catch (headErr) {
      headAfterDeleteStatus = `GONE (${headErr?.$metadata?.httpStatusCode ?? headErr?.name})`;
    }
    console.log(`HeadObject directo tras DELETE -> ${headAfterDeleteStatus}`);
    assert(
      headAfterDeleteStatus.startsWith("GONE"),
      "El objeto debe haber sido eliminado de RustFS",
    );

    const afterListRes = await fetch(`${APP_URL}/api/videos`);
    const afterListBody = await afterListRes.json();
    console.log(
      `GET /api/videos tras DELETE -> HTTP ${afterListRes.status} | total=${afterListBody.total}`,
    );
    assert(afterListBody.total === 0, "El catálogo debe quedar en 0 tras DELETE");

    // 13) Errores 400/404 y redireccion proxy.ts en /subir sin cookie
    const missingObjectId = "507f1f77bcf86cd799439099";
    const pageMissingRes = await fetch(`${APP_URL}/videos/${missingObjectId}`);
    const pageMissingHtml = await pageMissingRes.text();
    const pageMissingHasNotFoundUi =
      pageMissingHtml.includes("404 · Recurso no encontrado") &&
      pageMissingHtml.includes("noindex");
    const apiBadIdRes = await fetch(`${APP_URL}/api/videos/id-invalido`);
    const apiMissingRes = await fetch(`${APP_URL}/api/videos/${missingObjectId}`);
    const proxySubirRes = await fetch(`${APP_URL}/subir`, {
      redirect: "manual",
    });
    console.log(
      `GET /videos/${missingObjectId} -> HTTP ${pageMissingRes.status} | notFoundUI+noindex=${pageMissingHasNotFoundUi} (nota: app/videos/[id]/loading.tsx activa streaming HTTP 200 antes de notFound())`,
    );
    console.log(`GET /api/videos/id-invalido -> HTTP ${apiBadIdRes.status}`);
    console.log(
      `GET /api/videos/${missingObjectId} -> HTTP ${apiMissingRes.status}`,
    );
    console.log(
      `GET /subir (sin cookie, proxy.ts) -> HTTP ${proxySubirRes.status} | Location=${proxySubirRes.headers.get("location")}`,
    );

    assert(
      pageMissingRes.status === 404 ||
        (pageMissingRes.status === 200 && pageMissingHasNotFoundUi),
      "Página /videos/<inexistente> debe devolver 404 o streaming 200 con noindex y UI not-found",
    );
    assert(apiBadIdRes.status === 400, "API /api/videos/id-invalido debe devolver 400");
    assert(apiMissingRes.status === 404, "API /api/videos/<inexistente> debe devolver 404");
    assert(
      (proxySubirRes.status === 307 || proxySubirRes.status === 302) &&
        proxySubirRes.headers.get("location")?.includes("/login?next=%2Fsubir"),
      "proxy.ts debe redirigir /subir sin cookie a /login?next=%2Fsubir",
    );

    console.log("E2E_RUSTFS_RESULT=PASS");
  } catch (error) {
    console.error("E2E_RUSTFS_ERROR:", error);
    if (serverLogs.length > 0) {
      console.error("=== NEXT SERVER LOGS ===\n" + serverLogs.join(""));
    }
    process.exitCode = 1;
  } finally {
    stopProcessTree(child);
    await mongoClient.db(MONGODB_DB).dropDatabase().catch(() => undefined);
    await mongoClient.close().catch(() => undefined);
    s3.destroy();
  }
}

await main();
