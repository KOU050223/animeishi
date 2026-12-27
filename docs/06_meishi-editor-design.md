# 06 名刺エディタ設計（簡易Figma風）

## 概要

現状の名刺（`MeishiCard`）は固定レイアウトで、背景色・レイアウト・アバター形状などの表面的な設定しか変えられない。この設計では **キャンバス上に要素を絶対配置し、ユーザーが要素を追加/削除/変形して自由に名刺を組める "簡易Figma" 風のエディタ** に置き換える。

MVPスコープと第2弾以降のスコープを明確に分離し、実装可能なサイズに絞る。

- 設計対話: 2026-07-02、20問のインタビュー形式で確定
- 実装トラッキング issue: TBD（このドキュメント作成と同時に起票）

---

## MVPスコープ

### コアコンセプト

- 自由レイアウト（キャンバス上に要素を絶対配置し、ドラッグ/リサイズ/回転で編集）
- 要素を追加/削除/複製できる（テンプレの範囲を超えて構造を変えられる）
- モバイル前提のUI設計（Figma風UIを模倣するのではなく、モバイルで自然な操作モデル）

### キャンバス

- **横向き固定**、アスペクト比固定（初期案: 1.6:1）
- **正規化座標系（0.0〜1.0）** で位置・サイズを保存
  - 表示時に画面幅にスケール → デバイスサイズ差に強い
  - 一覧のサムネ・将来の他人向け公開HTMLでも同じ比率でレンダリング可能
- 背景: `BackgroundStyle`（単色 / グラデーション / パターン）を継承

### 要素の種類（6種）

MVPで置ける要素は以下:

| # | type            | 説明                                                              |
| - | --------------- | ----------------------------------------------------------------- |
| 1 | text            | 自由入力 or プロフィール項目バインド（username/bio/favoriteQuote）|
| 2 | image           | アバター / 任意アップロード / アニメ画像（source で分岐）         |
| 3 | shape           | 矩形・円（塗り/枠線/角丸）                                        |
| 4 | qr              | プロフィールURL or 自由入力                                       |
| 5 | animeCollage    | 視聴履歴コラージュ（sortBy/limit/gap、実データは動的取得）        |
| 6 | animeCountBadge | 視聴数バッジ（prefix/suffix + metric、実カウントは動的取得）      |

（text と image はそれぞれ source フィールドで内部種別を切り替えるが、
判別共用体としての type は 6 種類）

### MVP 後に足した要素

| type             | 説明                                                         | 経緯                                   |
| ---------------- | ------------------------------------------------------------ | -------------------------------------- |
| achievementBadge | 視聴実績バッジ                                               | `docs/12_achievements-design.md`       |
| analysisBadge    | 傾向バッジ（AI 視聴傾向分析の称号とおすすめジャンル）        | issue #793                             |

傾向バッジ（`analysisBadge`）について:

- 名刺のドキュメントには表示項目（`content`）と見た目だけを持ち、称号・ジャンルは
  描画時に `GET /me/analysis` の結果から取る。分析をやり直すと次の描画から追従する
- 他人には名刺を公開スナップショット（持ち主の端末で描いた PNG）で見せるので、
  他人の分析結果を取る API は要らない。スナップショットは名刺の保存・既定の変更で
  撮り直すため、分析のやり直しが公開画像に写るのはその次の保存から
  （実績バッジ・視聴数バッジと同じ）
- summary の文章は長く、生成の誤りがそのまま人目に触れるので載せない
- 称号の無い古い結果・分析前でも空のバッジにしない。称号が無ければジャンルで埋め、
  どちらも無ければ「未分析」と出し、プロパティパネルから分析画面へ案内する
- 前提が変わったとき: 他人の端末で名刺のドキュメントを描くようになったら、
  公開 API で分析結果を返すか、ドキュメントに値を保存する方式に切り替える

### プロフィール項目バインド（動的解決）

