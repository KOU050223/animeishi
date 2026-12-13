import { defineConfig } from "vite-plus";
import type { OxlintConfig, OxlintOverride } from "vite-plus/lint";
import nativePreset from "oxlint-config-universe/native";

// ワークスペース全体の開発タスク（issue #246）。`vp run <タスク名>` で実行する。
// 各パッケージの package.json scripts を `vp run -r` で横断実行する。
// scripts は既定ではキャッシュされないため、読み取り専用のチェック系は
// `--cache` を付けてキャッシュを効かせる（入力ファイルは自動追跡）。
// キャッシュは node_modules/.vite/task-cache。CI では ci.yml が GitHub Actions cache で持ち越す。

// staged の検査はファイルが属するパッケージをカレントにして実行する。
// `vp lint` は Vite+ モードではネストした oxlint 設定（oxlint.config.ts /
// .oxlintrc.json）を読まず、ルートの vite.config.ts の lint ブロックだけを見るため、
// パッケージ別のルールは lint.overrides で表す（issue #267）。
const PACKAGES = [
  "apps/mobile",
  "apps/api",
  "packages/danime-core",
  "packages/observability",
  "packages/shared",
  "packages/api-contract",
];

// oxlint-config-universe のプリセットは extends で共有設定（core・typescript・react）を
// 参照している。overrides の各エントリ（OxlintOverride）は extends を持てないため、
// 先に畳み込んで 1 つの設定にする。extends 配列は先頭から順に適用され、
// 最後に自身の値が優先される（oxlint の extends の解釈に合わせる）。
const flattenLintExtends = (config: OxlintConfig): Omit<OxlintOverride, "files"> => {
  const merged = [...(config.extends ?? []).map(flattenLintExtends), config];
  return {
    plugins: [...new Set(merged.flatMap((c) => c.plugins ?? []))],
    env: Object.assign({}, ...merged.map((c) => c.env)),
    globals: Object.assign({}, ...merged.map((c) => c.globals)),
    rules: Object.assign({}, ...merged.map((c) => c.rules)),
  };
};

const nativeLintBase = flattenLintExtends(nativePreset);

// ルート直下のファイル（vite.config.ts・.github/workflows・Taskfile.yml 等）は
// どのパッケージの fmt にも入らないため、ルートの `vp fmt`（vite-plus 同梱の oxfmt。
// issue #268）で別に整形する（issue #254）。パッケージ配下は各パッケージの fmt が
// 担当するので除外する。ルートは printWidth 既定値（100）で整形する。
const ROOT_FMT_TARGETS = ". '!apps/**' '!packages/**'";

// lint 側の同趣旨の除外。oxlint の positional 引数は `!` による否定を解さないため
// （ROOT_FMT_TARGETS をそのまま渡すと apps/ packages/ も対象になってしまう）、
// --ignore-pattern で除外する（issue #277 で発覚した #269 からの不具合）。
const ROOT_LINT_IGNORES = "--ignore-pattern 'apps/**' --ignore-pattern 'packages/**'";

