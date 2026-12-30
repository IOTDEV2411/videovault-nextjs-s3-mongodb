import { NextResponse } from "next/server";
import { signSessionToken } from "@/lib/auth/jwt";
import { hashPassword } from "@/lib/auth/password";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { createUser } from "@/lib/db/users";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  readJsonBody,
} from "@/lib/http";
import { registerSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    assertSameOriginIfPresent(request);
    const body = await readJsonBody(request);
    const parsed = registerSchema.parse(body);

    const passwordHash = await hashPassword(parsed.password);
    const user = await createUser({
      name: parsed.name,
      email: parsed.email,
      passwordHash,
    });

    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
    });

    const response = NextResponse.json(
      { user },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(),
    );

    return response;
  } catch (error) {
    return handleRouteError(error);
  }
}