- `text.source = "username" | "bio" | "favoriteQuote"` のとき、レンダー時に `profile.*` から解決
- `text.source = "custom"` のときは `text.text` の文字列をそのまま表示
- 名刺は「今の自分」を映すもの → プロフィールを更新すると名刺も自動追従する
- QRの `source = "profile"` も同様、レンダー時にプロフィールURLを解決

### 操作モデル

- **移動**: 選択枠内をドラッグ
- **リサイズ**: 4角のハンドルをドラッグ / ピンチジェスチャ
- **回転**: 上辺の外に飛び出た回転ハンドル / 2本指回転ジェスチャ
- **重なり順変更**: 選択要素に「↑最前面へ」「↓最背面へ」ボタン
- **Undo/Redo**: コミット単位（ジェスチャの onEnd、プロパティ確定時に1コミット）、履歴上限50、メモリのみ

**ハイブリッドUI**: 視覚的なハンドル（Figma式）+ ネイティブジェスチャ併用。モバイルの精密操作と直感操作を両立。

### エディタUI

- **専用ルート `/meishi/edit`**（`apps/mobile/features/meishi/screens/MeishiEditScreen.tsx`）
- **コンテキスト表示**:
  - 未選択時: 下部に「＋要素を追加」のみ、キャンバス面積最大化
  - 選択時: 下部に選択要素のプロパティ + 削除・複製・重なり順ボタン
- **ヘッダー**: 戻る / タイトル / Undo / Redo / **保存**
- **左上フローティング**: 「≡」レイヤー一覧トリガー
- **テキスト編集**: プロパティパネル上部の「文字列: {現在の値} ✏️」タップ → 下から編集シート → TextInput + 完了ボタン
  - インライン編集（ダブルタップで要素上に TextInput 重ね）はモバイルでは回転・拡縮との相性が悪いためスコープ外

### エディタの入り口

- プロフィール画面: 現状のプレビュー `MeishiCard` を維持 → 下に「🎨 名刺をデザインする」ボタン
- タップで `/meishi/edit` へ遷移
- 戻ると、プロフィール画面のプレビューが最新の名刺JSONで更新

### テンプレート

- 初回起動時（保存済み名刺JSONが無い時）: **テンプレ選択画面** を表示
- MVPのテンプレ: **白紙 + 4個**（クラシック / サンセット / ミッドナイト / さくら）
- ヘッダーに「テンプレ」ボタン → いつでも再度テンプレ選択画面を開ける（現在の作業は上書き警告付き）
- 各テンプレは要素配置込みの `MeishiDocument` としてコード内定数で持つ

### フォント

名刺の既定はシステムフォントとし、アプリ本体には書体ファイルを同梱しない（issue #1004）。
`@expo-google-fonts` は `require` 経由で全書体がネイティブバイナリに同梱され、14 書体で
60〜100MB 増えるため採らない。代わりにネイティブは R2 からオンデマンド取得し、Web は
Google Fonts CSS を使う。

**対応書体（システム + 14 書体、すべて SIL OFL）:**

| ID | 書体名 | 対応ウェイト |
| --- | --- | --- |
| `system` | システム（既定） | OS 標準 |
| `notoSansJp` | Noto Sans JP | 400 / 700 |
| `notoSerifJp` | Noto Serif JP | 400 / 700 |
| `mPlusRounded` | M PLUS Rounded 1c | 400 / 700 |
| `rocknRoll` | RocknRoll One | 400 |
| `shipporiMincho` | Shippori Mincho | 400 / 700 |
| `zenMaruGothic` | Zen Maru Gothic | 400 / 700 |
| `zenKakuGothicNew` | Zen Kaku Gothic New | 400 / 700 |
| `kaiseiDecol` | Kaisei Decol | 400 / 700 |
| `delaGothicOne` | Dela Gothic One | 400 |
| `mochiyPopOne` | Mochiy Pop One | 400 |
| `dotGothic16` | DotGothic16 | 400 |
| `kleeOne` | Klee One | 400 / 600（太字に 600 を使用） |
| `yuseiMagic` | Yusei Magic | 400 |
| `hachiMaruPop` | Hachi Maru Pop | 400 |

