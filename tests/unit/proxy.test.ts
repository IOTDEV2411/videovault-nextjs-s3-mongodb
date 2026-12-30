import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signSessionToken } from "@/lib/auth/jwt";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { config, proxy } from "@/proxy";

const ORIGINAL_APP_URL = process.env.APP_URL;
const ORIGINAL_JWT_SECRET = process.env.JWT_SECRET;
const TEST_SECRET = "secreto-proxy-de-pruebas-con-mas-de-32-caracteres";
const TEST_APP_URL = "http://127.0.0.1:3000";

function makeRequest(path: string, cookieValue?: string): NextRequest {
  const headers = new Headers();
  if (cookieValue !== undefined) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${cookieValue}`);
  }
  return new NextRequest(`${TEST_APP_URL}${path}`, { headers });
}

describe("proxy.ts", () => {
  beforeEach(() => {
    process.env.APP_URL = TEST_APP_URL;
    process.env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = ORIGINAL_APP_URL;

    if (ORIGINAL_JWT_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = ORIGINAL_JWT_SECRET;
  });

  it("declares expected matcher without runtime config", () => {
    expect(config.matcher).toEqual([
      "/subir/:path*",
      "/dashboard/:path*",
      "/login",
      "/register",
    ]);
    expect("runtime" in config).toBe(false);
  });

  it("redirects unauthenticated requests on /subir and /dashboard to /login?next=...", async () => {
    const resSubir = await proxy(makeRequest("/subir"));
    expect(resSubir.status).toBe(307);
    expect(resSubir.headers.get("location")).toBe(
      `${TEST_APP_URL}/login?next=%2Fsubir`,
    );

    const resDash = await proxy(makeRequest("/dashboard?tab=recent"));
    expect(resDash.status).toBe(307);
    expect(resDash.headers.get("location")).toBe(
      `${TEST_APP_URL}/login?next=%2Fdashboard%3Ftab%3Drecent`,
    );

    const resBadToken = await proxy(makeRequest("/subir", "invalid.jwt.token"));
    expect(resBadToken.status).toBe(307);
    expect(resBadToken.headers.get("location")).toBe(
      `${TEST_APP_URL}/login?next=%2Fsubir`,
    );
  });

  it("allows authenticated users on /subir and /dashboard", async () => {
    const token = await signSessionToken(
      {
        sub: "507f1f77bcf86cd799439011",
        email: "ana@example.com",
        name: "Ana",
      },
      { secret: TEST_SECRET },
    );

    const resSubir = await proxy(makeRequest("/subir", token));
    expect(resSubir.status).toBe(200);
    expect(resSubir.headers.get("location")).toBeNull();

    const resDash = await proxy(makeRequest("/dashboard", token));
    expect(resDash.status).toBe(200);
    expect(resDash.headers.get("location")).toBeNull();
  });

  it("allows guests on /login and /register and redirects authenticated users safely", async () => {
    const guestLogin = await proxy(makeRequest("/login"));
    expect(guestLogin.status).toBe(200);
    expect(guestLogin.headers.get("location")).toBeNull();

    const token = await signSessionToken(
      {
        sub: "507f1f77bcf86cd799439011",
        email: "ana@example.com",
        name: "Ana",
      },
      { secret: TEST_SECRET },
    );

    const authLoginWithNext = await proxy(
      makeRequest("/login?next=%2Fsubir", token),
    );
    expect(authLoginWithNext.status).toBe(307);
    expect(authLoginWithNext.headers.get("location")).toBe(
      `${TEST_APP_URL}/subir`,
    );

    const authLoginOpenRedirect = await proxy(
      makeRequest("/login?next=%2F%2Fevil.com", token),
    );
    expect(authLoginOpenRedirect.status).toBe(307);
    expect(authLoginOpenRedirect.headers.get("location")).toBe(
      `${TEST_APP_URL}/dashboard`,
    );

    const authRegisterExternal = await proxy(
      makeRequest("/register?next=https%3A%2F%2Fevil.com", token),
    );
    expect(authRegisterExternal.status).toBe(307);
    expect(authRegisterExternal.headers.get("location")).toBe(
      `${TEST_APP_URL}/dashboard`,
    );
  });
});