export default defineConfig({
  // `vp fmt`（vite-plus 同梱の oxfmt）の設定。Vite+ モードでは nested config
  // （.oxfmtrc.json）が効かないため、パッケージ別の printWidth は overrides で表す
  // （issue #268）。mobile / api / danime-core は 80、observability とルートは既定の 100。
  fmt: {
    overrides: [
      {
        files: ["apps/mobile/**", "apps/api/**", "packages/danime-core/**"],
        options: { printWidth: 80 },
      },
      {
        // hono/html の html`` テンプレートの中身は生成される HTML そのものに
        // なるため、埋め込み言語の整形で空白を変えられると出力が変わる
        // （issue #716）。api では埋め込み言語の整形を無効にする。
        files: ["apps/api/**"],
        options: { printWidth: 80, embeddedLanguageFormatting: "off" },
      },
    ],
  },
  // `vp lint`（vite-plus 同梱の oxlint 1.89）の設定（issue #267）。旧来は各パッケージが
  // 独自の oxlint 設定ファイル（mobile: oxlint.config.ts、api: .oxlintrc.json）を持っていたが、
  // Vite+ モードではネストした設定が効かないため、この lint ブロックと overrides に集約した
  // （旧設定ファイルは issue #281 で削除済み）。
  lint: {
    plugins: ["typescript", "unicorn", "oxc"],
    // type-aware ルール（tsgolint。issue #277）を有効にする。型情報は各ファイルの
    // tsconfig から自動解決される（baseUrl を使う tsconfig があると無効になる）。
    options: { typeAware: true },
    // 旧設定では api / mobile が correctness=error、それ以外は oxlint 既定（warn）だった。
    // lint は常に --deny-warnings で実行するため、全体を error に揃えても落ちる条件は変わらない。
    categories: { correctness: "error" },
    env: { builtin: true },
    rules: {
      "typescript/no-floating-promises": "error",
      // checksVoidReturn は RN の onPress={asyncFn} やモック実装のように
      // void 戻り値の位置へ Promise を返す関数を渡す定石を誤検知するため外す
      // （oxlint-config-universe の typescript-analysis と同じ設定）。
      "typescript/no-misused-promises": ["error", { checksVoidReturn: false }],
      "typescript/await-thenable": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/restrict-template-expressions": "error",
      "no-shadow": "error",
      "typescript/switch-exhaustiveness-check": "error",
    },
    overrides: [
      // apps/mobile の旧 oxlint.config.ts。universe/native プリセットに
      // 3 つのルール上書きを載せたもの。
      {
        files: ["apps/mobile/**"],
        ...nativeLintBase,
        rules: {
          ...nativeLintBase.rules,
          curly: "off",
          "no-void": "off",
          "typescript/array-type": "off",
          // React Compiler 系のルール（issue #300）。purity / globals /
          // preserve-manual-memoization / incompatible-library（と #267 で直した
          // immutability / refs / set-state-in-effect）は correctness カテゴリで
          // 既に有効だが、コンパイラ向けルール一式として明示する。
          // hooks / exhaustive-effect-dependencies / memo-dependencies /
          // no-deriving-state-in-effects はカテゴリ外なのでここで有効にする。
          "react/purity": "error",
          "react/globals": "error",
          "react/hooks": "error",
          "react/exhaustive-effect-dependencies": "error",
          "react/memo-dependencies": "error",
          "react/preserve-manual-memoization": "error",
          "react/incompatible-library": "error",
          "react/no-deriving-state-in-effects": "error",
          // パッケージのトップから import すると全アイコンセットの glyphmap が
          // Web バンドルに入る（issue #717）。
          "no-restricted-imports": [
            "error",
            {
              paths: [
                {
                  name: "@expo/vector-icons",
                  message:
                    'Import the icon set by subpath (e.g. "@expo/vector-icons/Ionicons") so unused glyphmaps stay out of the bundle.',
                },
                {
                  name: "zod",
                  message:
                    "Use valibot instead so zod's locale files stay out of the web bundle (issue #718).",
                },
              ],
              // paths は完全一致なので zod/v4 などのサブパスは別途禁止する。
              patterns: [
                {
                  group: ["zod/**"],
                  message:
                    "Use valibot instead so zod's locale files stay out of the web bundle (issue #718).",
                },
              ],
            },
          ],
        },
      },
      // apps/api の旧 .oxlintrc.json。db.insert / update / delete の直叩きを
      // features/*/repository 経由に限定し、テストと repository 自身では外す。
      {
        files: ["apps/api/**"],
        rules: {
          // toSorted() を使えるのは Workers で動く apps/api だけ。RN 0.88 の Hermes V1
          // （hermes-v260318099）は Array.prototype.toSorted を実装していないため、
          // mobile と、mobile にも取り込まれる packages では有効にしない（issue #737）。
          "unicorn/no-array-sort": "error",
          "no-restricted-properties": [
            "error",
            {
              object: "db",
              property: "insert",
              message:
                "DB writes outside repository/test setup should go through features/*/repository.",
            },
            {
              object: "db",
              property: "update",
              message:
                "DB writes outside repository/test setup should go through features/*/repository.",
            },
            {
              object: "db",
              property: "delete",
              message:
                "DB writes outside repository/test setup should go through features/*/repository.",
            },
          ],
        },
      },
      {
        files: [
          "apps/api/**/*.test.ts",
          "apps/api/src/features/**/repository.ts",
          "apps/api/src/test-utils/**/*.ts",
        ],
        rules: {
          "no-restricted-properties": "off",
        },
      },
      {
        files: ["packages/danime-core/src/extractRunner.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["*", "./*", "../*"],
                  message:
                    "extractRunner.ts runs standalone inside WebView / bookmarklet and cannot import modules.",
                },
              ],
            },
          ],
        },
      },
    ],
  },
  run: {
    tasks: {
      // CI の "TypeScript check" 相当（各パッケージの tsc --noEmit。TypeScript 7、issue #248）。
      // 2 つ目のコマンドはルートの tsconfig.json（include はこの vite.config.ts のみ）を
      // チェックする。ルートはワークスペースのパッケージではないため -r では回らない（issue #271）。
      typecheck: {
        command: ["vp run -r typecheck", "tsc --noEmit --checkers 1"],
        // このタスクがキャッシュヒットすると内側の `vp run -r` が実行されず、
        // 各パッケージの typecheck タスクのキャッシュ判定自体がスキップされる。
        // 全パッケージの入力をここに重複管理しても片方が必ず古くなるため、
        // 集約側はキャッシュしない（issue #806。内側の各 typecheck タスクは
        // vite.config.ts 側の定義どおり個別にキャッシュされる）。
        // ルートの tsc は ~100ms なので毎回実行してもコストは小さい。
        // --cache を付けないのは、typecheck を package.json script として持つ
        // パッケージが将来増えたときに自動追跡の効かないキャッシュが
        // 生まれないようにするため（script は cache.input を持てない）。
        cache: false,
      },
      lint: [
        "vp run --cache -r lint",
        // ルート直下とパッケージ外のファイル（vite.config.ts 等）はどのパッケージの lint にも
        // 入らないため、ルートの `vp lint`（vite-plus 同梱の oxlint 1.89。issue #267）で
        // 検査する（issue #269）。--ignore-path で .agents/ 等のエージェント状態
        // （.oxfmtignore）を除外し、パッケージ配下は --ignore-pattern で外す。
        `vp lint --deny-warnings --ignore-path .oxfmtignore ${ROOT_LINT_IGNORES} .`,
      ],
      // ファイルを書き換えるタスクはキャッシュしない
      "lint:fix": {
        command: [
          "vp run -r lint:fix",
          `vp lint --fix --deny-warnings --ignore-path .oxfmtignore ${ROOT_LINT_IGNORES} .`,
        ],
        cache: false,
      },
      fmt: {
        command: ["vp run -r fmt", `vp fmt --ignore-path .oxfmtignore ${ROOT_FMT_TARGETS}`],
        cache: false,
      },
      "fmt:check": [
        "vp run --cache -r fmt:check",
        `vp fmt --check --ignore-path .oxfmtignore ${ROOT_FMT_TARGETS}`,
      ],
      // 未使用のファイル・export・依存を検出する（issue #738）。
      // ワークスペースごとの設定と誤検出の抑制は knip.json に集約している。
      knip: "knip",
      test: "vp run --cache -r test",
      // dev は終了しない常駐タスクなので、recursive の並列起動には --parallel が必要。
      // --parallel は dependsOn を無効にするため、先に api-contract の typegen だけを
      // 実行してから dev を並列起動する。
      dev: {
        command: ["vp run @animeishi/api-contract#typegen", "vp run -r --parallel dev"],
        cache: false,
      },
    },
  },
  // pre-commit（.vite-hooks/pre-commit の `vp staged`）でステージ済みファイルだけを
  // lint・整形する。整形で直した差分は vp staged がステージし直す。
  // コマンドは文字列で書き、ファイル名を埋め込まない。vp staged（lint-staged 互換）は
  // コマンドをシェルを通さず string-argv で分割して実行するため、シェル流の引用は
  // 効かない。文字列タスクならファイルは分割を経ず argv の末尾にそのまま渡される。
  staged: {
    ...Object.fromEntries(
      PACKAGES.flatMap((dir) => [
        [
          `${dir}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`,
          [
            `vp -C ${dir} lint --deny-warnings`,
            `vp -C ${dir} fmt --no-error-on-unmatched-pattern --ignore-path ../../.oxfmtignore`,
          ],
        ],
        [
          `${dir}/**/*.{json,yml,yaml}`,
          `vp -C ${dir} fmt --no-error-on-unmatched-pattern --ignore-path ../../.oxfmtignore`,
        ],
      ]),
    ),
    // ルート直下と、パッケージ以外のディレクトリ（.github 等）のファイル。パターンに "/" を
    // 含めているので lint-staged の matchBase は効かず、パッケージ配下のファイルには当たらない。
    // pnpm-lock.yaml などの整形対象外（.oxfmtignore）だけがステージされたときに
    // fmt・oxlint が「対象ファイルなし」で失敗しないよう --no-error-on-unmatched-pattern を付ける。
    // JS / TS は Oxlint もかける（issue #269）。.oxfmtignore のエージェント・エディタ状態
    // （.agents/ 等）は oxlint が明示指定されたファイルに --ignore-path を効かせないため
    // glob 側で外す（`vp run lint` の対象と揃える）。
    "{*,!(apps|packages|.agents|.claude|.devin|.direnv|.vscode)/**/*}.{ts,mts,cts,js,mjs,cjs}": [
      "vp lint --deny-warnings --no-error-on-unmatched-pattern",
      "vp fmt --no-error-on-unmatched-pattern --ignore-path .oxfmtignore",
    ],
    "{*,!(apps|packages)/**/*}.{json,jsonc,yml,yaml}":
      "vp fmt --no-error-on-unmatched-pattern --ignore-path .oxfmtignore",
  },
});
