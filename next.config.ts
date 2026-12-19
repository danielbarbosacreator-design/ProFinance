import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Telas antigas: tudo vive no Início agora.
  async redirects() {
    return ["/contas", "/negocio", "/projecao", "/casal"].map((source) => ({ source, destination: "/painel", permanent: false }));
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
