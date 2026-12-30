import { ObjectId } from "mongodb";
import {
  DomainError,
  type PublicUserDto,
  type UserDoc,
  type VideoDoc,
  type VideoDto,
} from "@/lib/types";
import { objectIdSchema } from "@/lib/validation";

export const USERS_COLLECTION = "users";
export const VIDEOS_COLLECTION = "videos";

export function parseObjectId(id: string, fieldName = "id"): ObjectId {
  const parsed = objectIdSchema.safeParse(id);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `${fieldName} debe ser un ObjectId hexadecimal de 24 caracteres`,
    );
  }
  return new ObjectId(parsed.data);
}

export function isMongoDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  return (error as { code?: unknown }).code === 11000;
}

export function toPublicUserDto(
  doc: Omit<UserDoc, "passwordHash"> & { passwordHash?: string },
): PublicUserDto {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toVideoDto(doc: VideoDoc): VideoDto {
  return {
    id: doc._id.toHexString(),
    userId: doc.userId.toHexString(),
    ownerName: doc.ownerName,
    s3Key: doc.s3Key,
    title: doc.title,
    description: doc.description,
    tags: [...doc.tags],
    kv: doc.kv.map((entry) => ({ key: entry.key, value: entry.value })),
    sizeBytes: doc.sizeBytes,
    contentType: doc.contentType,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
