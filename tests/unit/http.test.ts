import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  assertSameOriginIfPresent,
  handleRouteError,
  jsonError,
  readJsonBody,
} from "@/lib/http";
import { DomainError } from "@/lib/types";

describe("lib/http", () => {
  describe("readJsonBody", () => {
    it("parses valid JSON bodies", async () => {
      const req = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Demo" }),
      });

      await expect(readJsonBody(req)).resolves.toEqual({ title: "Demo" });
    });

    it("throws 400 VALIDATION_ERROR on empty or malformed JSON", async () => {
      const emptyReq = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        body: "   ",
      });
      await expect(readJsonBody(emptyReq)).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
      });

      const malformedReq = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        body: "{broken-json",
      });
      await expect(readJsonBody(malformedReq)).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
      });
    });
  });

  describe("assertSameOriginIfPresent", () => {
    it("allows requests without Origin header or with matching Origin", () => {
      const noOrigin = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
      });
      expect(() =>
        assertSameOriginIfPresent(noOrigin, "http://127.0.0.1:3000"),
      ).not.toThrow();

      const sameOrigin = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { Origin: "http://127.0.0.1:3000" },
      });
      expect(() =>
        assertSameOriginIfPresent(sameOrigin, "http://127.0.0.1:3000"),
      ).not.toThrow();

      const loopbackTwin = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { Origin: "http://localhost:3000" },
      });
      expect(() =>
        assertSameOriginIfPresent(loopbackTwin, "http://127.0.0.1:3000"),
      ).not.toThrow();
    });

    it("throws 403 FORBIDDEN on foreign or malformed Origin header", () => {
      const evilOrigin = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { Origin: "https://evil.example" },
      });
      expect(() =>
        assertSameOriginIfPresent(evilOrigin, "http://127.0.0.1:3000"),
      ).toThrowError(DomainError);

      const wrongPort = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { Origin: "http://127.0.0.1:4000" },
      });
      expect(() =>
        assertSameOriginIfPresent(wrongPort, "http://127.0.0.1:3000"),
      ).toThrowError(DomainError);

      const malformed = new Request("http://127.0.0.1:3000/api/test", {
        method: "POST",
        headers: { Origin: "not-a-valid-origin" },
      });
      expect(() =>
        assertSameOriginIfPresent(malformed, "http://127.0.0.1:3000"),
      ).toThrowError(DomainError);
    });
  });

  describe("jsonError and handleRouteError", () => {
    it("formats jsonError with Cache-Control: no-store and optional fieldErrors", async () => {
      const response = jsonError("VALIDATION_ERROR", "Campos inválidos", 400, {
        email: ["Correo inválido"],
      });

      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message: "Campos inválidos",
          fieldErrors: { email: ["Correo inválido"] },
        },
      });
    });

    it("maps Zod v4 errors via z.flattenError", async () => {
      const schema = z.object({
        title: z.string().min(3, "Mínimo 3 caracteres"),
      });
      const parsed = schema.safeParse({ title: "a" });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        const res = handleRouteError(parsed.error);
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.error.code).toBe("VALIDATION_ERROR");
        expect(body.error.fieldErrors?.title).toEqual(["Mínimo 3 caracteres"]);
      }
    });

    it("maps DomainError and hides internal details on 5xx / unknown errors", async () => {
      const forbiddenRes = handleRouteError(
        new DomainError("FORBIDDEN", "Solo el propietario puede editar"),
      );
      expect(forbiddenRes.status).toBe(403);
      await expect(forbiddenRes.json()).resolves.toEqual({
        error: {
          code: "FORBIDDEN",
          message: "Solo el propietario puede editar",
        },
      });

      const storageRes = handleRouteError(
        new DomainError(
          "STORAGE_ERROR",
          "secret-endpoint http://127.0.0.1:9000 failed",
        ),
      );
      expect(storageRes.status).toBe(502);
      const storageBody = await storageRes.json();
      expect(storageBody.error.code).toBe("STORAGE_ERROR");
      expect(storageBody.error.message).not.toContain("127.0.0.1:9000");

      const unknownRes = handleRouteError(
        new Error("MongoServerError: mongodb://admin:secret@10.0.0.1:27017"),
      );
      expect(unknownRes.status).toBe(500);
      const unknownBody = await unknownRes.json();
      expect(unknownBody.error.code).toBe("INTERNAL_ERROR");
      expect(unknownBody.error.message).not.toContain("mongodb://");
      expect(unknownBody.error.message).not.toContain("secret");
    });
  });
});
