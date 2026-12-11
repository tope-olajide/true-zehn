import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Netlify sets CONTEXT during the build but not inside Next.js server functions at runtime.
  // Each deploy is built for exactly one context, so it is captured here at build time.
  env: {
    TRUEZEHN_BUILD_CONTEXT: process.env.CONTEXT ?? (process.env.NETLIFY_DEV === "true" ? "dev" : ""),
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
