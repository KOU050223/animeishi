import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      typecheck: {
        command: "tsc --noEmit --checkers 1",
        cache: {
          // tsc はネイティブバイナリで自動追跡に載らないため入力を明示する
          // （issue #806。詳細は docs/development/toolchain.md の
          // 「typecheck のキャッシュ」）。
          input: [
            { auto: true },
            "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}",
            "!node_modules",
            "!node_modules/**",
            "!generated",
            "!generated/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            { pattern: "apps/api/src/**", base: "workspace" },
            { pattern: "apps/api/package.json", base: "workspace" },
            { pattern: "packages/danime-core/src/**", base: "workspace" },
            { pattern: "packages/danime-core/package.json", base: "workspace" },
            { pattern: "packages/observability/src/**", base: "workspace" },
            {
              pattern: "packages/observability/package.json",
              base: "workspace",
            },
            { pattern: "packages/shared/src/**", base: "workspace" },
            { pattern: "packages/shared/package.json", base: "workspace" },
          ],
          output: [],
        },
      },
      // tsc はネイティブバイナリで自動追跡に載らないため入力を明示する。
      typegen: {
        command: "tsx scripts/typegen.mts",
        cache: {
          input: [
            { auto: true },
            "scripts/typegen.mts",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            { pattern: "apps/api/src/**", base: "workspace" },
            { pattern: "apps/api/package.json", base: "workspace" },
            { pattern: "apps/api/tsconfig.json", base: "workspace" },
            { pattern: "apps/api/tsconfig.rpc.json", base: "workspace" },
            { pattern: "packages/danime-core/src/**", base: "workspace" },
            { pattern: "packages/danime-core/package.json", base: "workspace" },
            { pattern: "packages/observability/src/**", base: "workspace" },
            {
              pattern: "packages/observability/package.json",
              base: "workspace",
            },
            { pattern: "packages/shared/src/**", base: "workspace" },
            { pattern: "packages/shared/package.json", base: "workspace" },
          ],
          output: ["generated/rpcSchema.d.ts"],
        },
      },
      check: {
        command: "tsx scripts/check.mts",
        cache: {
          input: [
            { auto: true },
            "**/*.{ts,mts,json}",
            "!node_modules",
            "!node_modules/**",
            "!generated",
            "!generated/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            { pattern: "apps/api/src/**", base: "workspace" },
            { pattern: "apps/api/package.json", base: "workspace" },
            { pattern: "packages/danime-core/src/**", base: "workspace" },
            { pattern: "packages/danime-core/package.json", base: "workspace" },
            { pattern: "packages/observability/src/**", base: "workspace" },
            {
              pattern: "packages/observability/package.json",
              base: "workspace",
            },
            { pattern: "packages/shared/src/**", base: "workspace" },
            { pattern: "packages/shared/package.json", base: "workspace" },
          ],
          output: [],
        },
      },
      generate: {
        command: "tsx scripts/generate.mts",
        cache: false,
      },
    },
  },
});
