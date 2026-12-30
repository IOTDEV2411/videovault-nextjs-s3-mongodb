import type { PlayUrlResponseDto, PresignUploadResponseDto } from "@/lib/types";

export interface PresignUploadParams {
  key: string;
  contentType: string;
  sizeBytes?: number;
  expiresInSeconds?: number;
}

export interface PresignPlayParams {
  key: string;
  contentType?: string;
  expiresInSeconds?: number;
}

export interface StoredObjectHead {
  contentLength: number;
  contentType: string | null;
  etag: string | null;
}

export interface StorageService {
  ensureBucketWithCors(): Promise<void>;
  createPresignedUploadUrl(
    params: PresignUploadParams,
  ): Promise<PresignUploadResponseDto>;
  createPresignedPlayUrl(
    params: PresignPlayParams,
  ): Promise<PlayUrlResponseDto>;
  headObject(key: string): Promise<StoredObjectHead | null>;
  deleteObject(key: string): Promise<void>;
  pingStorage(): Promise<boolean>;
}
