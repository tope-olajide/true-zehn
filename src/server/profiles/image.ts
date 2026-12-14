/** Avatar validation (pure). Only raster formats are accepted; SVG is refused because it can carry script. */
export const AVATAR_MAX_BYTES = 1024 * 1024;

export type AvatarType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

/** Detects the real type from the file's first bytes, ignoring the browser-supplied type. */
export function sniffImageType(bytes: Uint8Array): AvatarType | null {
  const at = (i: number) => bytes[i];
  const ascii = (start: number, s: string) => [...s].every((c, i) => at(start + i) === c.charCodeAt(0));
  if (bytes.length >= 8 && at(0) === 0x89 && ascii(1, "PNG") && at(4) === 0x0d && at(5) === 0x0a) return "image/png";
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (bytes.length >= 6 && (ascii(0, "GIF87a") || ascii(0, "GIF89a"))) return "image/gif";
  return null;
}

export function avatarProblem(size: number, type: AvatarType | null): string | null {
  if (size === 0) return "Choose an image file.";
  if (size > AVATAR_MAX_BYTES) return "Use an image of 1 MB or less.";
  if (!type) return "Use a PNG, JPEG, WebP, or GIF image.";
  return null;
}
