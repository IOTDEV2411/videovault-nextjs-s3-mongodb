import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/request";
import { createVideo, searchVideos } from "@/lib/db/videos";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  readJsonBody,
} from "@/lib/http";
import { getStorageService } from "@/lib/storage";
import { isOwnedVideoKey } from "@/lib/storage/keys";
import { DomainError } from "@/lib/types";
import {
  ALLOWED_VIDEO_CONTENT_TYPES,
  createVideoSchema,
  MAX_VIDEO_SIZE_BYTES,
  videoSearchParamsSchema,
  type AllowedVideoContentType,
} from "@/lib/validation";

function resolveVerifiedContentType(
  headContentType: string | null,
  s3Key: string,
): AllowedVideoContentType {
  if (headContentType) {
    const normalized = headContentType.split(";")[0]?.trim().toLowerCase();
    if (
      normalized &&
      (ALLOWED_VIDEO_CONTENT_TYPES as readonly string[]).includes(normalized)
    ) {
      return normalized as AllowedVideoContentType;
    }

    throw new DomainError(
      "VALIDATION_ERROR",
      "El tipo de contenido real del objeto en S3 no está permitido",
      { status: 400 },
    );
  }

  const lowerKey = s3Key.toLowerCase();
  if (lowerKey.endsWith(".webm")) return "video/webm";
  if (lowerKey.endsWith(".mov")) return "video/quicktime";
  if (lowerKey.endsWith(".ogg") || lowerKey.endsWith(".ogv")) {
    return "video/ogg";
  }
  return "video/mp4";
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = videoSearchParamsSchema.parse({
      q: searchParams.get("q") ?? undefined,
      tag: searchParams.get("tag") ?? undefined,
      kvKey: searchParams.get("kvKey") ?? undefined,
      kvValue: searchParams.get("kvValue") ?? undefined,
      scope: searchParams.get("scope") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    let userId: string | undefined;
    if (parsed.scope === "mine") {
      const user = await requireSessionUser(request);
      userId = user.id;
    }

    const result = await searchVideos({
      q: parsed.q,
      tag: parsed.tag,
      kvKey: parsed.kvKey,
      kvValue: parsed.kvValue,
      userId,
      page: parsed.page,
      limit: parsed.limit,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOriginIfPresent(request);
    const user = await requireSessionUser(request);
    const body = await readJsonBody(request);
    const parsed = createVideoSchema.parse(body);

    if (!isOwnedVideoKey(user.id, parsed.s3Key)) {
      throw new DomainError(
        "FORBIDDEN",
        "No tienes permiso para registrar esta clave s3Key",
        { status: 403 },
      );
    }

    const storage = getStorageService();
    const head = await storage.headObject(parsed.s3Key);
    if (!head) {
      throw new DomainError(
        "STORAGE_OBJECT_NOT_FOUND",
        "El archivo no se encontró en el almacenamiento S3; sube el vídeo antes de registrar los metadatos",
        { status: 404 },
      );
    }

    if (head.contentLength <= 0 || head.contentLength > MAX_VIDEO_SIZE_BYTES) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "El tamaño real del objeto en S3 está fuera de los límites permitidos (1 B - 500 MB)",
        { status: 400 },
      );
    }

    const verifiedContentType = resolveVerifiedContentType(
      head.contentType,
      parsed.s3Key,
    );

    const video = await createVideo({
      userId: user.id,
      ownerName: user.name,
      s3Key: parsed.s3Key,
      title: parsed.title,
      description: parsed.description,
      tags: parsed.tags,
      kv: parsed.kv,
      sizeBytes: head.contentLength,
      contentType: verifiedContentType,
    });

    return NextResponse.json(
      { video },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
