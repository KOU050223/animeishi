# Animeishi デプロイ手順

API（`@animeishi/api`）と Web フロント（`@animeishi/mobile` の web エクスポート）を Cloudflare Workers にデプロイする手順と、必要な環境変数の登録方法をまとめる。

両アプリとも `main` への push で GitHub Actions が自動デプロイする（[`deploy-api.yml`](../.github/workflows/deploy-api.yml) / [`deploy-web.yml`](../.github/workflows/deploy-web.yml)）。Web フロントと API は PR ごとのプレビューデプロイも行う（[`preview-web.yml`](../.github/workflows/preview-web.yml) / [`preview-api.yml`](../.github/workflows/preview-api.yml)）。手動デプロイも可能。

D1 マイグレーションはデプロイワークフローに組み込み済みで、`deploy-api.yml` が `wrangler deploy` の前に本番 `animeishi-db` へ、`preview-api.yml` が version upload の前に `animeishi-db-preview` へ自動適用する。マージ後に手動で `pnpm task db:migrate:prod` を実行する必要はない（手動タスクは手動デプロイ時・DB 再作成時のリカバリ用）。

## 構成概要

| アプリ | Worker 名 | デプロイ内容 | 設定ファイル |
| --- | --- | --- | --- |
| API | `animeishi-api-production` | Hono のサーバコード（D1 / R2 バインディング） | [`apps/api/wrangler.toml`](../apps/api/wrangler.toml) の `[env.production]` |
| API（プレビュー） | `animeishi-api-preview` | 同上。本番とは別の D1 / R2 を持つ | 同上の `[env.preview]` |
| Web | `animeishi-web-production` | Expo Router の web エクスポート（SPA 静的アセット）＋ `/share/*` を API へ転送する小さな Worker（issue #408） | [`apps/mobile/wrangler.toml`](../apps/mobile/wrangler.toml) の `[env.production]` |

`apps/api/wrangler.toml` のトップレベル（`--env` なしのデフォルト env）はローカル開発（`wrangler dev`・`db:migrate:local`）と vitest 専用で、Cloudflare 上には対応する Worker を置かない。D1 はダミー ID（`00000000-...`）、R2 は存在しない `animeishi-avatars-local` に向けてあり、`--env` を付け忘れた `wrangler deploy` や `wrangler d1 execute animeishi-db --remote` でも本番の D1 / R2 には触れない（issue #712）。wrangler.toml のバインディングを使って Cloudflare 上の Worker・D1・R2 を操作するコマンド（`deploy`・`versions upload`・`secret put`・`d1 execute --remote`・`d1 migrations apply --remote` など）には必ず `--env production` か `--env preview` を付ける（`d1 create`・`r2 bucket create` のようにリソース名を直接指定するコマンドは対象外）。

### 共有ページ URL（`/share/*`）の経路

ユーザー向けの共有 URL（tier 表・作品リスト・視聴履歴など）はすべて
`https://animeishi.uomi.dev/share/...` で組み立てられる（アプリ側は
`EXPO_PUBLIC_WEB_URL` 由来の `lib/webUrl` をベースにする）。Web Worker は
`assets.run_worker_first = ["/share/*"]` で `/share/*` だけを
[`worker/index.ts`](../apps/mobile/worker/index.ts) に渡し、そこから
Service Binding（`env.API`）経由で API Worker へ転送する。それ以外のパスは
静的アセット（SPA）がそのまま応答する。API 側が返す共有 HTML の
`og:url` / `canonical` は `PUBLIC_WEB_URL` 基準で Web ドメインを指すため、
API ドメインの旧 URL（`animeishi-api.uomi.dev/share/...`）でアクセスしても
正規 URL は Web 側に揃う（旧 URL 自体も引き続きそのまま動く）。