- **配信（ネイティブ）**: 各書体の静的 TTF（計 22 ファイル）と SIL OFL ライセンス文
  （計 14 ファイル）を R2（`AVATARS` バケットの `fonts/` 配下）に置き、API の
  `GET /fonts/:filename`（`Cache-Control: public, max-age=31536000, immutable`）から
  取得して `expo-font` の `Font.loadAsync({ [name]: { uri } })` で登録する。
  700 が無い書体は 400 だけを使い、`Klee One` は 600 を太字（`bold` / `black`）に使う
- **キャッシュ（ネイティブ）**: 一度ダウンロードした TTF は `expo-file-system` の
  キャッシュディレクトリ（`meishi-fonts/`）に保存し、2 回目以降は通信しない
- **配信（Web）**: Google Fonts CSS2（`unicode-range` により必要な文字スライスだけ配信）
  を `<link rel="stylesheet" crossorigin="anonymous">` で動的に読み込む。実装は
  `apps/mobile/features/meishi/fonts/loader.{web,native,ts}` で拡張子分割する
- **表示**: その書体を使う名刺を表示したときに初めて読み込み、完了まではシステムフォントで
  表示する。名刺テンプレートの既定書体も `system` とし、書体を選ぶまで通信を発生させない
- **エディタの書体一覧**: 各書体の名前をその書体で表示する。Web は `unicode-range` により
  一覧ラベル（ASCII のみ）が 14 書体合計 ~110KB で済むため一覧表示時に先読みする。
  ネイティブは全 14 書体の一斉取得で ~61MB の通信になるため、一覧表示時は端末キャッシュ済み
  の書体だけをローカルから登録し、未取得の書体は選んだときに初めてダウンロードする
- **共有・印刷・公開スナップショット書き出し（#425 / #665）**: ドキュメントで使われる書体の
  読み込み完了を待ってから書き出す。Web の `html-to-image` ではカード内の使用文字だけに
  サブセットした Google Fonts CSS2 を `fontEmbedCSS` として埋め込む
- **R2 への書体配置**: `apps/api/scripts/upload-meishi-fonts.ts`（`pnpm task fonts:upload:prod` /
  `fonts:upload:preview` / `fonts:upload:local`）で Google Fonts と `google/fonts` の `OFL.txt`
  を取得して配置する（手順は `docs/runbook/production-tasks.md`）
- **前提が変わったとき**: 書体の追加・差し替えは `packages/shared/src/meishiFonts.ts` に定義を
  足して `fonts:upload:*` を再実行するだけで API の許可リスト・R2 配置・モバイル一覧に揃う

### 保存・同期フロー（issue #1036 で改定）

- **正とする場所**: サーバ（D1 の `meishi_cards` テーブルと `users.default_meishi_card_id`）。端末内（`meishi-library:v1`）はオフライン利用（QR 表示・オフライン交換等）のためのキャッシュ兼未送信キューとして使う
- **編集中**: メモリ上の編集状態のみ（自動保存しない）。編集画面を開いている名刺は、裏で走った同期結果で上書きしない
- **サーバ送信**:
  - ヘッダー「保存」ボタン押下、名刺一覧での複製・削除・既定変更のたびに、まず端末内へ書き込んでからサーバへ送信する
  - 送信に失敗した場合（オフライン等）は未送信フラグ（`pendingSync` / `pendingDeletes` / `pendingDefaultSync`）を残し、アプリが前面へ戻ったとき（AppState `"active"`）やマイページ・名刺一覧のフォーカス時に再送・同期する
  - 保存時に `baseRevision` がサーバの `revision` と一致しなければ `409` を返し、ダイアログで「上書きする（サーバ最新 `revision` を基準に再送）」か「最新を読み込む（サーバ内容で端末を置き換え）」を選ぶ
