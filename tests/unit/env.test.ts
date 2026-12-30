import { describe, expect, it } from "vitest";
import {
  getAppEnv,
  getAuthEnv,
  getEnv,
  getMongoEnv,
  getStorageEnv,
} from "@/lib/env";
import { DomainError, isDomainError } from "@/lib/types";

const VALID_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1:27017",
  MONGODB_DB: "videovault",
  APP_URL: "http://127.0.0.1:3000/",
  JWT_SECRET: "12345678901234567890123456789012",
  RUSTFS_ENDPOINT: "http://127.0.0.1:9000/",
  RUSTFS_ACCESS_KEY: "rustfsadmin",
  RUSTFS_SECRET_KEY: "rustfsadmin",
};

describe("lib/env", () => {
  it("validates full environment lazily and normalizes trailing slashes + defaults", () => {
    const env = getEnv(VALID_ENV);

    expect(env.MONGODB_URI).toBe("mongodb://127.0.0.1:27017");
    expect(env.MONGODB_DB).toBe("videovault");
    expect(env.APP_URL).toBe("http://127.0.0.1:3000");
    expect(env.RUSTFS_ENDPOINT).toBe("http://127.0.0.1:9000");
    expect(env.RUSTFS_REGION).toBe("us-east-1");
    expect(env.RUSTFS_BUCKET).toBe("videos");
    expect(env.JWT_SECRET).toHaveLength(32);
  });

  it("accepts mongodb+srv:// and https:// URLs", () => {
    const mongo = getMongoEnv({
      MONGODB_URI: "mongodb+srv://user:pass@cluster0.example.net/videovault",
      MONGODB_DB: "videovault_prod",
    });
    const app = getAppEnv({ APP_URL: "https://videovault.example.com/" });

    expect(mongo.MONGODB_URI).toContain("mongodb+srv://");
    expect(app.APP_URL).toBe("https://videovault.example.com");
  });

  it("rejects non-mongo protocols in MONGODB_URI and invalid MONGODB_DB", () => {
    expect(() =>
      getMongoEnv({
        MONGODB_URI: "http://127.0.0.1:27017",
        MONGODB_DB: "videovault",
      }),
    ).toThrow(DomainError);

    expect(() =>
      getMongoEnv({
        MONGODB_URI: "mongodb://127.0.0.1:27017",
        MONGODB_DB: "bad.db/name",
      }),
    ).toThrow(DomainError);
  });

  it("rejects APP_URL with non-http protocol or query/hash", () => {
    expect(() => getAppEnv({ APP_URL: "ftp://127.0.0.1:3000" })).toThrow(
      DomainError,
    );
    expect(() =>
      getAppEnv({ APP_URL: "http://127.0.0.1:3000/?foo=bar" }),
    ).toThrow(DomainError);
    expect(() =>
      getAppEnv({ APP_URL: "http://127.0.0.1:3000/#hash" }),
    ).toThrow(DomainError);
  });

  it("rejects missing or short JWT_SECRET with flattened error details", () => {
    try {
      getAuthEnv({ JWT_SECRET: "demasiado-corto" });
      expect.fail("Debe lanzar DomainError");
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) {
        expect(error.code).toBe("VALIDATION_ERROR");
        expect(error.status).toBe(500);
        expect(error.details).toMatchObject({
          fieldErrors: {
            JWT_SECRET: expect.any(Array),
          },
        });
      }
    }
  });

  it("rejects invalid RUSTFS_BUCKET name and missing credentials", () => {
    expect(() =>
      getStorageEnv({
        ...VALID_ENV,
        RUSTFS_BUCKET: "Invalid_Bucket_Name",
      }),
    ).toThrow(DomainError);

    expect(() =>
      getStorageEnv({
        RUSTFS_ENDPOINT: "http://127.0.0.1:9000",
        RUSTFS_ACCESS_KEY: "",
        RUSTFS_SECRET_KEY: "secret",
      }),
    ).toThrow(DomainError);
  });
});
