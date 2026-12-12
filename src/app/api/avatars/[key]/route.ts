import { readAvatar } from "@/server/profiles/avatar-store";

/**
 * Serves an avatar from Netlify Blobs. Keys are random and never reused, so responses are cached
 * for a year at the CDN and in browsers; the function runs at most once per key per CDN node.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/avatars/[key]">) {
  const { key } = await ctx.params;
  const avatar = await readAvatar(key);
  if (!avatar) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(avatar.data, {
    headers: {
      "Content-Type": avatar.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
