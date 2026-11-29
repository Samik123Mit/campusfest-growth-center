import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page reads live data; nothing is cached, so edits show on the next request.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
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
