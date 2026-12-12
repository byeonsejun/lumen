import type { NextConfig } from "next";

// public/ 의 3D 파일은 이름에 해시가 없어 영구 캐시(immutable)는 못 쓴다. 바꿀 일은 거의 없으니
// 일주일은 묻지 않고 쓰고, 그 뒤 한 달은 낡은 것을 먼저 쓰면서 뒤에서 확인한다
const ASSET_CACHE = "public, max-age=604800, stale-while-revalidate=2592000";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  images: { remotePatterns: [{ protocol: "https", hostname: "cdn.polyhaven.com", pathname: "/asset_img/**" }] },
  partialPrefetching: true,
  async headers() {
    return ["/models/:path*", "/hdri/:path*", "/detect-gpu/:path*"].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: ASSET_CACHE }],
    }));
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
