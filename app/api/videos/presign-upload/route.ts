import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/request";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  readJsonBody,
} from "@/lib/http";
import { getStorageService } from "@/lib/storage";
import { buildVideoObjectKey } from "@/lib/storage/keys";
import { MAX_VIDEO_SIZE_BYTES, presignUploadSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    assertSameOriginIfPresent(request);
    const user = await requireSessionUser(request);
    const body = await readJsonBody(request);
    const parsed = presignUploadSchema.parse(body);

    const storage = getStorageService();
    await storage.ensureBucketWithCors();

    const s3Key = buildVideoObjectKey(user.id, parsed.filename);
    const presigned = await storage.createPresignedUploadUrl({
      key: s3Key,
      contentType: parsed.contentType,
      sizeBytes: parsed.sizeBytes,
    });

    return NextResponse.json(
      {
        uploadUrl: presigned.uploadUrl,
        s3Key: presigned.s3Key,
        contentType: parsed.contentType,
        expiresInSeconds: presigned.expiresInSeconds,
        maxSizeBytes: MAX_VIDEO_SIZE_BYTES,
        requiredHeaders: presigned.requiredHeaders,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
