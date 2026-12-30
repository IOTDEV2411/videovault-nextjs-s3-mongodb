import { randomUUID } from "node:crypto";
import { DomainError } from "@/lib/types";
import { sanitizeFilename } from "@/lib/validation";

const SAFE_USER_ID_SEGMENT_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_KEY_LEAF_REGEX = /^[a-zA-Z0-9._-]{1,200}$/;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

export function buildVideoObjectKey(
  userId: string,
  filename: string,
  uuid = randomUUID(),
): string {
  const normalizedUserId = userId.trim();
  if (!SAFE_USER_ID_SEGMENT_REGEX.test(normalizedUserId)) {
    throw new DomainError(
      "INVALID_UPLOAD_KEY",
      "Identificador de usuario inválido para construir s3Key",
    );
  }

  const safeFilename = sanitizeFilename(filename);
  return `users/${normalizedUserId}/${uuid}-${safeFilename}`;
}

export function isOwnedVideoKey(userId: string, key: string): boolean {
  const normalizedUserId = userId.trim();
  if (!SAFE_USER_ID_SEGMENT_REGEX.test(normalizedUserId)) {
    return false;
  }

  if (
    !key ||
    CONTROL_CHARS_REGEX.test(key) ||
    key.includes("..") ||
    key.includes("\\") ||
    key.startsWith("/")
  ) {
    return false;
  }

  const expectedPrefix = `users/${normalizedUserId}/`;
  if (!key.startsWith(expectedPrefix)) {
    return false;
  }

  const leaf = key.slice(expectedPrefix.length);
  if (leaf.length === 0 || leaf.includes("/")) {
    return false;
  }

  return SAFE_KEY_LEAF_REGEX.test(leaf);
}