- **並び順と上限**:
  - 一覧は `updated_at` の新しい順（同値時は ID 降順）で並べ、どの端末でも同じ順にする（複製もこの順に従う）
  - 1 ユーザーあたり最大 20 枚。API で 21 枚目の作成を弾き、端末側でも作成・複製ボタンを無効にして理由を表示する。初回同期で複数端末の名刺を合わせた結果 20 枚を超える場合は、入らなかった名刺を未送信のまま端末に残して上限超過を表示する
- **公開スナップショット**: 名刺の保存時・既定変更時、および初回同期でサーバに既定の名刺が無くこの端末の既定を送ったときに撮り直す
- **サインアウト**: 端末内の名刺（`meishi-library:v1`）を消去し、別アカウントの名刺混在を防ぐ
- **Undo履歴**: メモリのみ、アプリ再起動でリセット

### アセット（画像）

- 任意アップロード画像は **R2 に個別アップロード**
  - 既存アバターアップロード（`services/api/src/routes/me.ts`）と同じ流儀
  - `expo-image-picker` → 既存の `imageCompression.ts` で圧縮 → `POST /me/meishi-assets` → R2 → 配信URL返却 → `element.uri` に保存
- アニメ画像は Annict由来のポスターURLを直接保存（R2に上げ直さない）
- 削除された要素の画像は R2 に残す（オーファンGCは第2弾）

---

## データ構造

```ts
// 全要素共通
type Transform = {
  x: number;        // 0.0〜1.0 正規化（キャンバス幅比）
  y: number;        // 0.0〜1.0 正規化（キャンバス高比）
  width: number;    // 0.0〜1.0 正規化
  height: number;   // 0.0〜1.0 正規化
  rotation: number; // 度（0〜360）
};

type FontWeight = "normal" | "bold" | "black";
type FontStyle = "normal" | "italic";
type FontFamily =
  | "system"
  | "notoSansJp"
  | "notoSerifJp"
  | "mPlusRounded"
  | "rocknRoll"
  | "shipporiMincho"
  | "zenMaruGothic"
  | "zenKakuGothicNew"
  | "kaiseiDecol"
  | "delaGothicOne"
  | "mochiyPopOne"
  | "dotGothic16"
  | "kleeOne"
  | "yuseiMagic"
  | "hachiMaruPop";

type BackgroundStyle =
  | { kind: "solid"; color: string }
  | { kind: "gradient"; from: string; to: string; angle?: number }
  | {
      kind: "pattern";
      base: string;
      accent: string;
      pattern: "dots" | "stripes" | "grid";
    };

// Discriminated Union
type MeishiElement =
  | {
      id: string;
      type: "text";
      transform: Transform;
      text: string;
      source: "custom" | "username" | "bio" | "favoriteQuote";
      fontSize: number;
      fontFamily: FontFamily;
      fontWeight: FontWeight;
      fontStyle: FontStyle;
      color: string;
      align: "left" | "center" | "right";
    }
  | {
      id: string;
      type: "image";
      transform: Transform;
      uri: string;
      source: "avatar" | "upload" | "anime";
      shape: "rect" | "circle" | "rounded";
      objectFit: "cover" | "contain";
    }
  | {
      id: string;
      type: "shape";
      transform: Transform;
      shape: "rectangle" | "circle";
      fill: string;
      stroke: string;
      strokeWidth: number;
      cornerRadius: number;
    }
  | {
      id: string;
      type: "qr";
      transform: Transform;
      source: "profile" | "custom";
      data: string; // source=custom の時だけ使う
      fgColor: string;
      bgColor: string;
    }
  | {
      id: string;
      type: "animeCollage";
      transform: Transform;
      cols: number;
      rows: number;
      sortBy: "recent" | "popular";
      limit: number;
      gap: number;
    }
  | {
      id: string;
      type: "animeCountBadge";
      transform: Transform;
      metric: "watched" | "favorites";
      prefix: string;
      suffix: string;
      fontSize: number;
      fontWeight: FontWeight;
      fontFamily: FontFamily;
      color: string;
      bgColor: string;
    };

type MeishiDocument = {
  version: 1;
  canvas: {
    aspectRatio: number;      // 幅/高。MVP は 1.6 固定
    background: BackgroundStyle;
  };
  elements: MeishiElement[];  // 配列順 = zIndex（末尾が最前面）
};
```

