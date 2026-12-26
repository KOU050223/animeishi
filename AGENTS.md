# AGENTS.md

作業のたびに必要になる手順とルールだけを書く。仕組みの詳細や経緯は下の docs を読む。

| 読むとき | 文書 |
| --- | --- |
| ツールチェーン（vp・Oxlint/Oxfmt・TypeScript 7・キャッシュ・Git フック）の版上げ・設定変更 | `docs/development/toolchain.md` |
| テスト設定の変更、テストがどの環境で動くかの確認 | `docs/development/testing.md` |
| E2E を足す・変えるとき、テストをどの層で書くか迷ったとき | `docs/development/golden-routes.md` |
| E2E の初回実行・失敗調査・スクリプト変更 | `docs/development/e2e-ios.md`（iOS）/ `docs/development/e2e-web.md`（Web） |
| 色・角丸・文字スタイルの変更、UI 部品（`components/ui`）の追加 | `docs/development/design-system.md` |
| Web バンドルサイズの計測・上限の変更 | `docs/development/web-bundle-size.md` |
| 未使用コード・依存の検出（knip）と検出結果への対処 | `docs/development/knip.md` |
| Annict GraphQL のスキーマ更新・クエリの型付け | `docs/development/annict-graphql.md` |
| API のルート・スキーマ変更（OpenAPI 生成物と Hono RPC 型の再生成） | `docs/development/api-contract.md` |
| D1 マイグレーションの追加（schema.db.ts の変更・`migrations/meta` の扱い） | `docs/development/migrations.md` |
| タイトル検索の別名（略称辞書）の追加・変更 | `docs/development/title-aliases.md` |
| Issue の status・ラベルの定義と遷移、運用を変えるとき | `docs/development/dev-flow.md` |
| 本番・プレビューの手動操作（マイグレーション・通報対応・画像削除） | `docs/runbook/production-tasks.md` |
| PostHog の初期設定・運営 AI（MCP）の登録・停止スイッチの操作 | `docs/runbook/posthog.md` |
| 機能の設計 | `docs/NN_*.md` |

## セットアップ

