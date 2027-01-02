import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Content-Security-Policy is set in proxy.ts, because it changes per visit.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // The PDF reader runs in this file. It gets the file's bytes from the
        // page, so it needs no network, and a harmful PDF gets none either.
        // Vercel adds a folder to the path, so any folder matches.
        source: "/_next/static/:path*/:file(pdf\\.worker.*)",
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'" }],
      },
    ];
  },
};

export default nextConfig;
