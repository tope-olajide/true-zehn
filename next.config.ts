import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // User guides are read from content/docs; keep them with the server bundle in case a page renders at runtime.
  outputFileTracingIncludes: { "/docs/**": ["./content/docs/**"] },
  experimental: {
    // Avatars are capped at 1 MB (validated in the action); the multipart envelope needs headroom.
    serverActions: { bodySizeLimit: "2mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
