# Web E2E（Playwright）

Web の E2E を初めて動かすとき、失敗の原因を調べるとき、シナリオや CI を変えるときに読む。
何をどのルートで書くかは `docs/development/golden-routes.md`。

`apps/web-e2e/` に置く。CI では `.github/workflows/web-e2e.yml` が、アプリか API に変更がある PR と
main への push で回す。

## 仕組み

- `playwright.config.ts` の `webServer` が、ローカル API（`apps/api` の `wrangler dev`、ポート 8787）と、
  web エクスポートを本番と同じ Worker（`apps/mobile/worker`）で配信したもの（ポート 8790）を起動する。
  ローカルでは起動済みなら使い回す（API は iOS E2E と共有）
- Clerk は開発インスタンスを使う。サインアップはテストモードのメールアドレス
  （`+clerk_test`、検証コード `424242`）で行う
- 名刺を渡す側など、相手のユーザーは UI を通さず `support/seed.ts` で用意する。
  Clerk Backend API でユーザーとセッショントークンを作り、そのトークンで API を叩く
- テストで作った Clerk ユーザーは `afterAll` で消す。ローカル D1 の行は残る
- 端末はモバイル幅（Pixel 7）の Chromium。名刺の URL を受け取った人の多くはスマホで開くため

## ローカルで回す

```bash
pnpm task worktree:env                      # 新しい worktree なら .env / .dev.vars をコピー
vp run @animeishi/api#db:migrate:local
vp -C apps/web-e2e exec playwright install chromium   # 初回のみ
vp run @animeishi/web-e2e#e2e
```

- `CLERK_SECRET_KEY` は環境変数か `apps/api/.dev.vars` から読む。`sk_test_` 以外は拒否する
- web は起動のたびに `expo export` するので、何度も回すときは API と web を別端末で起動しておくと速い
  （`reuseExistingServer`）。web は `apps/mobile` で
  `pnpm exec wrangler dev --port 8790 --inspector-port 9330 --var API_ORIGIN:http://localhost:8787`
  （`--inspector-port` は API の wrangler dev と衝突しないように変える）
- 失敗したら `apps/web-e2e/test-results/` のトレースを `vp -C apps/web-e2e exec playwright show-trace <zip>` で開く

## CI

- Secret `E2E_CLERK_SECRET_KEY`（sk_test）と Variable `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY_PREVIEW`（pk_test）を使う
- API の `.dev.vars` はジョブ内で書き出す。Annict はスタブ（issue #1047）を使うので値はダミー
- フォークと Dependabot の PR では Secret が渡らないのでスキップする
- 失敗時は Playwright のレポートを artifact に上げる