**設計方針:**

- 配列順で重なり順を表現し、別途 zIndex を持たない
- `id` は複製・並び替え・Undo に必須（`crypto.randomUUID()` 相当）
- `version` は将来のマイグレーション余地を残す
- `source` フィールドで動的バインドの意図を保存（実データはレンダー時に解決）

---

## サーバ設計（issue #1036 で改定）

当初案では `users` テーブルに `meishi_document` と `meishi_public` の 2 列を足して 1:1 で持つ予定だったが、複数名刺対応（`MeishiLibrary`）と公開スナップショット方式（#593）を経て、**1 枚 1 行の `meishi_cards` テーブル + `users.default_meishi_card_id`** に改めた。

- 採らなかった案: `users` に名刺一式を 1 列の JSON で持つ案は、別の名刺を編集しただけでも競合扱いになるため採らなかった。また、公開閲覧は持ち主端末で描画した公開スナップショット PNG（`/me/meishi-snapshot`）で満たせるため `users.meishi_public` は作らない
- 前提が変わったとき: 他人の端末で名刺のドキュメントを直接レンダリングする要件が出たら、公開読み取り用エンドポイントと公開単位（既定のみか名刺ごと公開か）を追加する

### DBスキーマ

- `meishi_cards` テーブル（`apps/api/src/features/meishi-cards/schema.db.ts`）:
  - 複合主キー: `(user_id, id)`（端末内で旧単一データから移行した名刺の ID が全員 `card-legacy` で共通のため `id` 単独を主キーにしない）
  - `user_id` (`users.id` への `ON DELETE CASCADE` 外部キー。アカウント削除時に自動削除)
  - `id` (TEXT)、`name` (TEXT)、`document` (TEXT、JSON 文字列・UTF-8 で 32KB まで)、`revision` (INTEGER、保存のたびに +1)、`created_at` / `updated_at` (INTEGER、ミリ秒 UNIX 時刻)
  - インデックス: `(user_id, updated_at)`
- `users` テーブル:
  - `default_meishi_card_id` (TEXT、nullable): 既定の名刺 ID

### APIエンドポイント

- `GET /me/meishi-cards` — 自分の全名刺（`updated_at` 降順、`document`・`revision` 付き）と `defaultCardId` を返す
- `PUT /me/meishi-cards/:id` — 名刺を作成・更新する
  - リクエストボディ: `{ name, document, baseRevision? }`（新規作成は `baseRevision` なし）
  - 1 ユーザー 20 枚上限（超過は 400 `meishi_card_limit`）、`document` は UTF-8 で 32KB 上限（超過は 400 `meishi_document_too_large`）
  - `baseRevision` がサーバの `revision` と一致しない場合、または新規作成時に既存 ID と衝突した場合は 409 `meishi_card_conflict` とサーバ最新の `card`（削除済みなら `null`）を返す
- `DELETE /me/meishi-cards/:id` — 名刺を削除する（べき等）。既定の名刺を消した場合は残りの最古の名刺（無ければ `null`）に繰り上げて `{ defaultCardId }` を返す
- `PUT /me/meishi-default` — 既定の名刺を変更する（`{ cardId: string | null }`）
- `POST /me/meishi-assets` — 名刺用画像を R2 にアップロード（上限 500KB、1 ユーザー 200 枚）
- `POST /me/meishi-snapshot` / `DELETE /me/meishi-snapshot` — 公開スナップショット PNG のアップロード・削除

既存: `PUT /me/profile`（プロフィール本体）はそのまま。名刺データとは別更新経路。

### バリデーション

