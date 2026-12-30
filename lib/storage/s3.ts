import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getAppEnv, getStorageEnv, type StorageEnv } from "@/lib/env";
import type {
  PlayUrlResponseDto,
  PresignUploadResponseDto,
} from "@/lib/types";
import { DomainError } from "@/lib/types";
import type {
  PresignPlayParams,
  PresignUploadParams,
  StorageService,
  StoredObjectHead,
} from "@/lib/storage/types";

export const DEFAULT_PRESIGN_EXPIRES_SECONDS = 300;
export const DEFAULT_STORAGE_CONTROL_TIMEOUT_MS = 5000;

interface S3GlobalState {
  client?: S3Client;
  clientSignature?: string;
  bucketReadyPromise?: Promise<void>;
  bucketReadySignature?: string;
}

const globalForS3 = globalThis as typeof globalThis & {
  __videovaultS3State?: S3GlobalState;
};

function getGlobalS3State(): S3GlobalState {
  if (!globalForS3.__videovaultS3State) {
    globalForS3.__videovaultS3State = {};
  }
  return globalForS3.__videovaultS3State;
}

export function resetS3StorageCacheForTests(): void {
  globalForS3.__videovaultS3State = {};
}

export function buildAllowedCorsOrigins(appUrl: string): string[] {
  const parsed = new URL(appUrl);
  const origins = new Set<string>([parsed.origin]);
  const portSegment = parsed.port ? `:${parsed.port}` : "";

  if (parsed.hostname === "127.0.0.1") {
    origins.add(`${parsed.protocol}//localhost${portSegment}`);
  } else if (parsed.hostname === "localhost") {
    origins.add(`${parsed.protocol}//127.0.0.1${portSegment}`);
  }

  return Array.from(origins);
}

export function buildS3ClientConfig(storageEnv: StorageEnv): S3ClientConfig {
  return {
    endpoint: storageEnv.RUSTFS_ENDPOINT,
    region: storageEnv.RUSTFS_REGION,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: storageEnv.RUSTFS_ACCESS_KEY,
      secretAccessKey: storageEnv.RUSTFS_SECRET_KEY,
    },
  };
}

interface S3ErrorLike {
  name?: string;
  Code?: string;
  $metadata?: { httpStatusCode?: number };
}

function getS3ErrorMeta(error: unknown): {
  code?: string;
  statusCode?: number;
} {
  if (!error || typeof error !== "object") {
    return {};
  }
  const candidate = error as S3ErrorLike;
  return {
    code: candidate.Code ?? candidate.name,
    statusCode: candidate.$metadata?.httpStatusCode,
  };
}

function isNotFoundS3Error(error: unknown): boolean {
  const { code, statusCode } = getS3ErrorMeta(error);
  return (
    statusCode === 404 ||
    code === "NotFound" ||
    code === "NoSuchKey" ||
    code === "NoSuchBucket"
  );
}

function isBucketAlreadyExistsError(error: unknown): boolean {
  const { code, statusCode } = getS3ErrorMeta(error);
  return (
    statusCode === 409 ||
    code === "BucketAlreadyOwnedByYou" ||
    code === "BucketAlreadyExists"
  );
}

export interface S3StorageDeps {
  client?: S3Client;
  getSignedUrlFn?: typeof getSignedUrl;
  storageEnv?: StorageEnv;
  appUrl?: string;
  controlTimeoutMs?: number;
}

function getOrCreateSingletonClient(storageEnv: StorageEnv): S3Client {
  const state = getGlobalS3State();
  const signature = `${storageEnv.RUSTFS_ENDPOINT}|${storageEnv.RUSTFS_REGION}|${storageEnv.RUSTFS_ACCESS_KEY}`;

  if (!state.client || state.clientSignature !== signature) {
    state.client = new S3Client(buildS3ClientConfig(storageEnv));
    state.clientSignature = signature;
    state.bucketReadyPromise = undefined;
    state.bucketReadySignature = undefined;
  }

  return state.client;
}

