import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false, // integration files share one database
    testTimeout: 20_000,
    coverage: { include: ["src/**"], exclude: ["src/server.js", "src/db/seed.js"] },
  },
});
