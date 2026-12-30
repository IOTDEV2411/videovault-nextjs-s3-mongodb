import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/request";
import { getDashboardStats } from "@/lib/db/dashboard";
import { handleRouteError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser(request);
    const stats = await getDashboardStats(user.id);

    return NextResponse.json(stats, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