転送時、Worker はリクエスト URL のオリジンを `API_ORIGIN`（vars）へ
書き換えてから API へ渡す。API は共有 HTML 内の画像プロキシ URL を
リクエストオリジンから組み立てるため、そのまま転送すると
`<web オリジン>/images/works/:id`（→ 静的アセット行き）になって画像が
壊れるのを防ぐため。`env.API` の Service Binding が無い環境（ローカル
dev）や、`SHARE_FORWARD_VIA_FETCH` var が立つ環境（PR プレビュー）では
`API_ORIGIN` への通常 fetch で転送する。

## 環境変数の種類と登録先

環境変数は「**いつ・どこで読まれるか**」で登録先が変わる。混同するとビルドは通っても本番で値が空になる。

| 変数 | 読まれるタイミング | 登録先 | 秘匿性 |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Web の**ビルド時**にバンドルへ焼き込み | GitHub Actions **Variables** | 公開値（publishable） |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY_PREVIEW` | PR プレビュー Web の**ビルド時**。Clerk **開発インスタンス**の `pk_test_`（本番インスタンス `clerk.animeishi.uomi.dev` は `animeishi.uomi.dev` 以外のオリジンを受け付けないため） | GitHub Actions **Variables** | 公開値（publishable） |
| `EXPO_PUBLIC_API_URL` | Web の**ビルド時**にバンドルへ焼き込み | GitHub Actions **Variables** | 公開値 |
| `EXPO_PUBLIC_WEB_URL` | Web の**ビルド時**にバンドルへ焼き込み（本番のみ）。共有 URL（`/share/*`）のベース。未設定なら実行中のオリジンにフォールバック（`deploy-web.yml` は未登録時 `https://animeishi.uomi.dev` を使う） | GitHub Actions **Variables**（任意・上書き用） | 公開値 |
| `EXPO_PUBLIC_PREVIEW_API_URL` | Web プレビューの**ビルド時**にバンドルへ焼き込み。未設定なら PR 番号から組み立てる `https://pr-<N>-animeishi-api-preview.<subdomain>.workers.dev` を使用 | GitHub Actions **Variables**（任意・上書き用） | 公開値 |
| `EXPO_PUBLIC_ANNICT_CLIENT_ID` | Web の**ビルド時**にバンドルへ焼き込み | GitHub Actions **Variables** | 公開値 |
| `EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI` | Web の**ビルド時**にバンドルへ焼き込み（本番・プレビュー両方）。Annict 登録済みの正規 redirect_uri。未設定なら `https://animeishi-web-production.<subdomain>.workers.dev/annict` を使用 | GitHub Actions **Variables**（任意・上書き用） | 公開値 |
| `CLOUDFLARE_WORKERS_SUBDOMAIN` | Web プレビュー URL のコメント生成に使用（未設定なら `uozumi05`） | GitHub Actions **Variables**（任意） | 公開値 |
| `CLOUDFLARE_API_TOKEN` | デプロイ時（wrangler 認証） | GitHub Actions **Secrets** | 秘密 |
| `CLERK_SECRET_KEY` | API の**ランタイム**（JWT 検証） | Cloudflare Workers **secret** | 秘密 |
| `CLERK_PUBLISHABLE_KEY` | API の**ランタイム** | Cloudflare Workers **secret**（または vars） | 公開値 |
| `QR_TOKEN_SECRET` | API の**ランタイム**（QR 交換トークンの HMAC 署名・検証）。`openssl rand -base64 32` で生成する。本番と preview は別の値でよい | Cloudflare Workers **secret** | 秘密 |
| `ALLOWED_ORIGINS` | API の**ランタイム**（CORS 判定） | `wrangler.toml` の `vars`（本番） / `.dev.vars`（ローカル） | 公開値 |
| `CLERK_AUTHORIZED_PARTIES` | API の**ランタイム**（Clerk azp 検証）。azp クレーム付きトークンが許可オリジン発行か照合する。azp なし（ネイティブアプリ）は常に通過 | `wrangler.toml` の `vars`（本番） / `.dev.vars`（ローカル） | 公開値 |
| `PUBLIC_WEB_URL` | API の**ランタイム**（`GET /user/:uid` の OGP HTML「Web で見る」導線、`/share/*` の OGP HTML の `og:url` / `canonical`） | `wrangler.toml` の `vars`（本番） / `.dev.vars`（ローカル） | 公開値 |
| `SENTRY_DSN` | API の**ランタイム**（Sentry 初期化）。未設定なら SDK は no-op | Cloudflare Workers **secret** | 秘密 |
| `DISCORD_WEBHOOK_URL` | API の**ランタイム**（重大な障害の Discord `#bot-log` 通知）。未設定なら通知しない。本番のみ。モバイルには絶対に持たせない | Cloudflare Workers **secret** | 秘密 |
| `EXPO_PUBLIC_SENTRY_DSN` | Expo アプリの**ビルド時**にバンドルへ焼き込み（mobile の Sentry 初期化）。未設定なら SDK は no-op | GitHub Actions **Variables**（Web ビルド）/ `eas.json` の `env`（ネイティブビルド） | 公開値（DSN は公開前提の値） |
| `EXPO_PUBLIC_ENVIRONMENT` | Expo アプリの**ビルド時**にバンドルへ焼き込み（Sentry の environment タグ） | workflow / `eas.json` の `env` に固定値 | 公開値 |
| `SENTRY_AUTH_TOKEN` | ネイティブビルド時の source map アップロード | EAS の**環境変数（sensitive）** | 秘密 |

> `EXPO_PUBLIC_*` は Expo の仕様でクライアント JS に平文で埋め込まれる。秘匿性は成立しないため Secrets ではなく Variables を使う。Cloudflare 側の vars に入れても Web のビルドからは読めない点に注意（Web 側の vars は `/share/*` 転送 Worker の実行時設定であって、静的アセットのビルド内容には反映されない）。

## 1. GitHub Actions の変数登録

リポジトリの **Settings → Secrets and variables → Actions** で登録する。

### Variables タブ（公開値）

| Name | Value 例 |
| --- | --- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_xxxxx`（Clerk Dashboard → API Keys → Publishable key） |
| `EXPO_PUBLIC_API_URL` | `https://animeishi-api.uomi.dev` |
| `EXPO_PUBLIC_PREVIEW_API_URL` | 通常は未登録でよい（未登録なら PR ごとの `pr-<N>-animeishi-api-preview.<subdomain>.workers.dev` が使われる）。プレビュー web を固定の別 API に向けたい場合のみ設定 |
| `EXPO_PUBLIC_ANNICT_CLIENT_ID` | Annict OAuth の Client ID |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry プロジェクト `animeishi-mobile` の DSN（Settings → Projects → Client Keys）。未登録なら Web の Sentry は no-op |
| `EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI` | 通常は未登録でよい（未登録なら `https://animeishi-web-production.<subdomain>.workers.dev/annict`）。Annict 登録済みの正規 redirect_uri。プレビューの Annict 連携はこれへ固定され、正規側から中継される（「プレビューでの Annict 連携」参照） |
| `CLOUDFLARE_WORKERS_SUBDOMAIN` | `uozumi05`（通常は未登録でよい） |

CLI でも登録できる（[gh CLI](https://cli.github.com/) 使用時）:

```bash
gh variable set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --body "pk_live_xxxxx"
gh variable set EXPO_PUBLIC_API_URL --body "https://animeishi-api.uomi.dev"
gh variable set EXPO_PUBLIC_ANNICT_CLIENT_ID --body "xxxxx"
gh variable set EXPO_PUBLIC_SENTRY_DSN --body "https://xxxxx@oxxxxx.ingest.sentry.io/xxxxx"
```

### Secrets タブ（秘密値）

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Dashboard → My Profile → API Tokens で発行（Workers の編集権限を付与） |

```bash
gh secret set CLOUDFLARE_API_TOKEN --body "xxxxx"
```

## 2. PR プレビューデプロイ

同一リポジトリ内の pull request で `apps/mobile/**` または `apps/api/**` が変更されると、Web と API の両方のプレビューが作成される。両 workflow とも `wrangler versions upload --preview-alias pr-<PR番号>` を使うため、ライブデプロイ（本番・preview Worker の latest）自体は更新せず、PR ごとの preview URL だけを発行する。

| 対象 | workflow | デプロイ先 env | preview URL |
| --- | --- | --- | --- |
| Web | `preview-web.yml` | `animeishi-web` の `production` | `https://pr-<N>-animeishi-web-production.<subdomain>.workers.dev` |
| API | `preview-api.yml` | `animeishi-api` の `preview` | `https://pr-<N>-animeishi-api-preview.<subdomain>.workers.dev` |

Web プレビューのビルドには `EXPO_PUBLIC_API_URL` として上記の PR 用 API URL が埋め込まれる（`EXPO_PUBLIC_PREVIEW_API_URL` が設定されている場合はそちらが優先される）。これにより、API に新エンドポイントを追加する PR でも、マージ前にプレビュー web 上で動作確認できる。

`/share/*` の転送先もその PR の API プレビューにしたいが、Service Binding はデプロイ済み Worker にしか届かず `versions upload` のプレビューバージョンは対象にできない。そこで `preview-web.yml` が `--var` で `API_ORIGIN` に PR の API エイリアスを、`SHARE_FORWARD_VIA_FETCH` に `true` を注入し、production env の Service Binding（本番 API 向き）ではなく公開 fetch で転送する（`worker/index.ts`）。また、転送 fetch がエイリアス URL へ届くよう `--compatibility-flags global_fetch_strictly_public` を付ける（理由は issue #762・`worker/index.ts` の `SHARE_FORWARD_VIA_FETCH` コメント参照）。本番 deploy はこのフラグを付けない（本番は Service Binding で転送するため不要）。`EXPO_PUBLIC_WEB_URL` は未設定なのでプレビュー web 上の共有 URL はそのプレビュー自身のオリジンで組み立てられ、API 側の `PUBLIC_WEB_URL` も `preview-api.yml` が `--var` で PR ごとの Web プレビュー URL を注入するため、共有 HTML の `og:url` / `canonical` もプレビュー web の URL を指す。

### プレビューでの Annict 連携

Annict OAuth は `redirect_uri` の完全一致を要求するため、PR ごとの動的なプレビュー URL は登録できない。そこで Web の `redirect_uri` は常に登録済みの正規 URL（既定: `https://animeishi-web-production.<subdomain>.workers.dev/annict`、GitHub Variable `EXPO_PUBLIC_ANNICT_WEB_REDIRECT_URI` で上書き可）に固定し、戻り先オリジンを `state` に埋め込む。正規オリジン上の `/annict` が `state` をデコードし、許可済みオリジン（プレビューエイリアス・独自ドメイン・localhost）へ code/state を中継する。実装は `apps/mobile/features/annict/oauth.ts`（`resolveAnnictRelayTarget`）と `app/annict.web.tsx`。

> 中継は本番 Web の `/annict` が担うため、プレビューからの連携が機能するには中継ロジックが本番にデプロイ済みである必要がある。また `ANNICT_CLIENT_SECRET` / `ANNICT_ENCRYPTION_KEY` が preview Worker に登録済みであること（「初回ブートストラップ」参照）。

`preview-api.yml` は `preview-web.yml` と同じ `paths` で起動する。Web プレビューが常に `pr-<N>` の API URL を参照するため、両者は必ず同じ PR で走る必要がある。

必要な権限と変数:

- `CLOUDFLARE_API_TOKEN`: Workers への version upload ができる API token。
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` / `EXPO_PUBLIC_ANNICT_CLIENT_ID`: Web build 用の公開値。
- `EXPO_PUBLIC_PREVIEW_API_URL`: プレビューだけ別 API に向ける場合のみ設定する。未設定なら `pr-<N>-animeishi-api-preview.<subdomain>.workers.dev` を使う。
- `CLOUDFLARE_WORKERS_SUBDOMAIN`: PR コメントに載せる URL を組み立てるための workers.dev サブドメイン。未設定でも `uozumi05` を使うため、現状は追加不要。

セキュリティ上、workflow は fork からの PR ではデプロイしない。fork PR の preview が必要な場合は、同一リポジトリ内のブランチへ取り込んでから PR を作り直す。

### API プレビュー環境（`env.preview`）の構成

`animeishi-api-preview` は本番とは別のリソースを持ち、PR コードからの書き込みが本番データに混入しないようにしている。

| リソース | 本番 | プレビュー |
| --- | --- | --- |
| D1 | `animeishi-db` | `animeishi-db-preview` |
| R2 | `animeishi-avatars` | `animeishi-avatars-preview` |

> R2 バケットはアバター画像（`avatars/` キー）と作品画像
> （`works/` キー、画像プロキシ `GET /images/works/:id` が表示時に外部から保存）の共有で、
> プレフィックスで用途を分けている。新規バケットは作っていない。

定期バッチ（MAL ID のタイトル検索＋画像フォールバックの定期解決）は preview では無効化してある（`crons = []`）。

### preview D1 の制限（共有 DB）

`animeishi-db-preview` は全 PR で共有する。マイグレーションはファイル名単位で適用済み管理されるため、別々の PR の移行ファイルは両方とも適用される（スキーマは全 PR の和集合になる）。そのため以下の制限がある:

- 同時期の PR 同士が同じテーブル・カラムを変更する移行を持つ場合、後着 PR の `migrations apply` が SQL エラーで失敗し得る。この場合でも version upload は続行され、API プレビュー自体は発行される（新スキーマ依存のエンドポイントのみ動かない）。ワークフローには警告が出る。
- マージされなかった PR の移行も preview DB に残留する。

プレビュー DB を作り直したい場合:

```bash
cd apps/api
pnpm exec wrangler d1 delete animeishi-db-preview   # 削除
pnpm exec wrangler d1 create animeishi-db-preview   # 再作成（新しい database_id を wrangler.toml の [env.preview] に反映）
pnpm task db:migrate:preview                        # マイグレーション再適用（ルートから実行）
```

### 初回ブートストラップ（完了済み・再作成時の記録）

preview 環境の初回セットアップは以下の手順で行う（初回のみ・再作成時のみ必要）。

```bash
cd apps/api

# 1. プレビュー用リソースを作成し、wrangler.toml の [env.preview] に ID を反映
pnpm exec wrangler d1 create animeishi-db-preview
pnpm exec wrangler r2 bucket create animeishi-avatars-preview

# 2. preview Worker を初回デプロイ（bindings を登録）
pnpm exec wrangler deploy --env preview

# 3. preview D1 にマイグレーション適用
pnpm exec wrangler d1 migrations apply animeishi-db-preview --env preview --remote
# （またはルートから `pnpm task db:migrate:preview`）

# 4. preview Worker に secret を登録（値は本番と同じものを使う。
#    Clerk は preview web が同じインスタンスで発行した JWT を検証するため必須）
pnpm exec wrangler secret put CLERK_SECRET_KEY --env preview
pnpm exec wrangler secret put CLERK_PUBLISHABLE_KEY --env preview
pnpm exec wrangler secret put ANNICT_CLIENT_SECRET --env preview
pnpm exec wrangler secret put ANNICT_ENCRYPTION_KEY --env preview
pnpm exec wrangler secret put QR_TOKEN_SECRET --env preview
```

secret は Worker 単位の設定のため、一度登録すれば以後の `versions upload` / `deploy` で失われない（新しい version は前の version の secret を引き継ぐ）。

> `wrangler secret put` は「最新 version がデプロイ済み」でないと失敗する。CI が `versions upload` した version が最新のまま残るこの環境では、実行前に `pnpm exec wrangler deploy --env preview` で最新 version をデプロイするか、デプロイを伴わない `pnpm exec wrangler versions secret put <KEY> --env preview` を使う。

## 3. Cloudflare Workers の secret 登録（API ランタイム）

API が JWT 検証に使う Clerk のキーは Workers の secret として登録する。`apps/api/` で実行する。

```bash
cd apps/api

# 本番環境（--env production）に登録する
pnpm exec wrangler secret put CLERK_SECRET_KEY --env production
pnpm exec wrangler secret put CLERK_PUBLISHABLE_KEY --env production
# QR 交換トークンの署名鍵（openssl rand -base64 32 で生成）
pnpm exec wrangler secret put QR_TOKEN_SECRET --env production

# Sentry（API のエラー収集）。preview は同一プロジェクトの DSN を入れ、
# environment タグで分離する。詳細は「7. Sentry / Discord 通知」を参照
pnpm exec wrangler secret put SENTRY_DSN --env production
pnpm exec wrangler secret put SENTRY_DSN --env preview

# 重大な障害の Discord 通知（本番のみ）。#bot-log に animeishi 専用の Webhook を作って
# その URL を入れる。詳細は docs/08_observability-design.md の「運用（Discord 通知）」
pnpm exec wrangler secret put DISCORD_WEBHOOK_URL --env production
```

未連携の利用者の作品検索に使う Annict 共用トークン（`ANNICT_SHARED_READ_TOKEN`。任意）の
発行・登録・差し替えは `docs/runbook/production-tasks.md` の「Annict 共用トークン」を参照。

実行するとプロンプトで値の入力を求められる。ローカル開発時は `apps/api/.dev.vars` に記述する（[`.dev.vars.example`](../apps/api/.dev.vars.example) 参照）。

## 4. CORS（`ALLOWED_ORIGINS`）の設定

API は `ALLOWED_ORIGINS`（カンマ区切り）に一致するオリジンのみ CORS を許可する（判定ロジックは [`apps/api/src/cors.ts`](../apps/api/src/cors.ts)）。未設定なら全許可（開発用）。

各エントリは 2 形式を取れる:

- **完全一致**: `https://animeishi.uomi.dev` のように、スキーム・ホスト・ポートまで含めて厳密一致。
- **ワイルドカード**: `*-animeishi-web-production.uozumi05.workers.dev` のように先頭 `*` を任意文字列として、残りのサフィックスに末尾一致。Cloudflare のプレビューデプロイ（`<hash>-<worker>.<subdomain>.workers.dev`）を許可する用途。

> `Origin` ヘッダはスキームとポート込みで送られる。`localhost` 単体やドメインだけでは一致しない（Expo web のデフォルトは `http://localhost:8081`）。

Web フロントを別ドメインから配信するため、**本番では Web のオリジンを必ず設定する**。設定しないと全許可のままになり、設定し忘れて空文字を入れると全ブロックになる点に注意。

`apps/api/wrangler.toml` の `[env.production.vars]` に設定済み（現状の値）:

```toml
[env.production.vars]
ENVIRONMENT = "production"
ALLOWED_ORIGINS = "https://animeishi-web-production.uozumi05.workers.dev,*-animeishi-web-production.uozumi05.workers.dev,https://animeishi.uomi.dev"
```

| オリジン | 用途 |
| --- | --- |
| `https://animeishi-web-production.uozumi05.workers.dev` | 本番 Web（`*.workers.dev`） |
| `*-animeishi-web-production.uozumi05.workers.dev` | プレビューデプロイ（ワイルドカード） |
| `https://animeishi.uomi.dev` | 独自ドメイン（割り当て予定） |

> `http://localhost:8081` は本番の許可リストには含めない（issue #152）。
> ローカル開発では `.dev.vars` か preview 環境を使う。

変更後は API を再デプロイする（`pnpm --filter @animeishi/api exec wrangler deploy --env production`）。ローカル開発で別の値を試す場合は `apps/api/.dev.vars` に記述する。

## 5. 手動デプロイ

GitHub Actions を待たずにデプロイする場合:

```bash
# Web（--var を省くと CSP から Clerk の許可先と Sentry への違反レポート先が抜ける。issue #714）
pnpm --filter @animeishi/mobile build:web
pnpm --filter @animeishi/mobile deploy:web \
  --var "CLERK_PUBLISHABLE_KEY:${EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY}" \
  --var "SENTRY_DSN:${EXPO_PUBLIC_SENTRY_DSN}"

# API
pnpm --filter @animeishi/api exec wrangler deploy --env production
```

事前に `wrangler login` でローカル認証を済ませておくこと。

## 6. ネイティブアプリの EAS Build

iOS / Android のネイティブビルドは EAS Build で行う。設定は [`apps/mobile/eas.json`](../apps/mobile/eas.json) と `app.json`（`extra.eas.projectId` / `updates.url` / `runtimeVersion`）に置く。`eas` コマンドは `apps/mobile` ディレクトリで `npx eas-cli@latest` として実行する（Expo の推奨どおり、版を固定せず常に最新の CLI を使う）。

```bash
cd apps/mobile
npx eas-cli@latest build --profile production --platform ios
npx eas-cli@latest submit --profile production --platform ios
```

### EXPO_PUBLIC_* の渡し方

EAS Build は gitignore された `.env` をアップロードしないため、ローカルの `.env` はビルドに届かない。`EXPO_PUBLIC_*` はクライアントに埋め込まれる公開値なので、`eas.json` の各プロファイルの `env` に直接書く。

`preview` / `production` の `env` には API / Web の URL・Clerk publishable key・Annict Client ID・Sentry DSN を設定済み（GitHub Actions の同名 Variables と同じ値）。`EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` は現状 `pk_test_*` を埋め込んでおり、本番用 `pk_live_*` への切り替えは #136 で行う。

`submit` には iOS 提出用の値（`appleId` / `ascAppId` / `appleTeamId`）を設定済み。Bundle ID は `dev.uomi.animeishi`。`EXPO_PUBLIC_SENTRY_DSN` は未設定やプレースホルダでもビルド・起動は通る（SDK が no-op になる）が、Sentry への送信は行われない。

### Sentry（ネイティブビルドの source map アップロード）

`app.json` の `@sentry/react-native/expo` プラグインが EAS Build 中に
source map とデバッグシンボルを Sentry へアップロードする。必要な設定は 2 つ:

1. `app.json` のプラグイン設定の `organization` / `project` が
   Sentry の org slug / プロジェクト slug と一致していること（設定済み）
2. Sentry の Organization Auth Token を発行し、EAS の環境変数に
   `SENTRY_AUTH_TOKEN` として登録する（visibility は sensitive）

```bash
cd apps/mobile
npx eas-cli@latest env:set --scope project --name SENTRY_AUTH_TOKEN \
  --value "<sentry-org-auth-token>" --visibility sensitive
```

EAS Update で OTA を配信した場合の source map は別途アップロードが必要:

```bash
# --environment は SDK 55 以降必須。EAS 環境の変数だけが update に使われる
npx eas-cli@latest update --channel production --environment production
pnpm exec sentry-expo-upload-sourcemaps dist  # SENTRY_AUTH_TOKEN を環境変数で渡す
```

`eas update --environment production` は `eas.json` の build profile `env` ではなく
EAS の `production` 環境に登録された変数を使う。OTA に必要な `EXPO_PUBLIC_*`
（`EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_WEB_URL` / `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` /
`EXPO_PUBLIC_ANNICT_CLIENT_ID` / `EXPO_PUBLIC_ENVIRONMENT` / `EXPO_PUBLIC_SENTRY_DSN`）
を EAS の `production` 環境にも登録する。公開前に
`npx eas-cli@latest env:list --environment production` で登録状況を確認する。

Web（`expo export -p web`）の source map アップロードは未整備。
metro.config.ts で Debug ID は埋め込まれているため、必要になったら
deploy-web.yml にアップロードステップを追加する。

`development` プロファイル（development build）に `env` は不要。実行時の JS はローカルの Metro から配信され、ローカルの `.env` が使われるため。

## 7. Sentry / Discord 通知

API Workers は `@sentry/cloudflare`、Expo アプリは `@sentry/react-native`
で例外を Sentry へ送る（設計は `docs/08_observability-design.md`）。
DSN 未設定の環境ではどちらも SDK は no-op になる。
通知はアプリケーションから直接飛ばさず、Sentry Alert から Discord へ送る。

プロジェクトは API / モバイルで分ける:

| Sentry プロジェクト | 対象 | release 形式 |
| --- | --- | --- |
| `animeishi-api` | API Workers | `animeishi-api@<version id>` |
| `animeishi-mobile` | Expo アプリ（iOS / Android / Web 共通） | `animeishi-mobile@<app.json version>` |

モバイル側は `platform` タグ（ios / android / web）で端末種別を、
`environment`（production / preview / development）で環境を分離する。

### 初期設定

1. Sentry でプロジェクト `animeishi-api`（platform: Cloudflare）と
   `animeishi-mobile`（platform: React Native / Expo）を作成し、
   それぞれ DSN を取得する
2. `SENTRY_DSN`（API 用）を Workers secret として登録する（本番・preview 両方。
   同一プロジェクトを使い、`environment` タグで分離する）
3. `EXPO_PUBLIC_SENTRY_DSN`（モバイル用）を GitHub Actions Variables と
   `eas.json` の各プロファイル `env` に登録する（登録済み）
4. ネイティブビルドの source map アップロード用に `SENTRY_AUTH_TOKEN`
   を EAS の sensitive 環境変数へ登録する（「6. ネイティブアプリの
   EAS Build」参照）
5. Sentry の Settings → Integrations で Discord を連携する
6. Alert rule を各プロジェクトに作成する。条件は `environment equals
   production` の `a new issue is created`（必要なら `issue changes state
   from resolved to regressed` も追加）、アクションは Discord チャンネル
   への通知とする

### 運用

- preview / development のイベントは同一プロジェクトに入るが、
  Alert 条件で通知対象外にしている。ノイズが多い場合は Alert 側の
  条件を絞る
- `wrangler tail` や Workers Logs（ダッシュボードの Observability）
  での短期調査は従来どおり使える。invocation logs は production のみ有効

## チェックリスト（初回デプロイ前）

- [x] GitHub Variables に `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` / `EXPO_PUBLIC_API_URL` を登録
- [x] GitHub Variables に `EXPO_PUBLIC_ANNICT_CLIENT_ID` を登録
- [ ] GitHub Secrets に `CLOUDFLARE_API_TOKEN` を登録
- [ ] Workers secret に `CLERK_SECRET_KEY` / `CLERK_PUBLISHABLE_KEY` を登録（API 本番・preview 両方。preview への登録は「[初回ブートストラップ](#初回ブートストラップ完了済み再作成時の記録)」参照）
- [ ] Sentry プロジェクト `animeishi-api` を作成し、Workers secret に `SENTRY_DSN` を登録（本番・preview 両方）と Discord Alert を設定（「[7. Sentry / Discord 通知](#7-sentry--discord-通知)」参照）
- [x] Sentry プロジェクト `animeishi-mobile` を作成し、`EXPO_PUBLIC_SENTRY_DSN` を GitHub Variables と `eas.json` に登録、Discord Alert を設定
- [x] `SENTRY_AUTH_TOKEN` を EAS の sensitive 環境変数に登録（ネイティブビルドの source map アップロード用）
- [ ] Web のドメイン確定後、API の `ALLOWED_ORIGINS` に Web オリジンを設定して再デプロイ
- [x] `eas.json` の `submit` の `REPLACE_WITH_*` を実値で置き換える（iOS 提出前・#107）
