import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Home is just the matters list. A config redirect avoids calling redirect()
  // during prerendering of `/`.
  async redirects() {
    return [{ source: "/", destination: "/matters", permanent: false }];
  },
  partialPrefetching: true,
  // Contracts are bigger than the 1 MB Server Action default.
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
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
