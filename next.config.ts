import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sem output: "standalone" — o Vercel builda com seu próprio runtime serverless.
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
