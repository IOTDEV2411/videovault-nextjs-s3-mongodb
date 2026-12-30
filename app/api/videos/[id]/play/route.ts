import { NextResponse } from "next/server";
import { findVideoById } from "@/lib/db/videos";
import { handleRouteError } from "@/lib/http";
import { getStorageService } from "@/lib/storage";
import { DomainError } from "@/lib/types";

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

    const play = await getStorageService().createPresignedPlayUrl({
      key: video.s3Key,
      contentType: video.contentType,
    });

    return NextResponse.json(
      {
        playUrl: play.playUrl,
        expiresInSeconds: play.expiresInSeconds,
        contentType: video.contentType,
        sizeBytes: video.sizeBytes,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
