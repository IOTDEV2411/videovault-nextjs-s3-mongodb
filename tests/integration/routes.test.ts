import { ObjectId } from "mongodb";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as logoutHandler } from "@/app/api/auth/logout/route";
import { GET as meHandler } from "@/app/api/auth/me/route";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { GET as dashboardHandler } from "@/app/api/dashboard/route";
import { GET as healthHandler } from "@/app/api/health/route";
import { GET as playVideoHandler } from "@/app/api/videos/[id]/play/route";
import {
  DELETE as deleteVideoHandler,
  GET as getVideoHandler,
  PATCH as patchVideoHandler,
} from "@/app/api/videos/[id]/route";
import { POST as presignUploadHandler } from "@/app/api/videos/presign-upload/route";
import {
  GET as listVideosHandler,
  POST as createVideoHandler,
} from "@/app/api/videos/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { closeMongoClientForTests } from "@/lib/mongodb";
import { setStorageServiceForTests } from "@/lib/storage";
import { buildVideoObjectKey } from "@/lib/storage/keys";
import { InMemoryStorageService } from "@/tests/helpers/mock-storage";
import {
  startMemoryMongo,
  type TestMongoContext,
} from "@/tests/helpers/mongo-memory";

const APP_URL = "http://127.0.0.1:3000";
const JWT_SECRET = "secreto-de-integracion-rutas-con-mas-de-32-caracteres";

