import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { readShare } from "@/server/recaps/share-store";

export const alt = "A TrueZehn recap: measured numbers and the story behind them";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social card for a shared recap (UI spec §5.12), drawn from the Blobs snapshot; no database. */
export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const s = await readShare(token);
  const numbers = (s?.numbers ?? []).slice(0, 3);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "#0D1420", color: "#F6F7F8", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, color: "#9AA4B2" }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: "#E8A33D" }} />
          <span>TrueZehn{s ? ` · ${s.workspace}` : ""}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 28, color: "#9AA4B2" }}>{s ? s.period.label : "Recap"}</div>
          <div style={{ fontSize: 64, lineHeight: 1.1, maxWidth: 1050 }}>{s ? s.title.slice(0, 90) : "This link isn't available"}</div>
        </div>
        <div style={{ display: "flex", gap: 56 }}>
          {numbers.map((n) => (
            <div key={n.key} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 80, lineHeight: 1 }}>{n.value}</span>
              <span style={{ fontSize: 26, color: "#9AA4B2" }}>{n.label}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
