# Issue の status と開発フロー

AI エージェントにチケット駆動で作業させるとき、「どれを着手させてよいか」「今どれを作業中か」
「どれが PR 待ちか」「どれが人間の判断・作業待ちか」を、Issue 本体の status（GitHub Projects ではない）と
ラベルだけで見分けられるようにする。

運用はまだ試行錯誤中で、定義は変わりうる。変えるときはこの文書と `AGENTS.md` の
「Issue の status とラベル」を一緒に直す。

## status の意味

status は GitHub 本体の自動遷移に逆らわず、そのままの意味で使う。

| status | 意味 | 誰が変えるか |
| --- | --- | --- |
| Backlog | とりあえず起こした Issue。着手できるかは未判断 | 人間 / エージェント |
| Todo | 設計判断が済み、あとは作業するだけ。エージェントが着手してよいのはこれだけ | **人間の判断**（合意後の指示でエージェントが操作可） |
| In progress | 誰か（人間・エージェント）が作業中（着手〜Draft PR） | 着手する人 / GitHub 自動 |
| In review | Ready な PR が出ている（レビュー・マージ待ち） | GitHub 自動 |
| Done | 完了 | GitHub 自動 |

### GitHub の自動遷移を前提にする理由

GitHub の Issue status にはオフにできない自動遷移がある。

- `Closes #N` 等でリンクした Draft PR を開く → `Backlog` / `Todo` / なし から自動で `In progress`
- リンクした Ready PR を開く、または Draft PR を Ready にする → `In progress` 等から自動で `In review`
- `In review` の Issue に紐づく最後の Ready PR を閉じる、または Draft に戻す → 自動で `In progress`
- リンクした PR をマージする → 自動で `Done`

このため `In review` に「人間の判断待ち」の意味を重ねると、PR を出した瞬間に自動遷移と衝突する。
**PR の有無（status）と、人間の確認・判断が必要か（ラベル）は別の軸に分ける。**

## ラベルの意味（人間の対応待ち・保留）

| ラベル | 意味 | 例 |
| --- | --- | --- |
| `needs-owner-review` | オーナーの判断・確認待ち | 設計・仕様判断、作業中に見つけた先送り課題、マイグレーション入り PR の確認、修正が行き詰まった PR |
| `needs-owner` | オーナーの手作業・アカウント操作待ち | App Store Connect 設定、実機での動作確認、外部サービスの規約確認・API キー発行 |
| `later` | 当面着手しないアイデア・条件待ち（`Backlog` 内の保留枠。閉じずに残す） | トリガー待ちの最適化、将来の構想・ウィジェット、依存先リリース待ち |

## 遷移

```text
            人間が判断                 エージェントが着手                  Ready PR（自動）            PR マージ（自動）
Backlog ───────────────▶ Todo ─────────────────────▶ In progress ──────────────▶ In review ──────────────▶ Done
   ▲                                                       │                         │
   │                                                       │ PR なしで止まった        │ PR ありで人間の判断・確認待ち
   ├─────────── Backlog に戻す + needs-owner-review ────────┘                         ▼
   │                                                                     In review のまま + needs-owner-review
   └─────────── 作業中に見つけた先送り課題を起票（+ needs-owner-review）
```

- **Backlog → Todo**: 人間と壁打ちする等して設計判断を決め、決めた内容を Issue にコメントで残し、
  `needs-owner-review` が付いていれば外してから移す。**エージェントは独断で Todo に移さない**
  （人間の明示的な指示・合意があるときだけ操作する。「着手してよいか」の判断を人間に残すための線引き）
- **Todo → In progress**: 着手する直前に移す。`Todo` 以外の Issue（すでに `In progress` や、人間が `Backlog` に
  戻したもの）には手を出さない（取り合い防止と着手承認の尊重）
- **作業中に止まった・人間の確認待ちにする**:
  - PR なし: `Backlog` に戻し、`needs-owner-review` ラベルを付ける
    （`In progress` に残すと作業中と誤認され、`Todo` に戻すと別エージェントが再着手するため）
  - PR あり: status は `In review`（GitHub 自動）のまま、`needs-owner-review` ラベルを付ける
  - どちらの場合も、**必ず Issue にコメント**で次の 3 点を書く（PR がある場合はリンクも添える）
    - 現在の状態（どこまで進んだか。ブランチ・PR があればそのリンク）
    - 止まっている理由
    - 人間にしてほしいこと（選択肢があれば列挙する）
- **作業中に見つけた課題**: `AGENTS.md` の「タスク管理」で先送りにしたものは、Issue を起票して status を
  `Backlog` にし、`needs-owner-review` ラベルを付けて何を決めてほしいかを本文に書く
- **PR をマージせずに閉じた**: GitHub が自動で `In progress` に戻すので、理由をコメントしたうえで `Backlog` に戻す
  （人間の判断が必要なら `needs-owner-review` を付ける）

## 操作

一覧は `gh` の標準コマンドで絞り込む。

```bash
gh issue list --search 'status:Todo'             # 着手してよい Issue
gh issue list --search 'status:"In progress"'    # 今作業中の Issue
gh issue list --search 'status:"In review"'      # Ready PR が出ている Issue
gh issue list --label needs-owner-review         # 人間の判断・確認待ち（PR の有無を問わない）
gh issue list --label needs-owner                # 人間の手作業待ち
gh issue list --label later                      # 当面着手しない保留枠
gh issue list --search 'status:Backlog -label:later' # 未判断の Backlog（保留枠を除く）
gh issue list --search 'status:Backlog'          # 未判断の Issue（status なしは出ない）
```

status の変更は `gh issue edit` ではできないので Taskfile のタスクで行う。GraphQL の status ID を直接扱わない。

```bash
pnpm task issue:status ISSUE=123 STATUS=todo                 # Todo に移す（人間の明示的な指示・合意があるときだけ）
pnpm task issue:status ISSUE=123 STATUS=in-progress          # Todo → In progress（Todo 以外はエラー）
pnpm task issue:status ISSUE=123 STATUS=in-progress FORCE=1  # ユーザー番号指定時（In progress のみエラー）
pnpm task issue:status ISSUE=123 STATUS=backlog              # Backlog に戻す
```

- `STATUS=todo` は壁打ちで判断が固まったあとに人間の指示でエージェントが実行できるよう開放している（独断では使わない）
- `STATUS=in-review` はエラーにしている（Ready PR のリンクで GitHub が自動で移す）
- ラベルの付与・解除は標準の `gh issue edit <番号> --add-label needs-owner-review` / `--remove-label needs-owner-review` を使う

status なしの Issue は `status:Backlog` の検索に出ない。起票したら `Backlog` を付ける。

人間は GitHub の Issue 画面から status やラベルを直接変えてよい。

## 仕組みで縛っていない理由

- エージェントはオーナーの `gh` トークンで動くので、GitHub 側では人間の操作と区別できない。
  「独断で Todo にしない」は権限では強制できず、ルールとして守らせている
- GitHub GraphQL の `setIssueStatus` には「前の status が一致するときだけ更新する」原子的更新（CAS）がない。
  `pnpm task issue:status` の事前チェックは「すでに取り掛かっている／承認が取り消された Issue を踏まない」
  ためのベストエフォートであり、同時起動を完全に排他するロックではない
- フローが固まったら、次を GitHub Actions で足すことを検討する
  - PR がマージされずに閉じられたら、Issue を `Backlog` に戻す
  - 長く `In progress` のままの Issue を定期的に一覧にする
