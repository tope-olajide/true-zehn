import type { MetadataRoute } from "next";

/** Web app manifest: lets people install TrueZehn and is required by some browsers for push. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TrueZehn",
    short_name: "TrueZehn",
    description: "Your team's daily briefing and long-term memory.",
    start_url: "/app",
    display: "standalone",
    background_color: "#0f1115",
    theme_color: "#13786C",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    // Android share sheet → Save to library (FR-040).
    share_target: { action: "/save", method: "GET", params: { title: "title", text: "text", url: "url" } },
  } as MetadataRoute.Manifest;
}
