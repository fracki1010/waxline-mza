import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    allowOnly: false,
    // Argon2 hashing and index builds are real work; the defaults fail under a busy machine.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Entry points with no logic of their own; exercised by the real-URL pass in T016.
      exclude: ["src/server.ts", "src/scripts/*-cli.ts"],
      thresholds: { lines: 70 },
    },
  },
});
