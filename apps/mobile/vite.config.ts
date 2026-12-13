import { resolve } from "node:path";
import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@mobile\/(.*)$/, replacement: resolve(__dirname, "$1") },
      {
        find: /^@animeishi\/danime-core$/,
        replacement: resolve(
          __dirname,
          "../../packages/danime-core/src/index.ts",
        ),
      },
      {
        find: /^@animeishi\/observability$/,
        replacement: resolve(
          __dirname,
          "../../packages/observability/src/index.ts",
        ),
      },
      {
        find: /^@animeishi\/shared$/,
        replacement: resolve(__dirname, "../../packages/shared/src/index.ts"),
      },
    ],
  },
  test: {
    environment: "node",
    isolate: false,
    include: ["**/*.unit.test.{ts,tsx}"],
    exclude: ["node_modules/**"],
  },
  run: {
    tasks: {
      typecheck: {
        command: [
          "tsc --noEmit --checkers 1",
          "tsc --noEmit --checkers 1 -p worker/tsconfig.json",
        ],
        dependsOn: ["@animeishi/api-contract#typegen"],
        cache: {
          // tsc はネイティブバイナリで自動追跡に載らないため入力を明示する
          // （issue #806。詳細は docs/development/toolchain.md の
          // 「typecheck のキャッシュ」）。glob は tsc が読みうる拡張子に絞り、
          // gitignore されない生成物（ios/ や android/ 等）を入れない。
          input: [
            { auto: true },
            "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}",
            // tsconfig の include にある .expo/types（Expo Router が生成する
            // 型）も tsc が読む。ドット始まりのディレクトリは別途明示する
            ".expo/types/**",
            "!node_modules",
            "!node_modules/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            {
              pattern: "packages/api-contract/generated/rpcSchema.d.ts",
              base: "workspace",
            },
            {
              pattern: "packages/api-contract/package.json",
              base: "workspace",
            },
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
      lint: {
        command: "vp lint . --deny-warnings --ignore-path ../../.oxfmtignore",
        dependsOn: ["@animeishi/api-contract#typegen"],
        cache: {
          input: [
            { auto: true },
            "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}",
            ".expo/types/**",
            "!node_modules",
            "!node_modules/**",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            { pattern: ".oxfmtignore", base: "workspace" },
            {
              pattern: "packages/api-contract/generated/rpcSchema.d.ts",
              base: "workspace",
            },
            {
              pattern: "packages/api-contract/package.json",
              base: "workspace",
            },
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
      "lint:fix": {
        command:
          "vp lint . --fix --deny-warnings --ignore-path ../../.oxfmtignore",
        dependsOn: ["@animeishi/api-contract#typegen"],
        cache: false,
      },
      dev: {
        command: "expo start",
        dependsOn: ["@animeishi/api-contract#typegen"],
        cache: false,
      },
      test: {
        command: "jest --passWithNoTests --maxWorkers=2",
        cache: {
          // Haste マップのクロールは apps/mobile/node_modules の一覧も読む。そこには先行する
          // test:vitest が実行されたときだけ .vite（vitest の結果キャッシュ）ができるため、
          // CI で vitest がヒットした回は「'.vite' removed」で jest がミスする。
          // "!node_modules" はこのディレクトリ自体（一覧）だけに一致し、配下のファイルの
          // 読み込み（依存の変更）は引き続き入力として追跡される。
          input: [{ auto: true }, "!node_modules"],
          output: [],
        },
        dependsOn: ["test:vitest", "@animeishi/api-contract#typegen"],
      },
      "test:vitest": {
        // vp test は vitest のキャッシュパス（node_modules/.vite-temp・.vite 内の
        // ファイル）を Vite Task に報告するため、中身の除外は要らない（issue #273）。
        command: "vp test",
        cache: {
          // ディレクトリの一覧としての入力は vp test の報告の対象外なので手動で外す。
          // vitest は実行された回にだけ node_modules/.vite・.vite-temp を作るため、
          // ヒットした回は一覧が変わって「removed」でミスになる。
          // - node_modules（一覧）と .vite / .vite-temp のディレクトリ自体
          // - vitest のモジュール変換キャッシュ（fsModuleCache）はワークスペース直下の
          //   node_modules/.vitest-cache にあり、CI では復元されず毎回空から始まる（issue #253）
          // "!node_modules" はこのディレクトリ自体（一覧）だけに一致し、配下の
          // ファイルの読み込み（依存の変更）は引き続き入力として追跡される。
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
        dependsOn: ["@animeishi/api-contract#typegen"],
      },
    },
  },
});
