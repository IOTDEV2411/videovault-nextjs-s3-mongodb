import { NextResponse } from "next/server";
import { pingDatabase } from "@/lib/mongodb";
import { getStorageService } from "@/lib/storage";

export async function GET() {
  const [mongoOk, storageOk] = await Promise.all([
    pingDatabase().catch(() => false),
    getStorageService()
      .pingStorage()
      .catch(() => false),
  ]);

  const allOk = mongoOk && storageOk;

  return NextResponse.json(
    {
      status: allOk ? "ok" : "degraded",
      checks: {
        mongodb: mongoOk ? "ok" : "error",
        storage: storageOk ? "ok" : "error",
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: allOk ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
