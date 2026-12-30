import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/auth/jwt";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  buildClearSessionCookieOptions,
  buildSessionCookieOptions,
  extractCookieValue,
} from "@/lib/auth/session";

const TEST_SECRET = "super-secreto-de-pruebas-con-mas-de-32-caracteres";
const OTHER_SECRET = "otro-secreto-diferente-con-mas-de-32-caracteres";

describe("lib/auth", () => {
  describe("password (bcryptjs)", () => {
    it("hashes passwords with distinct salts and verifies correctly", async () => {
      const hashA = await hashPassword("ClaveSegura123", 4);
      const hashB = await hashPassword("ClaveSegura123", 4);

      expect(hashA).not.toBe("ClaveSegura123");
      expect(hashA).not.toBe(hashB);
      expect(await verifyPassword("ClaveSegura123", hashA)).toBe(true);
      expect(await verifyPassword("OtraClave999", hashA)).toBe(false);
      expect(await verifyPassword("", hashA)).toBe(false);
      expect(await verifyPassword("ClaveSegura123", "")).toBe(false);
    });
  });

  describe("jwt (jose HS256)", () => {
    it("signs and verifies a valid HS256 session token", async () => {
      const token = await signSessionToken(
        {
          sub: "507f1f77bcf86cd799439011",
          email: "ana@example.com",
          name: "Ana Pérez",
        },
        { secret: TEST_SECRET },
      );

      const verified = await verifySessionToken(token, { secret: TEST_SECRET });
      expect(verified).toEqual({
        sub: "507f1f77bcf86cd799439011",
        email: "ana@example.com",
        name: "Ana Pérez",
      });
    });

    it("rejects expired, tampered, malformed and wrong-secret tokens", async () => {
      const expired = await signSessionToken(
        {
          sub: "507f1f77bcf86cd799439011",
          email: "ana@example.com",
          name: "Ana",
        },
        { secret: TEST_SECRET, expiresIn: "-5s" },
      );
      expect(await verifySessionToken(expired, { secret: TEST_SECRET })).toBeNull();

      const valid = await signSessionToken(
        {
          sub: "507f1f77bcf86cd799439011",
          email: "ana@example.com",
          name: "Ana",
        },
        { secret: TEST_SECRET },
      );

      expect(await verifySessionToken(valid, { secret: OTHER_SECRET })).toBeNull();

      const parts = valid.split(".");
      const tamperedPayload = Buffer.from(
        JSON.stringify({ sub: "admin", email: "evil@example.com", name: "Evil" }),
      ).toString("base64url");
      const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
      expect(await verifySessionToken(tampered, { secret: TEST_SECRET })).toBeNull();

      expect(await verifySessionToken("", { secret: TEST_SECRET })).toBeNull();
      expect(
        await verifySessionToken("not.a.jwt", { secret: TEST_SECRET }),
      ).toBeNull();

      const incompleteToken = await new SignJWT({ name: "SinEmail" })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("507f1f77bcf86cd799439011")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(TEST_SECRET));
      expect(
        await verifySessionToken(incompleteToken, { secret: TEST_SECRET }),
      ).toBeNull();
    });
  });

  describe("session cookies", () => {
    it("sets Secure strictly based on http: vs https: APP_URL", () => {
      expect(SESSION_COOKIE_NAME).toBe("videovault_session");

      const httpOpts = buildSessionCookieOptions("http://127.0.0.1:3000");
      expect(httpOpts).toEqual({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: false,
        maxAge: SESSION_MAX_AGE_SECONDS,
      });

      const httpsOpts = buildSessionCookieOptions("https://videovault.app");
      expect(httpsOpts).toEqual({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: true,
        maxAge: SESSION_MAX_AGE_SECONDS,
      });

      const clearOpts = buildClearSessionCookieOptions("https://videovault.app");
      expect(clearOpts.maxAge).toBe(0);
      expect(clearOpts.secure).toBe(true);
    });

    it("extracts cookie values safely from Cookie headers", () => {
      expect(
        extractCookieValue("theme=dark; videovault_session=abc.def.ghi; x=1"),
      ).toBe("abc.def.ghi");
      expect(
        extractCookieValue("videovault_session=token%3Dwith%3Dequals"),
      ).toBe("token=with=equals");
      expect(extractCookieValue("other=1; videovault_session=")).toBeNull();
      expect(extractCookieValue("other=1")).toBeNull();
      expect(extractCookieValue(null)).toBeNull();
      expect(extractCookieValue(undefined)).toBeNull();
    });
  });
});
