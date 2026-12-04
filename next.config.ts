import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["node:sqlite", "@libsql/client"],
  outputFileTracingIncludes: { "/api/**/*": ["./src/lib/shared-database-worker.cjs", "./node_modules/@libsql/**/*", "./node_modules/libsql/**/*", "./node_modules/js-base64/**/*", "./node_modules/promise-limit/**/*", "./node_modules/ws/**/*", "./node_modules/detect-libc/**/*"] },
};

export default nextConfig;
