import { defineConfig } from "vitest/config";

export default defineConfig({
  // the examples import the package by name, as a user would
  resolve: { alias: { "@awatif/timber-truss": new URL("./src/index.ts", import.meta.url).pathname } },
  test: {
    // Core ships TypeScript source, so Vite must transform it instead of leaving it to Node
    server: { deps: { inline: [/awatif/] } },
    testTimeout: 60_000,
  },
});
