import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@lorsain/sim-core": path.resolve(root, "../sim-core/src/index.ts"),
      "@lorsain/content/thresholds": path.resolve(root, "../content/src/thresholds.ts"),
      "@lorsain/content/world-config": path.resolve(root, "../content/src/world-config.ts"),
      "@lorsain/content/parties": path.resolve(root, "../content/src/parties.ts"),
      "@lorsain/content/geography": path.resolve(root, "../content/src/geography.ts"),
      "@lorsain/content/scenario": path.resolve(root, "../content/src/scenario.ts"),
      "@lorsain/content/starting-figures": path.resolve(root, "../content/src/starting-figures.ts"),
    },
  },
});
