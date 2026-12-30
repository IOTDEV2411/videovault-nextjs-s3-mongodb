import { NextResponse } from "next/server";
import {
  buildClearSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { assertSameOriginIfPresent, handleRouteError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOriginIfPresent(request);

    const response = NextResponse.json(
      { ok: true },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      "",
      buildClearSessionCookieOptions(),
    );

    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
