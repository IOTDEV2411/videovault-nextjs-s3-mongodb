import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/request";
import {
  deleteVideoRecord,
  findVideoById,
  updateVideoMetadata,
} from "@/lib/db/videos";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  readJsonBody,
} from "@/lib/http";
import { getStorageService } from "@/lib/storage";
import { DomainError } from "@/lib/types";
import { updateVideoSchema } from "@/lib/validation";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { id } = await params;
    const video = await findVideoById(id);
    if (!video) {
      throw new DomainError("VIDEO_NOT_FOUND", "Vídeo no encontrado", {
        status: 404,
      });
    }

    return NextResponse.json(
      { video },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    assertSameOriginIfPresent(request);
    const user = await requireSessionUser(request);
    const { id } = await params;
    const body = await readJsonBody(request);
    const patch = updateVideoSchema.parse(body);

    const video = await updateVideoMetadata(id, user.id, patch);

    return NextResponse.json(
      { video },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    assertSameOriginIfPresent(request);
    const user = await requireSessionUser(request);
    const { id } = await params;

    const existing = await findVideoById(id);
    if (!existing) {
      throw new DomainError("VIDEO_NOT_FOUND", "Vídeo no encontrado", {
        status: 404,
      });
    }

    if (existing.userId !== user.id) {
      throw new DomainError(
        "FORBIDDEN",
        "No tienes permiso para eliminar este vídeo",
        { status: 403 },
      );
    }

    await getStorageService().deleteObject(existing.s3Key);
    await deleteVideoRecord(id, user.id);

    return NextResponse.json(
      { ok: true, id: existing.id },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
