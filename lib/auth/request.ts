import type { Db } from "mongodb";
import { verifySessionToken } from "@/lib/auth/jwt";
import { extractCookieValue, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { findPublicUserById } from "@/lib/db/users";
import { DomainError, type PublicUserDto } from "@/lib/types";

export async function getOptionalSessionUser(
  request: Request,
  db?: Db,
): Promise<PublicUserDto | null> {
  const token = extractCookieValue(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME,
  );
  if (!token) {
    return null;
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return null;
  }

  try {
    return await findPublicUserById(payload.sub, db);
  } catch {
    return null;
  }
}

export async function requireSessionUser(
  request: Request,
  db?: Db,
): Promise<PublicUserDto> {
  const user = await getOptionalSessionUser(request, db);
  if (!user) {
    throw new DomainError(
      "UNAUTHORIZED",
      "Debes iniciar sesión para realizar esta acción",
      { status: 401 },
    );
  }
  return user;
}