function extractSessionCookiePair(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  expect(setCookie).toBeTruthy();
  const match = setCookie?.match(
    new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`),
  );
  expect(match?.[1]).toBeTruthy();
  return `${SESSION_COOKIE_NAME}=${match?.[1] ?? ""}`;
}

function makeJsonRequest(
  path: string,
  method: string,
  body?: unknown,
  cookie?: string,
): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (cookie) {
    headers.set("Cookie", cookie);
  }
  return new Request(`${APP_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function registerAndGetCookie(
  name: string,
  email: string,
  password = "Password123",
): Promise<{ cookie: string; userId: string }> {
  const res = await registerHandler(
    makeJsonRequest("/api/auth/register", "POST", { name, email, password }),
  );
  expect(res.status).toBe(201);
  const cookie = extractSessionCookiePair(res);
  const data = (await res.json()) as { user: { id: string } };
  return { cookie, userId: data.user.id };
}

describe("API Route Handlers integration (MongoDB memory + InMemoryStorageService)", () => {
  let ctx: TestMongoContext;
  let mockStorage: InMemoryStorageService;
  const savedEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const key of [
      "MONGODB_URI",
      "MONGODB_DB",
      "APP_URL",
      "JWT_SECRET",
      "RUSTFS_ENDPOINT",
      "RUSTFS_ACCESS_KEY",
      "RUSTFS_SECRET_KEY",
      "RUSTFS_BUCKET",
    ]) {
      savedEnv[key] = process.env[key];
    }

    ctx = await startMemoryMongo("videovault_routes_test");
    mockStorage = new InMemoryStorageService();
    setStorageServiceForTests(mockStorage);

    process.env.MONGODB_URI = ctx.uri;
    process.env.MONGODB_DB = ctx.dbName;
    process.env.APP_URL = APP_URL;
    process.env.JWT_SECRET = JWT_SECRET;
  }, 30_000);

  afterAll(async () => {
    setStorageServiceForTests(null);
    await ctx.stop();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }, 15_000);

  beforeEach(async () => {
    await ctx.clearDatabase();
    mockStorage.clear();
    process.env.MONGODB_URI = ctx.uri;
    process.env.MONGODB_DB = ctx.dbName;
  });

  describe("GET /api/health", () => {
    it("returns 200 when MongoDB and S3 storage are healthy and 503 on failure without leaking secrets", async () => {
      const okRes = await healthHandler();
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("cache-control")).toBe("no-store");
      await expect(okRes.json()).resolves.toMatchObject({
        status: "ok",
        checks: { mongodb: "ok", storage: "ok" },
      });

      mockStorage.healthy = false;
      const degradedStorage = await healthHandler();
      expect(degradedStorage.status).toBe(503);
      const storageBody = await degradedStorage.json();
      expect(storageBody).toMatchObject({
        status: "degraded",
        checks: { mongodb: "ok", storage: "error" },
      });
      expect(JSON.stringify(storageBody)).not.toContain("mongodb://");

      mockStorage.healthy = true;
      await closeMongoClientForTests();
      process.env.MONGODB_URI = "mongodb://127.0.0.1:1";
      const degradedMongo = await healthHandler();
      expect(degradedMongo.status).toBe(503);
      const mongoBody = await degradedMongo.json();
      expect(mongoBody).toMatchObject({
        status: "degraded",
        checks: { mongodb: "error", storage: "ok" },
      });
      expect(JSON.stringify(mongoBody)).not.toContain("127.0.0.1:1");
      await closeMongoClientForTests();
    }, 15_000);
  });

  describe("Auth routes (/api/auth/*)", () => {
    it("handles register, duplicate 409, login 200/401, me 200 anonymous/auth and logout", async () => {
      const anonMe = await meHandler(makeJsonRequest("/api/auth/me", "GET"));
      expect(anonMe.status).toBe(200);
      await expect(anonMe.json()).resolves.toEqual({
        authenticated: false,
        user: null,
      });

      const registerRes = await registerHandler(
        makeJsonRequest("/api/auth/register", "POST", {
          name: "Ana Pérez",
          email: "ana@example.com",
          password: "Password123",
        }),
      );
      expect(registerRes.status).toBe(201);
      const setCookie = registerRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(setCookie.toLowerCase()).toContain("httponly");
      expect(setCookie.toLowerCase()).toContain("samesite=lax");

      const registeredBody = (await registerRes.json()) as {
        user: Record<string, unknown>;
      };
      expect("passwordHash" in registeredBody.user).toBe(false);
      expect(registeredBody.user.email).toBe("ana@example.com");

      const dupRes = await registerHandler(
        makeJsonRequest("/api/auth/register", "POST", {
          name: "Otra Ana",
          email: "ANA@example.com",
          password: "Password123",
        }),
      );
      expect(dupRes.status).toBe(409);
      await expect(dupRes.json()).resolves.toMatchObject({
        error: { code: "EMAIL_ALREADY_EXISTS" },
      });

      const badLogin = await loginHandler(
        makeJsonRequest("/api/auth/login", "POST", {
          email: "ana@example.com",
          password: "WrongPassword",
        }),
      );
      expect(badLogin.status).toBe(401);
      await expect(badLogin.json()).resolves.toMatchObject({
        error: { code: "INVALID_CREDENTIALS" },
      });

      const loginRes = await loginHandler(
        makeJsonRequest("/api/auth/login", "POST", {
          email: "ana@example.com",
          password: "Password123",
        }),
      );
      expect(loginRes.status).toBe(200);
      const cookie = extractSessionCookiePair(loginRes);

      const authMe = await meHandler(
        makeJsonRequest("/api/auth/me", "GET", undefined, cookie),
      );
      expect(authMe.status).toBe(200);
      await expect(authMe.json()).resolves.toMatchObject({
        authenticated: true,
        user: { email: "ana@example.com", name: "Ana Pérez" },
      });

      const logoutRes = await logoutHandler(
        makeJsonRequest("/api/auth/logout", "POST", undefined, cookie),
      );
      expect(logoutRes.status).toBe(200);
      await expect(logoutRes.json()).resolves.toEqual({ ok: true });
      expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
    });
  });

  describe("Videos, Presign, Play, Dashboard and Owner-only DELETE order", () => {
    it("enforces auth, presign, HeadObject truth, search, PATCH, play, dashboard and DELETE S3-before-DB order", async () => {
      const owner = await registerAndGetCookie("Propietario", "owner@demo.es");
      const other = await registerAndGetCookie("Otro Usuario", "other@demo.es");

      const anonPresign = await presignUploadHandler(
        makeJsonRequest("/api/videos/presign-upload", "POST", {
          filename: "clip.mp4",
          contentType: "video/mp4",
          sizeBytes: 1024,
        }),
      );
      expect(anonPresign.status).toBe(401);

      const presignRes = await presignUploadHandler(
        makeJsonRequest(
          "/api/videos/presign-upload",
          "POST",
          {
            filename: "Demo RustFS.mp4",
            contentType: "video/mp4",
            sizeBytes: 2048,
          },
          owner.cookie,
        ),
      );
      expect(presignRes.status).toBe(201);
      const presignData = (await presignRes.json()) as {
        uploadUrl: string;
        s3Key: string;
        contentType: string;
        expiresInSeconds: number;
        maxSizeBytes: number;
      };
      expect(presignData.s3Key.startsWith(`users/${owner.userId}/`)).toBe(true);
      expect(presignData.contentType).toBe("video/mp4");
      expect(presignData.maxSizeBytes).toBe(500 * 1024 * 1024);
      expect(mockStorage.ensureBucketCalls).toBeGreaterThanOrEqual(1);

      const anonCreate = await createVideoHandler(
        makeJsonRequest("/api/videos", "POST", {
          s3Key: presignData.s3Key,
          title: "Sin sesión",
        }),
      );
      expect(anonCreate.status).toBe(401);

      const foreignKeyCreate = await createVideoHandler(
        makeJsonRequest(
          "/api/videos",
          "POST",
          {
            s3Key: buildVideoObjectKey(other.userId, "ajeno.mp4"),
            title: "Clave ajena",
          },
          owner.cookie,
        ),
      );
      expect(foreignKeyCreate.status).toBe(403);
      await expect(foreignKeyCreate.json()).resolves.toMatchObject({
        error: { code: "FORBIDDEN" },
      });

      const missingHeadCreate = await createVideoHandler(
        makeJsonRequest(
          "/api/videos",
          "POST",
          {
            s3Key: presignData.s3Key,
            title: "Sin subir todavía",
          },
          owner.cookie,
        ),
      );
      expect(missingHeadCreate.status).toBe(404);
      await expect(missingHeadCreate.json()).resolves.toMatchObject({
        error: { code: "STORAGE_OBJECT_NOT_FOUND" },
      });

      mockStorage.putFakeObject(presignData.s3Key, {
        contentLength: 987654,
        contentType: "video/mp4",
      });

      const createRes = await createVideoHandler(
        makeJsonRequest(
          "/api/videos",
          "POST",
          {
            s3Key: presignData.s3Key,
            title: "Demo C++ (RustFS)",
            description: "Subida verificada con HeadObject",
            tags: ["RustFS", "S3"],
            kv: [{ key: "proyecto", value: "videovault" }],
            sizeBytes: 1,
          },
          owner.cookie,
        ),
      );
      expect(createRes.status).toBe(201);
      const { video } = (await createRes.json()) as {
        video: {
          id: string;
          s3Key: string;
          sizeBytes: number;
          contentType: string;
          tags: string[];
        };
      };
      expect(video.sizeBytes).toBe(987654);
      expect(video.contentType).toBe("video/mp4");
      expect(video.tags).toEqual(["rustfs", "s3"]);

      const searchByQ = await listVideosHandler(
        makeJsonRequest("/api/videos?q=C%2B%2B&tag=rustfs&kvKey=proyecto&kvValue=videovault", "GET"),
      );
      expect(searchByQ.status).toBe(200);
      const searchBody = (await searchByQ.json()) as {
        items: Array<{ id: string }>;
        total: number;
      };
      expect(searchBody.total).toBe(1);
      expect(searchBody.items[0]?.id).toBe(video.id);

      const anonMine = await listVideosHandler(
        makeJsonRequest("/api/videos?scope=mine", "GET"),
      );
      expect(anonMine.status).toBe(401);

      const authMine = await listVideosHandler(
        makeJsonRequest("/api/videos?scope=mine", "GET", undefined, owner.cookie),
      );
      expect(authMine.status).toBe(200);
      await expect(authMine.json()).resolves.toMatchObject({ total: 1 });

      const getDetail = await getVideoHandler(
        makeJsonRequest(`/api/videos/${video.id}`, "GET"),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(getDetail.status).toBe(200);

      const playRes = await playVideoHandler(
        makeJsonRequest(`/api/videos/${video.id}/play`, "GET"),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(playRes.status).toBe(200);
      expect(playRes.headers.get("cache-control")).toBe("no-store");
      await expect(playRes.json()).resolves.toMatchObject({
        contentType: "video/mp4",
        sizeBytes: 987654,
        expiresInSeconds: 300,
      });

      const anonDashboard = await dashboardHandler(
        makeJsonRequest("/api/dashboard", "GET"),
      );
      expect(anonDashboard.status).toBe(401);

      const ownerDashboard = await dashboardHandler(
        makeJsonRequest("/api/dashboard", "GET", undefined, owner.cookie),
      );
      expect(ownerDashboard.status).toBe(200);
      expect(ownerDashboard.headers.get("cache-control")).toBe("no-store");
      await expect(ownerDashboard.json()).resolves.toMatchObject({
        totalVideos: 1,
        totalBytes: 987654,
      });

      const anonPatch = await patchVideoHandler(
        makeJsonRequest(`/api/videos/${video.id}`, "PATCH", {
          title: "Sin auth",
        }),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(anonPatch.status).toBe(401);

      const otherPatch = await patchVideoHandler(
        makeJsonRequest(
          `/api/videos/${video.id}`,
          "PATCH",
          { title: "Intruso" },
          other.cookie,
        ),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(otherPatch.status).toBe(403);

      const missingId = new ObjectId().toHexString();
      const missingPatch = await patchVideoHandler(
        makeJsonRequest(
          `/api/videos/${missingId}`,
          "PATCH",
          { title: "Inexistente" },
          owner.cookie,
        ),
        { params: Promise.resolve({ id: missingId }) },
      );
      expect(missingPatch.status).toBe(404);

      const okPatch = await patchVideoHandler(
        makeJsonRequest(
          `/api/videos/${video.id}`,
          "PATCH",
          { title: "Título actualizado", tags: ["editado"] },
          owner.cookie,
        ),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(okPatch.status).toBe(200);
      await expect(okPatch.json()).resolves.toMatchObject({
        video: { title: "Título actualizado", tags: ["editado"] },
      });

      const deleteSpy = vi.spyOn(mockStorage, "deleteObject");

      const anonDelete = await deleteVideoHandler(
        makeJsonRequest(`/api/videos/${video.id}`, "DELETE"),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(anonDelete.status).toBe(401);
      expect(deleteSpy).not.toHaveBeenCalled();

      const otherDelete = await deleteVideoHandler(
        makeJsonRequest(
          `/api/videos/${video.id}`,
          "DELETE",
          undefined,
          other.cookie,
        ),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(otherDelete.status).toBe(403);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(mockStorage.hasObject(video.s3Key)).toBe(true);

      const missingDelete = await deleteVideoHandler(
        makeJsonRequest(
          `/api/videos/${missingId}`,
          "DELETE",
          undefined,
          owner.cookie,
        ),
        { params: Promise.resolve({ id: missingId }) },
      );
      expect(missingDelete.status).toBe(404);
      expect(deleteSpy).not.toHaveBeenCalled();

      let dbStillHadDocWhenDeletingS3 = false;
      deleteSpy.mockImplementationOnce(async (key: string) => {
        const docDuringS3Delete = await ctx.db
          .collection("videos")
          .findOne({ _id: new ObjectId(video.id) });
        dbStillHadDocWhenDeletingS3 = docDuringS3Delete !== null;
        await InMemoryStorageService.prototype.deleteObject.call(
          mockStorage,
          key,
        );
      });

      const ownerDelete = await deleteVideoHandler(
        makeJsonRequest(
          `/api/videos/${video.id}`,
          "DELETE",
          undefined,
          owner.cookie,
        ),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(ownerDelete.status).toBe(200);
      await expect(ownerDelete.json()).resolves.toEqual({
        ok: true,
        id: video.id,
      });
      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).toHaveBeenCalledWith(video.s3Key);
      expect(dbStillHadDocWhenDeletingS3).toBe(true);
      expect(mockStorage.hasObject(video.s3Key)).toBe(false);

      const afterDeleteGet = await getVideoHandler(
        makeJsonRequest(`/api/videos/${video.id}`, "GET"),
        { params: Promise.resolve({ id: video.id }) },
      );
      expect(afterDeleteGet.status).toBe(404);
    });
  });
});
