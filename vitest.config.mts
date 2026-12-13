import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
      "@tests/": fileURLToPath(new URL("./tests/", import.meta.url)),
      // `server-only` throws outside a React Server environment; tests run server code directly.
      "server-only": fileURLToPath(new URL("./tests/support/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 20_000,
    // Integration files import the full seed dataset in beforeAll; several run in parallel, so
    // allow for slow or busy machines (e.g. the 2-CPU CI runner) instead of failing on load.
    hookTimeout: 60_000,
    coverage: {
      provider: "v8",
      include: ["src/domain/**", "src/server/**"],
      exclude: ["**/*.test.ts"],
      reporter: ["text-summary", "html"],
    },
  },
});
