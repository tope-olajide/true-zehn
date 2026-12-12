import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES, avatarProblem, sniffImageType } from "./image";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("avatar images", () => {
  it("detects formats from magic bytes", () => {
    expect(sniffImageType(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(bytes("GIF89a"))).toBe("image/gif");
  });
  it("refuses SVG and other content", () => {
    expect(sniffImageType(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImageType(bytes("<html>"))).toBeNull();
  });
  it("enforces the 1 MB cap", () => {
    expect(avatarProblem(AVATAR_MAX_BYTES, "image/png")).toBeNull();
    expect(avatarProblem(AVATAR_MAX_BYTES + 1, "image/png")).toMatch(/1 MB/);
    expect(avatarProblem(0, null)).toMatch(/Choose/);
    expect(avatarProblem(10, null)).toMatch(/PNG/);
  });
});
