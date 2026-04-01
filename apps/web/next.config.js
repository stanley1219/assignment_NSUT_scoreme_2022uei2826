/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Allows importing from packages/shared directly without build step
    externalDir: true,
  },
  // Transpile the shared package so Next.js can handle its TypeScript
  transpilePackages: ["@shared/types"],
};

module.exports = nextConfig;
