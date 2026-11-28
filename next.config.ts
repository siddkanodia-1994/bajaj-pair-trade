import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ask crawlers not to index any response, including API routes and link previews.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
