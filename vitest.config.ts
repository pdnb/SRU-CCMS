import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const srcPath = fileURLToPath(new URL("./src", import.meta.url));
const serverOnlyStub = fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": srcPath,
      "server-only": serverOnlyStub,
    },
  },
  test: {
    environment: "node",
    globals: false,
    // Integration tests share one test database; files must not run in parallel.
    fileParallelism: false,
    setupFiles: ["./vitest.setup.ts"],
    globalSetup: ["./tests/integration/setup/global-setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    clearMocks: true,
    css: true,
  },
});
