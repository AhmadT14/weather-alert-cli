import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.t.ts", "**/*.{test,spec}.?(c|m)[jt]s?(x)"]
  }
});
