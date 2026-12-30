import type {
  PlayUrlResponseDto,
  PresignUploadResponseDto,
} from "@/lib/types";
import type {
  PresignPlayParams,
  PresignUploadParams,
  StorageService,
  StoredObjectHead,
} from "@/lib/storage/types";

export class InMemoryStorageService implements StorageService {
  private readonly objects = new Map<string, StoredObjectHead>();
  public ensureBucketCalls = 0;
  public healthy = true;

  putFakeObject(
    key: string,
    metadata: {
      contentLength: number;
      contentType?: string | null;
      etag?: string | null;
    },
  ): void {
    this.objects.set(key, {
      contentLength: metadata.contentLength,
      contentType: metadata.contentType ?? "video/mp4",
      etag: metadata.etag ?? '"mock-etag"',
    });
  }

  hasObject(key: string): boolean {
    return this.objects.has(key);
  }

  clear(): void {
    this.objects.clear();
    this.ensureBucketCalls = 0;
    this.healthy = true;
  }

  async ensureBucketWithCors(): Promise<void> {
    this.ensureBucketCalls += 1;
  }

  async createPresignedUploadUrl(
    params: PresignUploadParams,
  ): Promise<PresignUploadResponseDto> {
    await this.ensureBucketWithCors();
    const expiresInSeconds = params.expiresInSeconds ?? 300;
    return {
      uploadUrl: `http://127.0.0.1:9000/videos/${encodeURIComponent(params.key)}?X-Mock-Op=PUT`,
      s3Key: params.key,
      expiresInSeconds,
      requiredHeaders: {
        "Content-Type": params.contentType,
      },
    };
  }

  async createPresignedPlayUrl(
    params: PresignPlayParams,
  ): Promise<PlayUrlResponseDto> {
    const expiresInSeconds = params.expiresInSeconds ?? 300;
    return {
      playUrl: `http://127.0.0.1:9000/videos/${encodeURIComponent(params.key)}?X-Mock-Op=GET`,
      expiresInSeconds,
      contentType: params.contentType ?? "video/mp4",
    };
  }

  async headObject(key: string): Promise<StoredObjectHead | null> {
    return this.objects.get(key) ?? null;
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async pingStorage(): Promise<boolean> {
    return this.healthy;
  }
}
