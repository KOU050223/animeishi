import { defineConfig } from "vite-plus";

export default defineConfig({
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
            "!test-results/**",
            "!playwright-report/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
          ],
          output: [],
        },
      },
    },
  },
});
