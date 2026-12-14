# タイトル検索の別名（略称・俗称）

「ダンまち」「転スラ」のような略称でタイトル検索したときに作品が見つかるよう、
D1 の `work_title_aliases` に作品ごとの別名を持つ（issue #791）。

## 仕組み

- 出どころは 2 つ（`source` 列）
  - `hashtag`: Annict の `twitterHashtag`。作品詳細（`GET /works/:annictWorkId`）を Annict から
    取ったときに書き込む。作品詳細はもともと取っているので、外部サブリクエストは増えない
  - `manual`: `apps/api/src/features/works/manualTitleAliases.ts` に手で書いた辞書。
    マイグレーションで D1 に反映する
- 検索（`GET /works/search?title=`）は、検索語に `normalizeSearchText` をかけて
  `normalized_alias` と完全一致で照合する。一致した作品は 1 ページ目の先頭に差し込み、
  完全一致と同じ最上位として並べる（`titleSearchRanking.ts`）。2 ページ目以降では、1 ページ目に
  差し込める作品を除く。検索結果のキャッシュには Annict のページだけを入れ、差し込みは毎回 D1 から組み立てる
- Annict の結果に無い作品は `annict_works` の行から作る。行が無い（まだ誰も検索・閲覧していない）
  作品は差し込まない。Annict に問い合わせないのは外部サブリクエストを増やさないため

## 手で足す別名を変える

1. `manualTitleAliases.ts` を編集する。作品 ID は Annict で確かめる
2. 反映用のマイグレーションを足す

   ```bash
   vp -C apps/api exec drizzle-kit generate --custom --name title_aliases_<内容>
   vp -C apps/api exec tsx scripts/manual-title-aliases-sql.ts >> apps/api/migrations/<生成されたファイル>.sql
   ```

   出力は手で足す別名を全件入れ直す SQL なので、辞書から消した別名も消える
3. `vp -C apps/api exec vitest run --project node src/features/works/titleAliases.test.ts` で、
   最新の反映用マイグレーションが辞書と一致することを確かめる（反映し忘れるとこのテストが落ちる）