JS ツールチェーンは [Vite+](https://viteplus.dev/guide/)（`vp`）で管理する。Node.js・pnpm の版は
`vp` が package.json に合わせて自動で切り替える。

```bash
curl -fsSL https://vite.plus | bash   # vp 本体（グローバル CLI）。初回のみ
vp install                            # 依存インストール + Git フック設置。新しい worktree でも最初に実行する
```

新しい worktree では `pnpm task worktree:env` でローカル用の `.env` / `.dev.vars` をコピーする。

## コマンド

```
vp run typecheck   # 型チェック (TypeScript 7 の tsc --noEmit)。CI の "TypeScript check" 相当
vp run lint        # Oxlint（type-aware ルール有効）
vp run lint:fix    # Oxlint の自動修正
vp run fmt         # Oxfmt で整形
vp run fmt:check   # 整形済みかの確認。CI の "Oxfmt check" 相当
vp run test        # テスト（mobile は jest + vitest、それ以外は vitest）
vp run dev         # 全アプリの開発サーバを並列起動
```

パッケージ内のコマンドは `vp run <パッケージ名>#<script>` で実行する。

```
vp run @animeishi/mobile#dev                   # Expo モバイルアプリを起動
vp run @animeishi/mobile#annict-redirect-uri   # Expo Go 実機用の Annict redirect_uri を表示
vp run @animeishi/mobile#e2e:ios               # iOS シミュレーターで Maestro E2E を実行
vp run @animeishi/web-e2e#e2e                  # Web の E2E（Playwright）を実行
vp run @animeishi/mobile#ios:device:release    # 実機に Release ビルドを入れる（Metro 不要・本番 API 向き）
vp run @animeishi/api#dev                      # Cloudflare Workers API を起動 (wrangler dev)
vp run @animeishi/api#dev:scheduled            # Cron を手動トリガーできる状態で API を起動
vp run @animeishi/api#db:migrate:local         # D1 ローカルマイグレーション適用
```

API の動作確認は dev サーバを起動せず Hono CLI で行う（ローカルの D1・R2 バインディングが入る）。
既定の入口 `src/index.ts` は Sentry で包んだハンドラなので、必ず `src/app.ts` を渡す。
使い方は `vp -C apps/api exec hono --help` の冒頭に書いてある。

- AI バインディングはリモートに繋ぐので `wrangler login` 済みであること。ログインできない環境では
  `--no-bindings` を付ける（D1 などを使うルートは確かめられない）
- Workflow バインディングは CLI では渡らない。`POST /me/import/danime/episode-jobs` は 503 になるので
  `vp run @animeishi/api#dev` で確かめる

```bash
vp -C apps/api exec hono routes src/app.ts
vp -C apps/api exec hono request /health src/app.ts
vp -C apps/api exec hono request /me -H 'Authorization: Bearer ...' src/app.ts
```

> `dev:scheduled` の起動後は、別端末から
> `curl "http://localhost:8787/__scheduled?cron=0+*/6+*+*+*"` で画像フォールバックの
> ウォームアップ Cron を手動トリガーできる。

- **push 前は必ず `vp run typecheck` を通す。** `vp run lint` は型エラーを拾わない
  （pre-push フックでも typecheck・test・api-contract の照合・knip が走る）
- 整形・lint の設定はルートの `vite.config.ts` に集約している。パッケージに
  `.oxfmtrc.json` や `.oxlintrc.json` を置いても効かない
- `vp fmt` / `vp lint` を直接叩くときは `--ignore-path .oxfmtignore` を付ける
  （付けないと除外指定が効かない）。Markdown は整形の対象外
- キャッシュするタスクはクリーンな環境変数で実行される。タスクに環境変数を
  渡す必要があれば `vite.config.ts` のタスクの `cache.env` か `cache.untrackedEnv` に足す
- 一時的にフックを止めたいときは `VP_GIT_HOOKS=0 git commit ...`

### 並列 worktree で作業するとき

`vp run` は既定で 4 タスクを並列実行し、jest・tsc・tsgolint・workerd はそれぞれメモリを食う
（type-aware lint はパッケージ 1 回で ~1GB）。同時に動かすエージェントは 2〜3 までとし、
各エージェントは `VP_RUN_CONCURRENCY_LIMIT=2 vp run ...` で実行する。
それでも重いときは `VP_RUN_CONCURRENCY_LIMIT=1` に下げる。

## テストの書き方

### mobile

- RN / Expo / jest-expo のモックに依存しない純ロジックのテストは vitest。
  ファイル名を `*.unit.test.ts` にし、`describe` / `it` / `expect` / `vi` は `vitest` から import する。
  `window` が必要なら先頭に `// @vitest-environment jsdom` を付ける
- それ以外（コンポーネント、`jest.mock` を使うもの、jest.setup.js に依存するもの）は jest
  （`*.test.ts(x)`）。判断に迷ったら jest 側に置く
- jest で React Query の `QueryClient` をテスト側で新規作成するときは
  `test-utils/queryClient.ts` の `createTestQueryClient` で生成する
  （GC タイマーをテスト後に止めるため）

変更に関係するテストだけを回すときは `apps/mobile` で直接実行する。

```bash
vp -C apps/mobile exec jest --findRelatedTests lib/foo.ts components/Bar.tsx
vp -C apps/mobile exec jest --changedSince=main
vp -C apps/mobile exec vitest related --run lib/foo.ts
vp -C apps/mobile exec vitest run --changed main
vp -C apps/mobile exec vitest run --since-last-run   # 前回実行以降に変わったファイルだけ（Git 不要・experimental）
```

### api

- 新しいテストファイルは既定で `isolated` プロジェクト（ファイルごとに workerd を起動）に入る
- **`vi.mock` を使うファイルは `shared` プロジェクトの include に合わせない**
  （`shared` はモジュールとストレージをファイル間で共有するので、モックがずれて失敗する）。
  `shared` に足すのは共有状態でも正しく動くと確認できたものだけ
- `vp -C apps/api exec vitest run --project isolated`（`shared` / `node` も同様）で片方だけ実行できる

### E2E

E2E はゴールデンルート（`docs/development/golden-routes.md`）にだけ書く。それ以外は API / unit テストで担保する。

- iOS（Maestro）は PR ごとには回さない。main へのマージ後とリリース前にオーナーがまとめて回す。
  ただし `apps/mobile/.maestro/` を変える PR は、変えたフローをローカルの
  `vp run @animeishi/mobile#e2e:ios` で通し、結果（PASS / 失敗時の原因）を PR にコメントする
- **落ちた E2E を assertion を弱めて通さない**
- ゴールデンルートの E2E を変える PR には `needs-owner-review` が自動で付く。**このラベルの PR はエージェントがマージしない**
- 前提と仕組みは `docs/development/e2e-ios.md`

## 本番運用

本番・プレビューの操作は `pnpm task <タスク名>` で行う（一覧は `pnpm task --list`、手順は
`docs/runbook/production-tasks.md`）。デプロイ・本番 D1 の操作は Taskfile に集約している。
本番 D1 のマイグレーションは main へのマージ後に deploy-api.yml が自動で適用する。

## プラットフォーム差異の吸収（Web / iOS / Android）

カメラ・通知・ダイアログ等でプラットフォーム固有の実装が必要なときは、
コード中で `Platform.OS === "web"` を分岐させず、ファイル拡張子による自動解決
（Expo 標準）でモジュールを切り替える。リファレンス実装は `apps/mobile/lib/dialog/`。

```text
foo.web.ts      ← Web 用実装
foo.native.ts   ← iOS/Android 共通実装
foo.ts          ← フォールバック兼・型定義（実装は解決されないので throw でよい）
types.ts        ← 共通インターフェース（型定義）の置き場所
index.ts        ← バレル（呼び出し側はここを拡張子なしで import する）
```

- 表示文言（ボタンラベル等）は基盤側に既定値を持たせず、必ず呼び出し側が渡す
  （i18n の `t()` への依存を低レベルな基盤に持ち込まないため）
- `KeyboardAvoidingView` の `behavior` のような 1 行のレイアウト微調整は、
  拡張子分割せず `Platform.OS` の三項演算で済ませてよい

## 書く内容と置き場所

情報の置き場所は「誰が・いつ・何のために読むか」で決め、それぞれの場所には
その読み手が必要とする問いへの答えだけを書く。1 か所に 5W1H を全部書かない。
同じ内容を複数の場所に重複させず、詳しい理由は issue 番号・PR・docs のパスで参照する
（重複させると片方が必ず古くなる）。

| 置き場所 | 書くこと | 具体的には |
| --- | --- | --- |
| コード | How | 命名と構造で処理が読めるようにする |
| コードコメント | Why not | 素直な書き方を採らなかった理由。消すと誰かが「改善」して壊すものだけを書き、処理の言い換えは書かない |
| テスト | What | テスト名で振る舞い・仕様を表す |
| CI/CD 設定（`.github/workflows/`） | When + How | どの条件で走り、何をするか |
| コミットメッセージ | Why | その変更が必要になった理由。差分を見れば分かる What は並べない |
| PR 本文 | What + Why | 何を変えたか、なぜか |
| 設計文書（`docs/NN_*.md`） | Why + What if | 検討した選択肢、採らなかった案、前提が変わったときどうするか |
| 判断の記録（ADR 相当。issue に残す） | Why + When | 何をなぜ決めたか、いつ・どの前提で決めたか |
| 開発者向け解説（`docs/development/`） | What + How | 仕組みと設定の詳細。設定を変える人・原因を調べる人が読む |
| 運用手順（`docs/runbook/`、scripts の `--help`） | When + How | どの状況で、何をどの順で実行するか |
| API ドキュメント・仕様 | What + When | 何を返すか、どの条件で呼ぶか・失敗するか |
| README | What + How to start | 何のためのものか、最初に何をすれば動くか |
| ユーザー向けガイド | How + What for | どう使うか、それで何ができるか |
| 作業メモ・中断時の引き継ぎ | What next | 次に何をするか |
| 本書（AGENTS.md / CLAUDE.md） | When + How | 作業のたびに必要な手順とルールだけ。一部の作業でしか読まない詳細は docs に置いて上の表から参照する |

> 運用手順だけは重複を許す。障害対応中の読み手はリンクを辿る余裕がないため、
> 手順は参照先を読まなくても実行できるように書く。

## PR のマージ

`gh pr merge <番号> --squash` を既定にする。コミットの数に関係なく、分けて残す意味がなければスカッシュする。
コミットごとに意味のある区切り（リネームだけのコミットと中身の変更など）がある PR だけ `--merge` にする。

## タスク管理

作業中に見つけた課題は、次の 3 つをすべて満たすなら先送りせず同じ PR で直す。
確認も取らなくてよい。

1. その PR で触ったファイル・仕組みの中にあるか、その変更がきっかけで見つかった
2. 小さい（目安は数十行以内）。設計の判断が要らない
3. 関係ない画面・機能の挙動を変えない（E2E やレビューの範囲が広がらない）

上の 3 つのどれかを満たさないもの（別の領域に及ぶ・規模が大きい・設計の判断が要る・
関係ない画面や機能の挙動を変える）は先送りにする。Issue を起票して status を Backlog にし、
`needs-owner-review` ラベルを付ける。PR 本文の「先送りした課題」に Issue 番号とどれを満たさないかを書く。

### Issue の status とラベル

Issue 本体の status（Projects ではない）とラベルで作業の状態を管理する。一覧は
`gh issue list --search 'status:Todo'` / `gh issue list --label needs-owner-review`、
status 変更は `pnpm task issue:status ISSUE=<番号> STATUS=backlog|todo|in-progress`。
定義と遷移の詳細は `docs/development/dev-flow.md`。

- **着手してよいのは Todo の Issue だけ。** ユーザーが番号を指定して頼んだときはその限りでない（`FORCE=1` で In progress にする）
- 着手する直前に In progress にする。すでに In progress の Issue には手を出さない
- **エージェントは独断で Todo にしない。** ユーザーと設計判断を合意し、明示的に指示されたときだけ Todo に移す（決定内容を Issue にコメントし、`needs-owner-review` が付いていれば外す）
- In review は Ready PR のリンクで GitHub が自動で付ける。人間の判断・確認待ちは `needs-owner-review` ラベルで表す（手作業待ちは `needs-owner`、当面着手しないアイデア・条件待ちの保留枠は `Backlog` + `later`）
- 仕様判断や確認が必要で止まったら `needs-owner-review` ラベルを付け、PR がない場合は Backlog に戻す。PR の有無にかかわらず、状態（PR リンク含む）・止まった理由・ユーザーにしてほしいことを Issue にコメントする
