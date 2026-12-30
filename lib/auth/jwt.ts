import { SignJWT, jwtVerify } from "jose";
import { getAuthEnv } from "@/lib/env";
import type { SessionPayload } from "@/lib/types";

export const SESSION_JWT_ALGORITHM = "HS256" as const;
export const SESSION_TTL = "7d";

function encodeSecret(secret?: string): Uint8Array {
  const resolved = secret ?? getAuthEnv().JWT_SECRET;
  return new TextEncoder().encode(resolved);
}

export async function signSessionToken(
  payload: SessionPayload,
  options?: { secret?: string; expiresIn?: string | number },
): Promise<string> {
  const secretKey = encodeSecret(options?.secret);

  return new SignJWT({
    email: payload.email,
    name: payload.name,
  })
    .setProtectedHeader({ alg: SESSION_JWT_ALGORITHM, typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(options?.expiresIn ?? SESSION_TTL)
    .sign(secretKey);
}

export async function verifySessionToken(
  token: string,
  options?: { secret?: string },
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") {
    return null;
  }

  try {
    const secretKey = encodeSecret(options?.secret);
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: [SESSION_JWT_ALGORITHM],
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      typeof payload.email !== "string" ||
      payload.email.length === 0 ||
      typeof payload.name !== "string" ||
      payload.name.length === 0
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}
