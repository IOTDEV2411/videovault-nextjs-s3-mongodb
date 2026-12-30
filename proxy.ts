import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/auth/jwt";
import { extractCookieValue, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { getAppEnv } from "@/lib/env";
import { sanitizeNextPath } from "@/lib/validation";

function resolveRedirectBaseUrl(request: NextRequest): string {
  try {
    return getAppEnv().APP_URL;
  } catch {
    return request.nextUrl.origin;
  }
}

function isProtectedPath(pathname: string): boolean {
  return (
    pathname === "/subir" ||
    pathname.startsWith("/subir/") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/")
  );
}

function isAuthPagePath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/register";
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const token =
    request.cookies.get(SESSION_COOKIE_NAME)?.value ??
    extractCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME);

  const session = token ? await verifySessionToken(token) : null;
  const baseUrl = resolveRedirectBaseUrl(request);

  if (isProtectedPath(pathname)) {
    if (!session) {
      const safeNext = sanitizeNextPath(`${pathname}${search}`, "/dashboard");
      const loginUrl = new URL("/login", baseUrl);
      loginUrl.searchParams.set("next", safeNext);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  if (isAuthPagePath(pathname) && session) {
    const nextParam = request.nextUrl.searchParams.get("next");
    const destination = sanitizeNextPath(nextParam, "/dashboard");
    return NextResponse.redirect(new URL(destination, baseUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/subir/:path*", "/dashboard/:path*", "/login", "/register"],
};
