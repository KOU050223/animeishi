# デザインシステム（トークンと UI 部品）

色・角丸・文字スタイルを変えるとき、UI 部品を足すときに読む。

トークンの名前と値は `design/animeishi-design.pen` の変数と揃えてある（色・角丸・文字サイズ）。
名前は色や大きさではなく用途で付ける。値が同じでも用途が違えば別のトークンにする。
片方を変えたら、もう片方も同じ名前の変数・トークンを直す。

## 見た目を変えるときに触るファイル

| 変えたいもの | 正本 | className での書き方 |
| --- | --- | --- |
| 色（light / dark） | `packages/shared/src/themeColors.ts` | `bg-surface`・`text-muted`・`border-border-strong` など |
| 角丸 | `apps/mobile/lib/theme/radius.ts` | `rounded-control`・`rounded-card`・`rounded-sheet`・`rounded-media`・`rounded-pill` |
| 文字のサイズ | `apps/mobile/lib/theme/typography.ts` | `<Text variant="title">`（`text-title` でも書ける） |
| 文字の太さ | `apps/mobile/components/ui/Text.tsx` の `TEXT_VARIANTS` | `<Text variant="title">` |
| 影 | `apps/mobile/lib/theme/shadow.ts`（色は `themeColors.ts` の `shadowFloating` など） | `shadow-floating`・`shadow-raised` |
| 文字の色 | `apps/mobile/components/ui/Text.tsx` の `TEXT_TONES` | `<Text tone="muted">` |
| ボタン | `apps/mobile/components/ui/Button.tsx` の `VARIANT_STYLES` | `<Button variant="secondary">` |
| カード | `apps/mobile/components/ui/Card.tsx` の `CARD_TONES` | `<Card tone="muted">` |

色・角丸・文字サイズ・影は TS が正本で、`apps/mobile/theme.generated.css` はそこから生成する。
正本を変えたら生成し直す。生成物は手で編集しない。

```bash
vp run @animeishi/mobile#theme:generate
```

生成し忘れると `lib/theme/themeCss.unit.test.ts` が落ちる（CI でも検出される）。
色を足したときは `lib/theme/colors.unit.test.ts` にコントラストの組み合わせも足す。

## 確認画面

開発ビルドでは `/dev/design-system` で全トークンと部品を一覧できる
（プロフィールタブの「開発 > デザインシステム」からも開ける。Web ではサインイン不要）。
正本を編集すると Fast Refresh で反映される。生成が必要な色・角丸は
`theme:generate` を実行した時点で反映される。

## 書体

UI の書体はトークンにせず、OS 標準の日本語フォント（iOS はヒラギノ角ゴ、Android は Noto Sans CJK）を使う。
日本語フォントは 1 書体・1 太さで数 MB あり、同梱するとアプリの容量と初回表示が重くなるため。
Pen の `font-sans`（Noto Sans JP）は OS 標準フォントの見本で、アプリには読み込まない。
書体で個性を出すのは名刺の中だけにする（`docs/06_meishi-editor-design.md` のフォント）。

## rem の扱い（Web とネイティブで大きさが違う）

NativeWind v5 は rem をネイティブで 14px、Web で 16px として計算する。
`text-base`・`p-4`・`rounded-lg` のような rem 基準のクラスは、ネイティブでは
Web の 0.875 倍になる（`text-base` は iOS で 14pt）。`radius.ts` の角丸と `typography.ts` の文字サイズは px で
定義しているので、両方で同じ大きさになる。

全体の基準を 16px に揃えるには `global.css` に `:root { font-size: 16px; }` を足す。
ネイティブの全画面で文字と余白が大きくなるので、入れるときは画面を一通り確認する。

## 直書きの色が残っている箇所

導入時に、light/dark の組の値がトークンと完全に一致する `bg-*`・`border-*` は
トークン名に置き換えた。`border-indigo-200 dark:border-indigo-800` のように
値が一致する組がないものは直書きのまま残っている。トークンの値を変えても
そこには反映されないので、画面を触るときにトークンへ寄せる。
