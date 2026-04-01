import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    // External service retries (3x with exponential backoff) can add up to ~7s per test.
    // Keep timeouts generous enough that retry tests never spuriously fail.
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["node_modules", "dist", "tests", "prisma"],
    },
  },
  resolve: {
    alias: {
      // Map the workspace package name to its TypeScript source directly.
      // This lets vitest resolve "@shared/types" without a build step.
      "@shared/types": resolve(
        __dirname,
        "../../packages/shared/src/index.ts",
      ),
    },
  },
});
