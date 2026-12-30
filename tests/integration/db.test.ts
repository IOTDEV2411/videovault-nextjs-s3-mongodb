import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { USERS_COLLECTION, VIDEOS_COLLECTION } from "@/lib/db/common";
import { getDashboardStats } from "@/lib/db/dashboard";
import { ensureIndexes } from "@/lib/db/indexes";
import {
  createUser,
  findPublicUserById,
  findUserByEmailWithHash,
} from "@/lib/db/users";
import {
  createVideo,
  deleteVideoRecord,
  findVideoById,
  searchVideos,
  updateVideoMetadata,
} from "@/lib/db/videos";
import { getDb, pingDatabase } from "@/lib/mongodb";
import { buildVideoObjectKey } from "@/lib/storage/keys";
import { isDomainError } from "@/lib/types";
import {
  startMemoryMongo,
  type TestMongoContext,
} from "@/tests/helpers/mongo-memory";

describe("MongoDB persistence, indexes, search and dashboard aggregation", () => {
  let ctx: TestMongoContext;

  beforeAll(async () => {
    ctx = await startMemoryMongo("videovault_integration_test");
  }, 30_000);

  afterAll(async () => {
    await ctx.stop();
  }, 15_000);

  beforeEach(async () => {
    await ctx.clearDatabase();
  });

  it("connects via lib/mongodb singleton and creates all required indexes idempotently", async () => {
    const testEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      MONGODB_URI: ctx.uri,
      MONGODB_DB: ctx.dbName,
    };

    expect(await pingDatabase(testEnv)).toBe(true);
    const dbFromSingleton = await getDb(testEnv);

    await ensureIndexes(dbFromSingleton);
    await ensureIndexes(dbFromSingleton);

    const userIndexes = await dbFromSingleton
      .collection(USERS_COLLECTION)
      .indexes();
    const videoIndexes = await dbFromSingleton
      .collection(VIDEOS_COLLECTION)
      .indexes();

    expect(userIndexes.some((idx) => idx.name === "users_email_unique")).toBe(
      true,
    );

    const videoIndexNames = videoIndexes.map((idx) => idx.name);
    expect(videoIndexNames).toEqual(
      expect.arrayContaining([
        "videos_s3key_unique",
        "videos_user_created_desc",
        "videos_created_desc",
        "videos_tags",
        "videos_kv_key_value",
      ]),
    );
  });

  it("creates users, hides passwordHash in PublicUserDto, and rejects duplicate emails", async () => {
    const user = await createUser(
      {
        name: "Ana Pérez",
        email: "ANA@Example.com",
        passwordHash: "$2b$10$fakehashvalue",
      },
      ctx.db,
    );

    expect(user.email).toBe("ana@example.com");
    expect("passwordHash" in user).toBe(false);
    expect(typeof user.id).toBe("string");
    expect(typeof user.createdAt).toBe("string");

    const withHash = await findUserByEmailWithHash("ana@example.com", ctx.db);
    expect(withHash?.passwordHash).toBe("$2b$10$fakehashvalue");

    const publicLookup = await findPublicUserById(user.id, ctx.db);
    expect(publicLookup).toEqual(user);
    expect(
      await findPublicUserById(new ObjectId().toHexString(), ctx.db),
    ).toBeNull();

    try {
      await createUser(
        {
          name: "Duplicada",
          email: "ana@example.com",
          passwordHash: "$2b$10$anotherhash",
        },
        ctx.db,
      );
      expect.fail("Debe lanzar EMAIL_ALREADY_EXISTS");
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) {
        expect(error.code).toBe("EMAIL_ALREADY_EXISTS");
        expect(error.status).toBe(409);
      }
    }
  });

  it("enforces owned s3Key, rejects duplicate s3Key, and returns plain serializable VideoDto", async () => {
    const owner = await createUser(
      { name: "Carlos", email: "carlos@example.com", passwordHash: "hash" },
      ctx.db,
    );
    const other = await createUser(
      { name: "Lucía", email: "lucia@example.com", passwordHash: "hash" },
      ctx.db,
    );

    const foreignKey = buildVideoObjectKey(other.id, "clip.mp4");
    await expect(
      createVideo(
        {
          userId: owner.id,
          ownerName: owner.name,
          s3Key: foreignKey,
          title: "Clave ajena",
          description: "",
          tags: [],
          kv: [],
          sizeBytes: 1024,
          contentType: "video/mp4",
        },
        ctx.db,
      ),
    ).rejects.toMatchObject({ code: "INVALID_UPLOAD_KEY", status: 400 });

    const ownKey = buildVideoObjectKey(owner.id, "tutorial.mp4");
    const created = await createVideo(
      {
        userId: owner.id,
        ownerName: owner.name,
        s3Key: ownKey,
        title: "Tutorial S3",
        description: "Subida directa",
        tags: ["S3", "nextjs"],
        kv: [{ key: "proyecto", value: "videovault" }],
        sizeBytes: 4096,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    expect(JSON.parse(JSON.stringify(created))).toEqual(created);
    expect(await findVideoById(created.id, ctx.db)).toEqual(created);
    expect(await findVideoById(new ObjectId().toHexString(), ctx.db)).toBeNull();
    await expect(findVideoById("bad-id", ctx.db)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    await expect(
      createVideo(
        {
          userId: owner.id,
          ownerName: owner.name,
          s3Key: ownKey,
          title: "Duplicado",
          description: "",
          tags: [],
          kv: [],
          sizeBytes: 2048,
          contentType: "video/mp4",
        },
        ctx.db,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
  });

  it("searches by literal regex chars (C++, (demo)), tag, kv $elemMatch, userId and pagination", async () => {
    const userA = await createUser(
      { name: "Usuario A", email: "a@example.com", passwordHash: "hash" },
      ctx.db,
    );
    const userB = await createUser(
      { name: "Usuario B", email: "b@example.com", passwordHash: "hash" },
      ctx.db,
    );

    await createVideo(
      {
        userId: userA.id,
        ownerName: userA.name,
        s3Key: buildVideoObjectKey(userA.id, "cpp.mp4"),
        title: "Curso C++ (demo) intensivo",
        description: "Memoria y punteros",
        tags: ["cpp", "backend"],
        kv: [
          { key: "cliente", value: "acme" },
          { key: "entorno", value: "prod" },
        ],
        sizeBytes: 10_000,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    await createVideo(
      {
        userId: userA.id,
        ownerName: userA.name,
        s3Key: buildVideoObjectKey(userA.id, "cross-kv.mp4"),
        title: "Vídeo cruzado",
        description: "Prueba negativa de elemMatch",
        tags: ["devops"],
        kv: [
          { key: "cliente", value: "beta" },
          { key: "proyecto", value: "acme" },
        ],
        sizeBytes: 20_000,
        contentType: "video/webm",
      },
      ctx.db,
    );

    await createVideo(
      {
        userId: userB.id,
        ownerName: userB.name,
        s3Key: buildVideoObjectKey(userB.id, "other.mp4"),
        title: "Charla de otro usuario",
        description: "Sin caracteres especiales",
        tags: ["cpp"],
        kv: [{ key: "cliente", value: "gamma" }],
        sizeBytes: 30_000,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    const byCpp = await searchVideos({ q: "C++ (demo)" }, ctx.db);
    expect(byCpp.total).toBe(1);
    expect(byCpp.items[0]?.title).toBe("Curso C++ (demo) intensivo");

    const byTag = await searchVideos({ tag: "CPP" }, ctx.db);
    expect(byTag.total).toBe(2);

    const byKvElemMatch = await searchVideos(
      { kvKey: "cliente", kvValue: "acme" },
      ctx.db,
    );
    expect(byKvElemMatch.total).toBe(1);
    expect(byKvElemMatch.items[0]?.title).toBe("Curso C++ (demo) intensivo");

    const byUserPaginated = await searchVideos(
      { userId: userA.id, page: 1, limit: 1 },
      ctx.db,
    );
    expect(byUserPaginated.total).toBe(2);
    expect(byUserPaginated.items).toHaveLength(1);
    expect(byUserPaginated.totalPages).toBe(2);
  });

  it("enforces owner checks distinguishing FORBIDDEN vs VIDEO_NOT_FOUND on update and delete", async () => {
    const owner = await createUser(
      { name: "Owner", email: "owner@example.com", passwordHash: "hash" },
      ctx.db,
    );
    const intruder = await createUser(
      { name: "Intruder", email: "intruder@example.com", passwordHash: "hash" },
      ctx.db,
    );

    const video = await createVideo(
      {
        userId: owner.id,
        ownerName: owner.name,
        s3Key: buildVideoObjectKey(owner.id, "privado.mp4"),
        title: "Original",
        description: "Desc",
        tags: ["inicial"],
        kv: [{ key: "k1", value: "v1" }],
        sizeBytes: 5000,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    const missingId = new ObjectId().toHexString();

    await expect(
      updateVideoMetadata(
        video.id,
        intruder.id,
        { title: "Hackeado" },
        ctx.db,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    await expect(
      updateVideoMetadata(missingId, owner.id, { title: "No existe" }, ctx.db),
    ).rejects.toMatchObject({ code: "VIDEO_NOT_FOUND", status: 404 });

    const updated = await updateVideoMetadata(
      video.id,
      owner.id,
      {
        title: "Actualizado",
        description: "Nueva descripción",
        tags: ["editado", "EDITADO"],
        kv: [{ key: "estado", value: "publicado" }],
      },
      ctx.db,
    );
    expect(updated.title).toBe("Actualizado");
    expect(updated.tags).toEqual(["editado"]);
    expect(updated.kv).toEqual([{ key: "estado", value: "publicado" }]);
    expect(updated.s3Key).toBe(video.s3Key);
    expect(updated.sizeBytes).toBe(video.sizeBytes);

    await expect(
      deleteVideoRecord(video.id, intruder.id, ctx.db),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    await expect(
      deleteVideoRecord(missingId, owner.id, ctx.db),
    ).rejects.toMatchObject({ code: "VIDEO_NOT_FOUND", status: 404 });

    const deleted = await deleteVideoRecord(video.id, owner.id, ctx.db);
    expect(deleted.id).toBe(video.id);
    expect(await findVideoById(video.id, ctx.db)).toBeNull();
  });

  it("computes dashboard stats via $facet/$group for empty users and populated users isolated by userId", async () => {
    const userA = await createUser(
      { name: "Ana", email: "ana-dash@example.com", passwordHash: "hash" },
      ctx.db,
    );
    const userB = await createUser(
      { name: "Beto", email: "beto-dash@example.com", passwordHash: "hash" },
      ctx.db,
    );

    const emptyStats = await getDashboardStats(userA.id, ctx.db);
    expect(emptyStats).toEqual({
      totalVideos: 0,
      totalBytes: 0,
      avgBytes: 0,
      maxBytes: 0,
      latestUploadAt: null,
      topTags: [],
      recentVideos: [],
    });

    await createVideo(
      {
        userId: userA.id,
        ownerName: userA.name,
        s3Key: buildVideoObjectKey(userA.id, "v1.mp4"),
        title: "Vídeo 1",
        description: "",
        tags: ["nextjs", "s3"],
        kv: [],
        sizeBytes: 1000,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    await createVideo(
      {
        userId: userA.id,
        ownerName: userA.name,
        s3Key: buildVideoObjectKey(userA.id, "v2.mp4"),
        title: "Vídeo 2",
        description: "",
        tags: ["nextjs", "mongodb"],
        kv: [],
        sizeBytes: 3000,
        contentType: "video/webm",
      },
      ctx.db,
    );

    await createVideo(
      {
        userId: userB.id,
        ownerName: userB.name,
        s3Key: buildVideoObjectKey(userB.id, "other.mp4"),
        title: "Vídeo Ajeno",
        description: "",
        tags: ["nextjs"],
        kv: [],
        sizeBytes: 99_000,
        contentType: "video/mp4",
      },
      ctx.db,
    );

    const statsA = await getDashboardStats(userA.id, ctx.db);
    expect(statsA.totalVideos).toBe(2);
    expect(statsA.totalBytes).toBe(4000);
    expect(statsA.avgBytes).toBe(2000);
    expect(statsA.maxBytes).toBe(3000);
    expect(statsA.latestUploadAt).not.toBeNull();
    expect(statsA.topTags[0]).toEqual({
      tag: "nextjs",
      count: 2,
      totalBytes: 4000,
    });
    expect(statsA.recentVideos).toHaveLength(2);
    expect(statsA.recentVideos.every((v) => v.userId === userA.id)).toBe(true);
    expect(JSON.parse(JSON.stringify(statsA))).toEqual(statsA);
  });
});
