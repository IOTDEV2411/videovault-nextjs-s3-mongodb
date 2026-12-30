import { ObjectId, type Db, type Filter } from "mongodb";
import {
  isMongoDuplicateKeyError,
  parseObjectId,
  toVideoDto,
  VIDEOS_COLLECTION,
} from "@/lib/db/common";
import { ensureIndexes } from "@/lib/db/indexes";
import { getDb } from "@/lib/mongodb";
import { isOwnedVideoKey } from "@/lib/storage/keys";
import {
  DomainError,
  type VideoDoc,
  type VideoDto,
  type VideoKvEntry,
  type VideoSearchResultDto,
} from "@/lib/types";
import { escapeRegex, type UpdateVideoInput } from "@/lib/validation";

export interface CreateVideoRecordInput {
  userId: string;
  ownerName: string;
  s3Key: string;
  title: string;
  description: string;
  tags: string[];
  kv: VideoKvEntry[];
  sizeBytes: number;
  contentType: string;
}

export interface SearchVideosInput {
  q?: string;
  tag?: string;
  kvKey?: string;
  kvValue?: string;
  userId?: string;
  page?: number;
  limit?: number;
}

async function resolveVideosCollection(db?: Db) {
  const resolvedDb = db ?? (await getDb());
  await ensureIndexes(resolvedDb);
  return resolvedDb.collection<VideoDoc>(VIDEOS_COLLECTION);
}

export async function createVideo(
  input: CreateVideoRecordInput,
  db?: Db,
): Promise<VideoDto> {
  const userObjectId = parseObjectId(input.userId, "userId");
  const normalizedUserId = userObjectId.toHexString();

  if (!isOwnedVideoKey(normalizedUserId, input.s3Key)) {
    throw new DomainError(
      "INVALID_UPLOAD_KEY",
      "La clave s3Key no pertenece al usuario autenticado o es inválida",
    );
  }

  const collection = await resolveVideosCollection(db);
  const now = new Date();

  const doc: VideoDoc = {
    _id: new ObjectId(),
    userId: userObjectId,
    ownerName: input.ownerName.trim(),
    s3Key: input.s3Key,
    title: input.title.trim(),
    description: input.description.trim(),
    tags: Array.from(new Set(input.tags.map((t) => t.trim().toLowerCase()))),
    kv: input.kv.map((entry) => ({
      key: entry.key.trim(),
      value: entry.value.trim(),
    })),
    sizeBytes: input.sizeBytes,
    contentType: input.contentType,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await collection.insertOne(doc);
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new DomainError(
        "CONFLICT",
        "Ya existe un vídeo registrado con la misma clave s3Key",
        { cause: error },
      );
    }
    throw error;
  }

  return toVideoDto(doc);
}

export async function findVideoById(
  videoId: string,
  db?: Db,
): Promise<VideoDto | null> {
  const objectId = parseObjectId(videoId, "videoId");
  const collection = await resolveVideosCollection(db);
  const doc = await collection.findOne({ _id: objectId });
  return doc ? toVideoDto(doc) : null;
}

export async function searchVideos(
  params: SearchVideosInput = {},
  db?: Db,
): Promise<VideoSearchResultDto> {
  const collection = await resolveVideosCollection(db);

  const page = Math.max(1, Math.min(1000, Math.trunc(params.page ?? 1)));
  const limit = Math.max(1, Math.min(50, Math.trunc(params.limit ?? 12)));
  const conditions: Filter<VideoDoc>[] = [];

  if (params.userId) {
    conditions.push({ userId: parseObjectId(params.userId, "userId") });
  }

  const normalizedTag = params.tag?.trim().toLowerCase();
  if (normalizedTag) {
    conditions.push({ tags: normalizedTag });
  }

  const normalizedKvKey = params.kvKey?.trim();
  const normalizedKvValue = params.kvValue?.trim();
  if (normalizedKvKey || normalizedKvValue) {
    const elemMatch: Record<string, unknown> = {};
    if (normalizedKvKey) {
      elemMatch.key = normalizedKvKey;
    }
    if (normalizedKvValue) {
      elemMatch.value = {
        $regex: escapeRegex(normalizedKvValue),
        $options: "i",
      };
    }
    conditions.push({ kv: { $elemMatch: elemMatch } });
  }

  const normalizedQuery = params.q?.trim();
  if (normalizedQuery) {
    const regex = { $regex: escapeRegex(normalizedQuery), $options: "i" };
    conditions.push({
      $or: [
        { title: regex },
        { description: regex },
        { tags: regex },
        { "kv.value": regex },
      ],
    });
  }

  const filter: Filter<VideoDoc> =
    conditions.length === 0
      ? {}
      : conditions.length === 1
        ? conditions[0]
        : { $and: conditions };

  const [docs, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    items: docs.map(toVideoDto),
    total,
    page,
    limit,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

export async function updateVideoMetadata(
  videoId: string,
  userId: string,
  patch: UpdateVideoInput,
  db?: Db,
): Promise<VideoDto> {
  const videoObjectId = parseObjectId(videoId, "videoId");
  const userObjectId = parseObjectId(userId, "userId");
  const collection = await resolveVideosCollection(db);

  const updates: Partial<
    Pick<VideoDoc, "title" | "description" | "tags" | "kv" | "updatedAt">
  > = {
    updatedAt: new Date(),
  };

  if (patch.title !== undefined) {
    updates.title = patch.title.trim();
  }
  if (patch.description !== undefined) {
    updates.description = patch.description.trim();
  }
  if (patch.tags !== undefined) {
    updates.tags = Array.from(
      new Set(patch.tags.map((tag) => tag.trim().toLowerCase())),
    );
  }
  if (patch.kv !== undefined) {
    updates.kv = patch.kv.map((entry) => ({
      key: entry.key.trim(),
      value: entry.value.trim(),
    }));
  }

  const updated = await collection.findOneAndUpdate(
    { _id: videoObjectId, userId: userObjectId },
    { $set: updates },
    { returnDocument: "after" },
  );

  if (updated) {
    return toVideoDto(updated);
  }

  const exists = await collection.findOne(
    { _id: videoObjectId },
    { projection: { _id: 1 } },
  );
  if (exists) {
    throw new DomainError(
      "FORBIDDEN",
      "No tienes permiso para modificar este vídeo",
    );
  }

  throw new DomainError("VIDEO_NOT_FOUND", "Vídeo no encontrado");
}

export async function deleteVideoRecord(
  videoId: string,
  userId: string,
  db?: Db,
): Promise<VideoDto> {
  const videoObjectId = parseObjectId(videoId, "videoId");
  const userObjectId = parseObjectId(userId, "userId");
  const collection = await resolveVideosCollection(db);

  const deleted = await collection.findOneAndDelete({
    _id: videoObjectId,
    userId: userObjectId,
  });

  if (deleted) {
    return toVideoDto(deleted);
  }

  const exists = await collection.findOne(
    { _id: videoObjectId },
    { projection: { _id: 1 } },
  );
  if (exists) {
    throw new DomainError(
      "FORBIDDEN",
      "No tienes permiso para eliminar este vídeo",
    );
  }

  throw new DomainError("VIDEO_NOT_FOUND", "Vídeo no encontrado");
}
