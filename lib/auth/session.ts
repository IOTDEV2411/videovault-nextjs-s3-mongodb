import { getAppEnv } from "@/lib/env";

export const SESSION_COOKIE_NAME = "videovault_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface SessionCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge: number;
}

export function buildSessionCookieOptions(
  appUrl?: string,
  maxAge = SESSION_MAX_AGE_SECONDS,
): SessionCookieOptions {
  const resolvedAppUrl = appUrl ?? getAppEnv().APP_URL;

  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: resolvedAppUrl.startsWith("https://"),
    maxAge,
  };
}

export function buildClearSessionCookieOptions(
  appUrl?: string,
): SessionCookieOptions {
  return buildSessionCookieOptions(appUrl, 0);
}

export function extractCookieValue(
  cookieHeader: string | null | undefined,
  cookieName = SESSION_COOKIE_NAME,
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const name = pair.slice(0, separatorIndex).trim();
    if (name !== cookieName) {
      continue;
    }

    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (rawValue.length === 0) {
      return null;
    }

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}
