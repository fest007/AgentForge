import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: ".",
  },
  async rewrites() {
    return [
      {
        source: "/api/agent/:path*",
        destination: "http://localhost:8000/agent/:path*",
      },
    ];
  },
};

export default nextConfig;
