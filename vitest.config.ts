import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  define: { __BB_PLUGIN_ID__: JSON.stringify("ideal-image-preview") },
  test: { environment: "jsdom", globalSetup: ["@get-bb/plugin-sdk/testing/vitest-global-setup"] },
});
