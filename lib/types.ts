import type { ObjectId } from "mongodb";

export interface VideoKvEntry {
  key: string;
  value: string;
}

export interface UserDoc {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoDoc {
  _id: ObjectId;
  userId: ObjectId;
  ownerName: string;
  s3Key: string;
  title: string;
  description: string;
  tags: string[];
  kv: VideoKvEntry[];
  sizeBytes: number;
  contentType: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface VideoDto {
  id: string;
  userId: string;
  ownerName: string;
  s3Key: string;
  title: string;
  description: string;
  tags: string[];
  kv: VideoKvEntry[];
  sizeBytes: number;
  contentType: string;
  createdAt: string;
  updatedAt: string;
}

export interface VideoSearchResultDto {
  items: VideoDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DashboardTagStatDto {
  tag: string;
  count: number;
  totalBytes: number;
}

export interface DashboardStatsDto {
  totalVideos: number;
  totalBytes: number;
  avgBytes: number;
  maxBytes: number;
  latestUploadAt: string | null;
  topTags: DashboardTagStatDto[];
  recentVideos: VideoDto[];
}

export interface PresignUploadResponseDto {
  uploadUrl: string;
  s3Key: string;
  expiresInSeconds: number;
  requiredHeaders: Record<string, string>;
}

export interface PlayUrlResponseDto {
  playUrl: string;
  expiresInSeconds: number;
  contentType: string;
}

export interface SessionPayload {
  sub: string;
  email: string;
  name: string;
}

export type DomainErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_CREDENTIALS"
  | "EMAIL_ALREADY_EXISTS"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VIDEO_NOT_FOUND"
  | "STORAGE_OBJECT_NOT_FOUND"
  | "STORAGE_ERROR"
  | "INVALID_UPLOAD_KEY"
  | "CONFLICT";

const DEFAULT_STATUS_BY_CODE: Record<DomainErrorCode, number> = {
  VALIDATION_ERROR: 400,
  INVALID_CREDENTIALS: 401,
  EMAIL_ALREADY_EXISTS: 409,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  VIDEO_NOT_FOUND: 404,
  STORAGE_OBJECT_NOT_FOUND: 404,
  STORAGE_ERROR: 502,
  INVALID_UPLOAD_KEY: 400,
  CONFLICT: 409,
};

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(
    code: DomainErrorCode,
    message: string,
    options?: { status?: number; details?: unknown; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "DomainError";
    this.code = code;
    this.status = options?.status ?? DEFAULT_STATUS_BY_CODE[code];
    this.details = options?.details;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