export function createS3StorageService(
  deps: S3StorageDeps = {},
): StorageService {
  const useCustomCache = Boolean(deps.client || deps.storageEnv || deps.appUrl);
  let localBucketReadyPromise: Promise<void> | undefined;

  const signUrl = deps.getSignedUrlFn ?? getSignedUrl;
  const timeoutMs =
    deps.controlTimeoutMs ?? DEFAULT_STORAGE_CONTROL_TIMEOUT_MS;

  function resolveConfig(): {
    client: S3Client;
    storageEnv: StorageEnv;
    appUrl: string;
  } {
    const storageEnv = deps.storageEnv ?? getStorageEnv();
    const appUrl = deps.appUrl ?? getAppEnv().APP_URL;
    const client = deps.client ?? getOrCreateSingletonClient(storageEnv);
    return { client, storageEnv, appUrl };
  }

  async function runEnsureBucketWithCors(): Promise<void> {
    const { client, storageEnv, appUrl } = resolveConfig();
    const bucket = storageEnv.RUSTFS_BUCKET;

    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }), {
        abortSignal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (!isNotFoundS3Error(error)) {
        throw new DomainError(
          "STORAGE_ERROR",
          `No se pudo verificar el bucket "${bucket}" en RustFS`,
          { cause: error },
        );
      }

      try {
        await client.send(new CreateBucketCommand({ Bucket: bucket }), {
          abortSignal: AbortSignal.timeout(timeoutMs),
        });
      } catch (createError) {
        if (!isBucketAlreadyExistsError(createError)) {
          throw new DomainError(
            "STORAGE_ERROR",
            `No se pudo crear el bucket "${bucket}" en RustFS`,
            { cause: createError },
          );
        }
      }
    }

    try {
      // Nota: verificaremos en Fase 5 contra rustfs/rustfs:1.0.7 real si PutBucketCors
      // se acepta directamente o si el servidor devolviera NotImplemented (HTTP 501).
      await client.send(
        new PutBucketCorsCommand({
          Bucket: bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: buildAllowedCorsOrigins(appUrl),
                AllowedMethods: ["GET", "PUT", "HEAD"],
                AllowedHeaders: ["Content-Type", "Range"],
                ExposeHeaders: [
                  "Accept-Ranges",
                  "Content-Range",
                  "Content-Length",
                  "ETag",
                ],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
        { abortSignal: AbortSignal.timeout(timeoutMs) },
      );
    } catch (corsError) {
      throw new DomainError(
        "STORAGE_ERROR",
        `No se pudo configurar CORS en el bucket "${bucket}"`,
        { cause: corsError },
      );
    }
  }

  async function ensureBucketWithCors(): Promise<void> {
    if (useCustomCache) {
      if (!localBucketReadyPromise) {
        localBucketReadyPromise = runEnsureBucketWithCors().catch((error) => {
          localBucketReadyPromise = undefined;
          throw error;
        });
      }
      return localBucketReadyPromise;
    }

    const { storageEnv, appUrl } = resolveConfig();
    const state = getGlobalS3State();
    const signature = `${storageEnv.RUSTFS_ENDPOINT}|${storageEnv.RUSTFS_BUCKET}|${appUrl}`;

    if (!state.bucketReadyPromise || state.bucketReadySignature !== signature) {
      state.bucketReadySignature = signature;
      state.bucketReadyPromise = runEnsureBucketWithCors().catch((error) => {
        if (state.bucketReadySignature === signature) {
          state.bucketReadyPromise = undefined;
          state.bucketReadySignature = undefined;
        }
        throw error;
      });
    }

    return state.bucketReadyPromise;
  }

  async function createPresignedUploadUrl(
    params: PresignUploadParams,
  ): Promise<PresignUploadResponseDto> {
    await ensureBucketWithCors();
    const { client, storageEnv } = resolveConfig();
    const expiresInSeconds =
      params.expiresInSeconds ?? DEFAULT_PRESIGN_EXPIRES_SECONDS;

    const command = new PutObjectCommand({
      Bucket: storageEnv.RUSTFS_BUCKET,
      Key: params.key,
      ContentType: params.contentType,
    });

    try {
      const uploadUrl = await signUrl(client, command, {
        expiresIn: expiresInSeconds,
      });

      return {
        uploadUrl,
        s3Key: params.key,
        expiresInSeconds,
        requiredHeaders: {
          "Content-Type": params.contentType,
        },
      };
    } catch (error) {
      throw new DomainError(
        "STORAGE_ERROR",
        "No se pudo generar la URL prefirmada de subida",
        { cause: error },
      );
    }
  }

  async function createPresignedPlayUrl(
    params: PresignPlayParams,
  ): Promise<PlayUrlResponseDto> {
    const { client, storageEnv } = resolveConfig();
    const expiresInSeconds =
      params.expiresInSeconds ?? DEFAULT_PRESIGN_EXPIRES_SECONDS;

    const command = new GetObjectCommand({
      Bucket: storageEnv.RUSTFS_BUCKET,
      Key: params.key,
      ...(params.contentType
        ? { ResponseContentType: params.contentType }
        : {}),
    });

    try {
      const playUrl = await signUrl(client, command, {
        expiresIn: expiresInSeconds,
      });

      return {
        playUrl,
        expiresInSeconds,
        contentType: params.contentType ?? "video/mp4",
      };
    } catch (error) {
      throw new DomainError(
        "STORAGE_ERROR",
        "No se pudo generar la URL prefirmada de reproducción",
        { cause: error },
      );
    }
  }

  async function headObject(key: string): Promise<StoredObjectHead | null> {
    const { client, storageEnv } = resolveConfig();

    try {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: storageEnv.RUSTFS_BUCKET,
          Key: key,
        }),
        { abortSignal: AbortSignal.timeout(timeoutMs) },
      );

      return {
        contentLength: response.ContentLength ?? 0,
        contentType: response.ContentType ?? null,
        etag: response.ETag ?? null,
      };
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return null;
      }
      throw new DomainError(
        "STORAGE_ERROR",
        "No se pudo verificar el objeto en el almacenamiento S3",
        { cause: error },
      );
    }
  }

  async function deleteObject(key: string): Promise<void> {
    const { client, storageEnv } = resolveConfig();

    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: storageEnv.RUSTFS_BUCKET,
          Key: key,
        }),
        { abortSignal: AbortSignal.timeout(timeoutMs) },
      );
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return;
      }
      throw new DomainError(
        "STORAGE_ERROR",
        "No se pudo eliminar el objeto del almacenamiento S3",
        { cause: error },
      );
    }
  }

  async function pingStorage(): Promise<boolean> {
    const { client, storageEnv } = resolveConfig();

    try {
      await client.send(
        new HeadBucketCommand({ Bucket: storageEnv.RUSTFS_BUCKET }),
        { abortSignal: AbortSignal.timeout(timeoutMs) },
      );
      return true;
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return true;
      }
      return false;
    }
  }

  return {
    ensureBucketWithCors,
    createPresignedUploadUrl,
    createPresignedPlayUrl,
    headObject,
    deleteObject,
    pingStorage,
  };
}
