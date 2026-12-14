import { recapPdf } from "@/server/recaps/pdf";
import { readShare } from "@/server/recaps/share-store";
import { fileName } from "@/server/recaps/snapshot";

/** PDF of a shared recap, built from the Blobs snapshot (no database). */
export async function GET(_request: Request, ctx: RouteContext<"/r/[token]/pdf">) {
  const { token } = await ctx.params;
  const s = await readShare(token);
  if (!s) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const bytes = await recapPdf(s);
  return new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fileName(s.title)}.pdf"`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
