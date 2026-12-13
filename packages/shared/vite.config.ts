import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  run: {
    tasks: {
      typecheck: {
        command: "tsc --noEmit --checkers 1",
        cache: {
          input: [
            { auto: true },
            "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}",
            "!node_modules",
            "!node_modules/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
          ],
          output: [],
        },
      },
      test: {
        command: "vp test",
        cache: {
          input: [
            { auto: true },
            "!node_modules",
            "!node_modules/.vite",
            "!node_modules/.vite/**",
            "!node_modules/.vite-temp",
            "!node_modules/.vite-temp/**",
            { pattern: "!node_modules/.vitest-cache", base: "workspace" },
            { pattern: "!node_modules/.vitest-cache/**", base: "workspace" },
          ],
          output: [],
        },
      },
    },
  },
});
