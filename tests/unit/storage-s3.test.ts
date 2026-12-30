import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import type { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StorageEnv } from "@/lib/env";
import {
  getStorageService,
  setStorageServiceForTests,
} from "@/lib/storage";
import {
  buildAllowedCorsOrigins,
  buildS3ClientConfig,
  createS3StorageService,
  resetS3StorageCacheForTests,
} from "@/lib/storage/s3";
import { DomainError } from "@/lib/types";
import { InMemoryStorageService } from "@/tests/helpers/mock-storage";

const STORAGE_ENV: StorageEnv = {
  RUSTFS_ENDPOINT: "http://127.0.0.1:9000",
  RUSTFS_REGION: "us-east-1",
  RUSTFS_ACCESS_KEY: "rustfsadmin",
  RUSTFS_SECRET_KEY: "rustfsadmin",
  RUSTFS_BUCKET: "videos",
};

function makeS3Error(code: string, statusCode: number): Error & {
  Code: string;
  $metadata: { httpStatusCode: number };
} {
  const error = new Error(code) as Error & {
    Code: string;
    $metadata: { httpStatusCode: number };
  };
  error.name = code;
  error.Code = code;
  error.$metadata = { httpStatusCode: statusCode };
  return error;
}

describe("lib/storage/s3", () => {
  afterEach(() => {
    setStorageServiceForTests(null);
    resetS3StorageCacheForTests();
  });

  it("configures S3Client with forcePathStyle: true and WHEN_REQUIRED checksums", () => {
    const config = buildS3ClientConfig(STORAGE_ENV);

    expect(config.endpoint).toBe("http://127.0.0.1:9000");
    expect(config.region).toBe("us-east-1");
    expect(config.forcePathStyle).toBe(true);
    expect(config.requestChecksumCalculation).toBe("WHEN_REQUIRED");
    expect(config.responseChecksumValidation).toBe("WHEN_REQUIRED");
    expect(config.credentials).toEqual({
      accessKeyId: "rustfsadmin",
      secretAccessKey: "rustfsadmin",
    });
  });

  it("derives CORS origins cleanly for loopback and production APP_URL", () => {
    expect(buildAllowedCorsOrigins("http://127.0.0.1:3000")).toEqual([
      "http://127.0.0.1:3000",
      "http://localhost:3000",
    ]);
    expect(buildAllowedCorsOrigins("http://localhost:3000")).toEqual([
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ]);
    expect(buildAllowedCorsOrigins("https://videovault.example.com")).toEqual([
      "https://videovault.example.com",
    ]);
  });

  it("creates bucket on 404, configures CORS with Range and ExposeHeaders, and caches idempotently", async () => {
    const sentCommands: unknown[] = [];
    const send = vi.fn(async (command: unknown) => {
      sentCommands.push(command);
      if (command instanceof HeadBucketCommand) {
        throw makeS3Error("NoSuchBucket", 404);
      }
      return {};
    });

    const mockClient = { send } as unknown as S3Client;
    const signMock = vi.fn(async () => "http://127.0.0.1:9000/signed-url");

    const storage = createS3StorageService({
      client: mockClient,
      getSignedUrlFn: signMock as unknown as typeof getSignedUrl,
      storageEnv: STORAGE_ENV,
      appUrl: "http://127.0.0.1:3000",
    });

    await storage.ensureBucketWithCors();
    await storage.ensureBucketWithCors();

    expect(send).toHaveBeenCalledTimes(3);
    expect(sentCommands[0]).toBeInstanceOf(HeadBucketCommand);
    expect(sentCommands[1]).toBeInstanceOf(CreateBucketCommand);
    expect(sentCommands[2]).toBeInstanceOf(PutBucketCorsCommand);

    const corsCommand = sentCommands[2] as PutBucketCorsCommand;
    const rule = corsCommand.input.CORSConfiguration?.CORSRules?.[0];
    expect(rule).toMatchObject({
      AllowedOrigins: ["http://127.0.0.1:3000", "http://localhost:3000"],
      AllowedMethods: ["GET", "PUT", "HEAD"],
      AllowedHeaders: ["Content-Type", "Range"],
      ExposeHeaders: [
        "Accept-Ranges",
        "Content-Range",
        "Content-Length",
        "ETag",
      ],
    });
  });

  it("clears cached ensureBucketWithCors promise on failure and tolerates BucketAlreadyOwnedByYou", async () => {
    let attempt = 0;
    const send = vi.fn(async (command: unknown) => {
      if (command instanceof HeadBucketCommand) {
        attempt += 1;
        if (attempt === 1) {
          throw makeS3Error("InternalError", 500);
        }
        throw makeS3Error("NotFound", 404);
      }
      if (command instanceof CreateBucketCommand) {
        throw makeS3Error("BucketAlreadyOwnedByYou", 409);
      }
      return {};
    });

    const storage = createS3StorageService({
      client: { send } as unknown as S3Client,
      getSignedUrlFn: vi.fn() as unknown as typeof getSignedUrl,
      storageEnv: STORAGE_ENV,
      appUrl: "http://127.0.0.1:3000",
    });

    await expect(storage.ensureBucketWithCors()).rejects.toThrow(DomainError);
    await expect(storage.ensureBucketWithCors()).resolves.toBeUndefined();
  });

  it("generates presigned PUT and GET URLs with expected commands and headers", async () => {
    const send = vi.fn(async () => ({}));
    const signMock = vi.fn(async (_client: unknown, command: unknown) => {
      if (command instanceof PutObjectCommand) {
        return `http://127.0.0.1:9000/videos/${command.input.Key}?op=put`;
      }
      if (command instanceof GetObjectCommand) {
        return `http://127.0.0.1:9000/videos/${command.input.Key}?op=get`;
      }
      return "http://127.0.0.1:9000/unknown";
    });

    const storage = createS3StorageService({
      client: { send } as unknown as S3Client,
      getSignedUrlFn: signMock as unknown as typeof getSignedUrl,
      storageEnv: STORAGE_ENV,
      appUrl: "http://127.0.0.1:3000",
    });

    const upload = await storage.createPresignedUploadUrl({
      key: "users/507f1f77bcf86cd799439011/uuid-demo.mp4",
      contentType: "video/mp4",
      expiresInSeconds: 180,
    });
    expect(upload).toEqual({
      uploadUrl:
        "http://127.0.0.1:9000/videos/users/507f1f77bcf86cd799439011/uuid-demo.mp4?op=put",
      s3Key: "users/507f1f77bcf86cd799439011/uuid-demo.mp4",
      expiresInSeconds: 180,
      requiredHeaders: { "Content-Type": "video/mp4" },
    });

    const play = await storage.createPresignedPlayUrl({
      key: "users/507f1f77bcf86cd799439011/uuid-demo.mp4",
      contentType: "video/mp4",
    });
    expect(play).toEqual({
      playUrl:
        "http://127.0.0.1:9000/videos/users/507f1f77bcf86cd799439011/uuid-demo.mp4?op=get",
      expiresInSeconds: 300,
      contentType: "video/mp4",
    });
  });

  it("maps headObject 404 to null, tolerates deleteObject NoSuchKey, and handles pingStorage", async () => {
    const send = vi.fn(async (command: unknown) => {
      if (command instanceof HeadObjectCommand) {
        if (command.input.Key === "missing.mp4") {
          throw makeS3Error("NotFound", 404);
        }
        if (command.input.Key === "error.mp4") {
          throw makeS3Error("InternalError", 500);
        }
        return {
          ContentLength: 2048,
          ContentType: "video/mp4",
          ETag: '"etag-123"',
        };
      }
      if (command instanceof DeleteObjectCommand) {
        if (command.input.Key === "missing.mp4") {
          throw makeS3Error("NoSuchKey", 404);
        }
        if (command.input.Key === "error.mp4") {
          throw makeS3Error("AccessDenied", 403);
        }
        return {};
      }
      if (command instanceof HeadBucketCommand) {
        throw makeS3Error("NoSuchBucket", 404);
      }
      return {};
    });

    const storage = createS3StorageService({
      client: { send } as unknown as S3Client,
      getSignedUrlFn: vi.fn() as unknown as typeof getSignedUrl,
      storageEnv: STORAGE_ENV,
      appUrl: "http://127.0.0.1:3000",
    });

    expect(await storage.headObject("exists.mp4")).toEqual({
      contentLength: 2048,
      contentType: "video/mp4",
      etag: '"etag-123"',
    });
    expect(await storage.headObject("missing.mp4")).toBeNull();
    await expect(storage.headObject("error.mp4")).rejects.toThrow(DomainError);

    await expect(storage.deleteObject("exists.mp4")).resolves.toBeUndefined();
    await expect(storage.deleteObject("missing.mp4")).resolves.toBeUndefined();
    await expect(storage.deleteObject("error.mp4")).rejects.toThrow(DomainError);

    expect(await storage.pingStorage()).toBe(true);

    const failingStorage = createS3StorageService({
      client: {
        send: vi.fn(async () => {
          throw new Error("ECONNREFUSED");
        }),
      } as unknown as S3Client,
      getSignedUrlFn: vi.fn() as unknown as typeof getSignedUrl,
      storageEnv: STORAGE_ENV,
      appUrl: "http://127.0.0.1:3000",
    });
    expect(await failingStorage.pingStorage()).toBe(false);
  });

  it("supports test injection via setStorageServiceForTests", async () => {
    const mock = new InMemoryStorageService();
    mock.putFakeObject("users/u1/demo.mp4", {
      contentLength: 4096,
      contentType: "video/mp4",
    });
    setStorageServiceForTests(mock);

    const active = getStorageService();
    expect(active).toBe(mock);
    expect(await active.headObject("users/u1/demo.mp4")).toEqual({
      contentLength: 4096,
      contentType: "video/mp4",
      etag: '"mock-etag"',
    });
    await active.deleteObject("users/u1/demo.mp4");
    expect(mock.hasObject("users/u1/demo.mp4")).toBe(false);
    expect(await active.pingStorage()).toBe(true);
  });
});