`packages/shared/src/meishiDocumentSchema.ts`（`@animeishi/shared/meishi-schema`）に `MeishiDocument` の厳密な Zod スキーマを定義し、API ルートで検証する（モバイルの Web バンドルに Zod を入れないようサブパス export に分離している）:

- `z.discriminatedUnion("type", [...])` で 8 種の要素と 3 種の背景を判別
- 色は `#RRGGBB` / `#RRGGBBAA` のみ許可
- 数値は `finite` と `min/max` で異常値を弾く（座標 0〜1、幅・高さ (0, 1]、回転 0〜360、fontSize 8〜200 / バッジ 8〜80 等）
- 画像 URI は空文字または `http(s)://` のみ許可（`javascript:` 等を拒否）
- JSON 化した UTF-8 バイト長が 32KB を超える場合は `meishi_document_too_large` で拒否

---

## MVPスコープ外（第2弾以降）

明示的に落としたもの:

- **サーバ公開HTMLへの名刺JSON反映**（`/user/:id` は既存のプロフィール要素のみ）
- **画像/PDF書き出し・SNS共有**
- **`meishi_public` トグルの UI**（DBカラムだけ用意、UIは第2弾）
- **スナップ機能**（ガイドライン、中央線吸着、他要素吸着）
- **マルチ選択・グループ化**
- **アニメ関連の追加要素**（好きな1シーンの引用ボックス、縦書きアニメタイトル）
- **Annict作品検索から画像追加**（お気に入り経由のみ）
- **R2 オーファン画像のGC**
- **ユーザーによる任意フォント追加**
- **キャンバスサイズ・アスペクト比の変更**（横向き固定）
- **Undo履歴の永続化**（メモリのみ）
- **ダブルタップでのインライン文字編集**（シート編集のみ）
- **常時サーバ同期**（明示的な保存ボタンのみ）
- **他人の名刺閲覧（QR経由の公開閲覧UI）**

---

## 既存実装の扱い

- 前回の `apps/mobile/components/MeishiCustomizer.tsx` と `apps/mobile/lib/useMeishiCustomization.ts` は **削除して仕切り直し**
- 前回の `apps/mobile/lib/meishiCustomization.ts` のうち以下は流用:
  - `BackgroundStyle` 型（新設計の `canvas.background` に採用）
  - `COLOR_PALETTE`（新エディタのカラーピッカーで再利用）
  - `MEISHI_PRESETS` は名前だけ流用し、中身は要素配置込みの `MeishiDocument` テンプレとして作り直す
- `apps/mobile/features/meishi/components/MeishiCard.tsx` は**レンダリング専用**に作り替え（`MeishiDocument` を受け取って表示する純関数コンポーネント）。編集機能はエディタ画面に分離
- `apps/mobile/features/me/screens/ProfileScreen.tsx` はカスタマイザーUIを削除し、`MeishiCard` プレビュー + 「名刺をデザインする」ボタンだけの状態に戻す

---

## 実装フェーズ案

1. **基盤**: 型定義、AsyncStorage永続化、テンプレ定義、`MeishiCard` を Document ベースに書き直し
2. **エディタ画面骨格**: ルート追加、ヘッダー、キャンバス表示、コンテキスト表示切替
3. **要素追加**: 追加シート、7種の要素追加動線
4. **操作**: 移動 → リサイズ → 回転 の順で1つずつ
5. **プロパティパネル**: 要素種別ごとの編集UI
6. **Undo/Redo**: 履歴スタック
7. **サーバAPI**: マイグレーション、`PUT /me/meishi`、`POST /me/meishi-assets`、Zod validation
8. **保存フロー**: ヘッダー「保存」ボタン → サーバ送信
9. **フォント**: R2 オンデマンド TTF（ネイティブ）+ Google Fonts CSS（Web）による 14 書体対応（issue #1004）

各フェーズを個別 PR に分割することを推奨（`docs/archive/02_pr-split-plan.md` の流儀）。
