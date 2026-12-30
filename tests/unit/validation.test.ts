import { describe, expect, it } from "vitest";
import {
  ALLOWED_VIDEO_CONTENT_TYPES,
  MAX_VIDEO_SIZE_BYTES,
  createVideoSchema,
  escapeRegex,
  formatZodError,
  loginSchema,
  objectIdSchema,
  presignUploadSchema,
  registerSchema,
  sanitizeFilename,
  sanitizeNextPath,
  updateVideoSchema,
  videoSearchParamsSchema,
} from "@/lib/validation";

describe("lib/validation", () => {
  describe("auth schemas", () => {
    it("normalizes email and enforces minimum 8-char password in registerSchema", () => {
      const ok = registerSchema.parse({
        name: "  Ana Pérez  ",
        email: "  ANA@Example.COM ",
        password: "Password123",
      });
      expect(ok).toEqual({
        name: "Ana Pérez",
        email: "ana@example.com",
        password: "Password123",
      });

      expect(
        registerSchema.safeParse({
          name: "Ana",
          email: "ana@example.com",
          password: "1234567",
        }).success,
      ).toBe(false);

      expect(
        registerSchema.safeParse({
          name: "A",
          email: "not-an-email",
          password: "Password123",
        }).success,
      ).toBe(false);
    });

    it("normalizes email in loginSchema and rejects empty password", () => {
      const ok = loginSchema.parse({
        email: " USER@Demo.ES ",
        password: "secret",
      });
      expect(ok.email).toBe("user@demo.es");
      expect(
        loginSchema.safeParse({ email: "user@demo.es", password: "" }).success,
      ).toBe(false);
    });
  });

  describe("sanitizeNextPath", () => {
    it("accepts safe relative paths with query and hash", () => {
      expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
      expect(sanitizeNextPath("/subir")).toBe("/subir");
      expect(sanitizeNextPath("/videos/507f1f77bcf86cd799439011?q=demo#top")).toBe(
        "/videos/507f1f77bcf86cd799439011?q=demo#top",
      );
    });

    it("rejects open redirects, backslashes, schemes and control characters", () => {
      const attacks = [
        null,
        undefined,
        "",
        "   ",
        "//evil.com",
        "//evil.com/path",
        "/\\evil.com",
        "/dashboard\\..\\evil",
        "https://evil.com/dashboard",
        "http://evil.com",
        "javascript:alert(1)",
        "/javascript:alert(1)",
        "/http://evil.com",
        "/subir\r\nSet-Cookie:a=1",
        "/subir\u0000",
        "dashboard",
      ];

      for (const value of attacks) {
        expect(sanitizeNextPath(value)).toBe("/dashboard");
      }

      expect(sanitizeNextPath("//evil.com", "/")).toBe("/");
    });
  });

  describe("sanitizeFilename", () => {
    it("strips directory traversal, path separators, null bytes and control chars", () => {
      expect(sanitizeFilename("../../etc/passwd.mp4")).toBe("passwd.mp4");
      expect(sanitizeFilename("C:\\Users\\demo\\mi video (1).mp4")).toBe(
        "mi-video-1.mp4",
      );
      expect(sanitizeFilename("clip\u0000name\n.webm")).toBe("clipname.webm");
      expect(sanitizeFilename("a..b..c.mp4")).toBe("a.b.c.mp4");
      expect(sanitizeFilename("../../../")).toBe("video");
      expect(sanitizeFilename("...")).toBe("video");
    });

    it("truncates overly long filenames while keeping extension", () => {
      const longName = `${"a".repeat(140)}.mp4`;
      const sanitized = sanitizeFilename(longName);
      expect(sanitized.length).toBeLessThanOrEqual(100);
      expect(sanitized.endsWith(".mp4")).toBe(true);
    });
  });

  describe("presignUploadSchema", () => {
    it("accepts all allowed video MIME types and valid byte sizes", () => {
      for (const contentType of ALLOWED_VIDEO_CONTENT_TYPES) {
        const parsed = presignUploadSchema.safeParse({
          filename: "demo.mp4",
          contentType,
          sizeBytes: 1024,
        });
        expect(parsed.success).toBe(true);
      }

      expect(
        presignUploadSchema.safeParse({
          filename: "max.mp4",
          contentType: "video/mp4",
          sizeBytes: MAX_VIDEO_SIZE_BYTES,
        }).success,
      ).toBe(true);
    });

    it("rejects disallowed MIME types, out-of-range sizes and control chars", () => {
      expect(
        presignUploadSchema.safeParse({
          filename: "doc.pdf",
          contentType: "application/pdf",
          sizeBytes: 1024,
        }).success,
      ).toBe(false);

      expect(
        presignUploadSchema.safeParse({
          filename: "empty.mp4",
          contentType: "video/mp4",
          sizeBytes: 0,
        }).success,
      ).toBe(false);

      expect(
        presignUploadSchema.safeParse({
          filename: "huge.mp4",
          contentType: "video/mp4",
          sizeBytes: MAX_VIDEO_SIZE_BYTES + 1,
        }).success,
      ).toBe(false);

      expect(
        presignUploadSchema.safeParse({
          filename: "bad\u0007.mp4",
          contentType: "video/mp4",
          sizeBytes: 100,
        }).success,
      ).toBe(false);
    });
  });

  describe("createVideoSchema and updateVideoSchema", () => {
    it("deduplicates/lowercases tags and validates kv array", () => {
      const parsed = createVideoSchema.parse({
        s3Key: "users/507f1f77bcf86cd799439011/uuid-demo.mp4",
        title: "  Demo Next.js 16  ",
        description: "  Tutorial completo  ",
        tags: ["NextJS", "  nextjs ", "S3"],
        kv: [
          { key: "proyecto", value: "videovault" },
          { key: "entorno_1", value: "local" },
        ],
      });

      expect(parsed.title).toBe("Demo Next.js 16");
      expect(parsed.tags).toEqual(["nextjs", "s3"]);
      expect(parsed.kv).toEqual([
        { key: "proyecto", value: "videovault" },
        { key: "entorno_1", value: "local" },
      ]);
    });

    it("rejects dots, dollar signs and duplicate keys in kv, plus traversal in s3Key", () => {
      expect(
        createVideoSchema.safeParse({
          s3Key: "users/u1/demo.mp4",
          title: "Test",
          kv: [{ key: "bad.key", value: "v" }],
        }).success,
      ).toBe(false);

      expect(
        createVideoSchema.safeParse({
          s3Key: "users/u1/demo.mp4",
          title: "Test",
          kv: [{ key: "$where", value: "1" }],
        }).success,
      ).toBe(false);

      const dupResult = createVideoSchema.safeParse({
        s3Key: "users/u1/demo.mp4",
        title: "Test",
        kv: [
          { key: "Cliente", value: "Acme" },
          { key: "cliente", value: "Beta" },
        ],
      });
      expect(dupResult.success).toBe(false);

      expect(
        createVideoSchema.safeParse({
          s3Key: "users/u1/../u2/demo.mp4",
          title: "Test",
        }).success,
      ).toBe(false);
    });

    it("allows only metadata fields in updateVideoSchema and rejects empty or forbidden patches", () => {
      expect(
        updateVideoSchema.safeParse({ title: "Nuevo título" }).success,
      ).toBe(true);

      expect(updateVideoSchema.safeParse({}).success).toBe(false);

      expect(
        updateVideoSchema.safeParse({
          title: "Nuevo",
          s3Key: "users/other/hack.mp4",
        }).success,
      ).toBe(false);

      expect(
        updateVideoSchema.safeParse({
          title: "Nuevo",
          sizeBytes: 999,
        }).success,
      ).toBe(false);

      expect(
        updateVideoSchema.safeParse({
          title: "Nuevo",
          userId: "507f1f77bcf86cd799439011",
        }).success,
      ).toBe(false);
    });
  });

  describe("videoSearchParamsSchema, objectIdSchema, escapeRegex, formatZodError", () => {
    it("parses search params with bounded defaults and normalizes empty strings", () => {
      const defaults = videoSearchParamsSchema.parse({
        q: "   ",
        tag: " Demo ",
        kvKey: "cliente",
        kvValue: "Acme",
      });
      expect(defaults).toEqual({
        q: undefined,
        tag: "demo",
        kvKey: "cliente",
        kvValue: "Acme",
        scope: "public",
        page: 1,
        limit: 12,
      });

      expect(
        videoSearchParamsSchema.safeParse({ limit: 100 }).success,
      ).toBe(false);
      expect(
        videoSearchParamsSchema.safeParse({ kvKey: "$ne" }).success,
      ).toBe(false);
    });

    it("validates 24-hex ObjectId strings", () => {
      expect(objectIdSchema.safeParse("507f1f77bcf86cd799439011").success).toBe(
        true,
      );
      expect(objectIdSchema.safeParse("invalid-id").success).toBe(false);
    });

    it("escapes regex metacharacters safely", () => {
      const raw = "C++ (demo) [v1.0]*?$^\\|";
      const escaped = escapeRegex(raw);
      expect(new RegExp(escaped).test(raw)).toBe(true);
      expect(new RegExp(`^${escaped}$`).test("C demo v10")).toBe(false);
    });

    it("formats Zod errors cleanly using z.flattenError", () => {
      const result = registerSchema.safeParse({
        name: "A",
        email: "bad",
        password: "123",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        const formatted = formatZodError(result.error);
        expect(formatted.message.length).toBeGreaterThan(0);
        expect(formatted.fieldErrors.name?.length).toBeGreaterThan(0);
        expect(formatted.fieldErrors.email?.length).toBeGreaterThan(0);
        expect(formatted.fieldErrors.password?.length).toBeGreaterThan(0);
      }
    });
  });
});
