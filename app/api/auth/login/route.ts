import { NextResponse } from "next/server";
import { signSessionToken } from "@/lib/auth/jwt";
import { verifyPassword } from "@/lib/auth/password";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { toPublicUserDto } from "@/lib/db/common";
import { findUserByEmailWithHash } from "@/lib/db/users";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  readJsonBody,
} from "@/lib/http";
import { DomainError } from "@/lib/types";
import { loginSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    assertSameOriginIfPresent(request);
    const body = await readJsonBody(request);
    const parsed = loginSchema.parse(body);

    const userDoc = await findUserByEmailWithHash(parsed.email);
    const passwordMatches = userDoc
      ? await verifyPassword(parsed.password, userDoc.passwordHash)
      : false;

    if (!userDoc || !passwordMatches) {
      throw new DomainError(
        "INVALID_CREDENTIALS",
        "Correo electrónico o contraseña incorrectos",
        { status: 401 },
      );
    }

    const user = toPublicUserDto(userDoc);
    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
    });

    const response = NextResponse.json(
      { user },
      {
        status: 200,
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
