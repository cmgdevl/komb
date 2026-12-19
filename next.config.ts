import type { NextConfig } from "next";

// When KOMB_API_ORIGIN is set (for example on a Vercel frontend), every /api call is
// forwarded to that backend, so the Gemini key and the radar database stay on one server.
const apiOrigin = process.env.KOMB_API_ORIGIN?.trim().replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    if (!apiOrigin) return [];
    return {
      beforeFiles: [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
