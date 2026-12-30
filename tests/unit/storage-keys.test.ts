import { describe, expect, it } from "vitest";
import { buildVideoObjectKey, isOwnedVideoKey } from "@/lib/storage/keys";
import { DomainError } from "@/lib/types";

describe("lib/storage/keys", () => {
  const userA = "507f1f77bcf86cd799439011";
  const userB = "507f1f77bcf86cd799439022";

  it("builds scoped keys users/<userId>/<uuid>-<safeFilename>", () => {
    const key = buildVideoObjectKey(
      userA,
      "../../mi carpeta/Demo Video (1).mp4",
      "11111111-2222-3333-4444-555555555555",
    );

    expect(key).toBe(
      `users/${userA}/11111111-2222-3333-4444-555555555555-Demo-Video-1.mp4`,
    );
    expect(isOwnedVideoKey(userA, key)).toBe(true);
    expect(isOwnedVideoKey(userB, key)).toBe(false);
  });

  it("throws DomainError when userId is invalid for key construction", () => {
    expect(() => buildVideoObjectKey("../admin", "clip.mp4")).toThrow(
      DomainError,
    );
    expect(() => buildVideoObjectKey("", "clip.mp4")).toThrow(DomainError);
  });

  it("rejects traversal, backslashes, nested paths, control chars and foreign prefixes", () => {
    const invalidKeys = [
      "",
      `users/${userB}/uuid-demo.mp4`,
      `users/${userA}/../${userB}/uuid-demo.mp4`,
      `users/${userA}\\uuid-demo.mp4`,
      `users/${userA}/sub/uuid-demo.mp4`,
      `/users/${userA}/uuid-demo.mp4`,
      `users/${userA}/`,
      `users/${userA}/clip\u0000.mp4`,
      `videos/${userA}/uuid-demo.mp4`,
    ];

    for (const candidate of invalidKeys) {
      expect(isOwnedVideoKey(userA, candidate)).toBe(false);
    }

    expect(isOwnedVideoKey("../bad", `users/${userA}/uuid-demo.mp4`)).toBe(
      false,
    );
  });
});
