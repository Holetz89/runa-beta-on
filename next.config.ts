import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sem output: "standalone" — o Vercel builda com seu próprio runtime serverless.
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // A página que dá permissão ao jogo de cartas não pode ser embutida em outro site.
  async headers() {
    return [{ source: '/conectar.html', headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }] }];
  },
};

export default nextConfig;
