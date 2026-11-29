import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Core ships TypeScript source, so Vite must transform it instead of leaving it to Node
    server: { deps: { inline: [/awatif/] } },
    testTimeout: 60_000,
  },
});
