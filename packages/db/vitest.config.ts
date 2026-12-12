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
      "@lorsain/sim-core/economy": path.resolve(root, "../sim-core/src/economy/index.ts"),
      "@lorsain/sim-core": path.resolve(root, "../sim-core/src/index.ts"),
      "@lorsain/content/thresholds": path.resolve(root, "../content/src/thresholds.ts"),
      "@lorsain/content/world-config": path.resolve(root, "../content/src/world-config.ts"),
      "@lorsain/content/parties": path.resolve(root, "../content/src/parties.ts"),
      "@lorsain/content/geography": path.resolve(root, "../content/src/geography.ts"),
      "@lorsain/content/legislature": path.resolve(root, "../content/src/legislature/index.ts"),
      "@lorsain/content/scenario": path.resolve(root, "../content/src/scenario.ts"),
      "@lorsain/content/starting-figures": path.resolve(root, "../content/src/starting-figures.ts"),
      "@lorsain/content/economy/terena-2028": path.resolve(
        root,
        "../content/terena/terena_economy_2028.json",
      ),
      "@lorsain/content/constitution/amendments": path.resolve(
        root,
        "../content/src/constitution/amendment-catalogue.ts",
      ),
      "@lorsain/content/constitution/order": path.resolve(
        root,
        "../content/src/constitution/constitutionalOrder.ts",
      ),
      "@lorsain/content/constitution/changes": path.resolve(
        root,
        "../content/src/constitution/constitutionChanges.ts",
      ),
    },
  },
});
