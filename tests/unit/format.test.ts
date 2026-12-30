import { describe, expect, it } from "vitest";
import { formatBytes, formatIsoDateES } from "@/lib/format";

describe("lib/format", () => {
  describe("formatBytes", () => {
    it("normalizes 0, -0, negative and non-finite inputs to 0 B", () => {
      expect(formatBytes(0)).toBe("0 B");
      expect(formatBytes(-0)).toBe("0 B");
      expect(formatBytes(-1024)).toBe("0 B");
      expect(formatBytes(Number.NaN)).toBe("0 B");
      expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("0 B");
    });

    it("formats B, KB, MB and GB deterministically", () => {
      expect(formatBytes(512)).toBe("512 B");
      expect(formatBytes(1024)).toBe("1 KB");
      expect(formatBytes(1536)).toBe("1.5 KB");
      expect(formatBytes(1024 * 1024)).toBe("1 MB");
      expect(formatBytes(500 * 1024 * 1024)).toBe("500 MB");
      expect(formatBytes(1024 ** 3)).toBe("1 GB");
      expect(formatBytes(1.5 * 1024 ** 3)).toBe("1.5 GB");
    });
  });

  describe("formatIsoDateES", () => {
    it("formats ISO dates deterministically in Europe/Madrid timezone", () => {
      const winter = formatIsoDateES("2026-01-15T10:30:00.000Z");
      expect(winter).toContain("15");
      expect(winter).toContain("2026");
      expect(winter).toContain("11:30");

      const summer = formatIsoDateES("2026-07-15T10:30:00.000Z");
      expect(summer).toContain("15");
      expect(summer).toContain("2026");
      expect(summer).toContain("12:30");
    });

    it("returns a safe fallback for invalid dates", () => {
      expect(formatIsoDateES("not-a-date")).toBe("Fecha inválida");
    });
  });
});
