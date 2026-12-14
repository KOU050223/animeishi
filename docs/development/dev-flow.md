# Issue の status と開発フロー

AI エージェントにチケット駆動で作業させるとき、「どれを着手させてよいか」「今どれを作業中か」
「どれが人間の判断待ちか」を Issue の status だけで見分けられるようにする。
status は GitHub Projects ではなく、Issue ページのタイトル下にある Issue 本体の状態を使う。

運用はまだ試行錯誤中で、定義は変わりうる。変えるときはこの文書と AGENTS.md の「Issue の status」を
一緒に直す。

## status の意味

| status | 意味 | 誰が付けるか |
| --- | --- | --- |
| Backlog | とりあえず起こした Issue。着手できるかは未判断 | 人間 / エージェント |
| Todo | 設計判断が済み、あとは作業するだけ。エージェントが着手してよいのはこれだけ | **人間だけ** |
| In progress | 誰か（人間・エージェント）が作業中。PR を出してからマージまでもこのまま | 着手する人 |
| In review | 人間の判断が必要で止まっている（作業中に見つけた課題、仕様判断待ち） | エージェント |
| Done | 完了。`Closes #N` の PR がマージされると自動で付く | 自動 |

**In review は「PR のレビュー待ち」ではない。** GitHub の名前は変えられないので、
PR を出した Issue は In progress のままにする。

## 遷移

```text
            人間が判断                 エージェントが着手
Backlog ───────────────▶ Todo ─────────────────────▶ In progress ──(PR マージ)──▶ Done
   ▲                       ▲                              │
   │                       │ 人間が判断                    │ 判断が必要で止まった
   │                       │                              ▼
   └──── 人間が見送り ───── In review ◀──── 作業中に見つけた課題を起票
```

- **Backlog / In review → Todo**: 人間が設計判断をして、決めた内容を Issue にコメントで残してから移す。
  エージェントは Todo に移さない（「着手してよいか」の判断を人間に残すための線引き）
- **Todo → In progress**: 着手する直前に移す。すでに In progress の Issue には手を出さない
  （別のエージェントと作業を取り合わないため）
- **In progress → In review**: 仕様の解釈が分かれる・外部サービスの設定が要るなどで止まったとき。
  Issue にコメントで次の 3 点を書く
  - 現在の状態（どこまで進んだか。ブランチ・PR があればそのリンク）
  - 止まっている理由
  - 人間にしてほしいこと（選択肢があれば列挙する）
- **作業中に見つけた課題**: AGENTS.md の「タスク管理」で先送りにしたものは、Issue を起票して In review にし、
  何を決めてほしいかを本文に書く
- **PR をマージせずに閉じた**: Issue を Todo か In review に戻す（理由をコメントする）

## 操作

一覧は `gh` の検索で絞り込む。

```bash
gh issue list --search 'status:Todo'             # 着手してよい Issue
gh issue list --search 'status:"In progress"'    # 今作業中の Issue
gh issue list --search 'status:"In review"'      # 人間の判断待ち
gh issue list --search 'status:Backlog'          # status なしは出ない（下記）
```

変更は `gh issue edit` ではできないので Taskfile のタスクで行う。GraphQL の status ID を直接扱わない。

```bash
pnpm task issue:status ISSUE=123 STATUS=in-progress   # すでに In progress ならエラーで止まる
pnpm task issue:status ISSUE=123 STATUS=in-review
pnpm task issue:status ISSUE=123 STATUS=backlog
```

`STATUS=todo` はエラーにしている（Todo に移すのは人間だけ）。

status なしの Issue は `status:Backlog` の検索に出ない。起票したら Backlog か In review を付ける。

人間は GitHub の Issue 一覧で status を見て、画面から変えてよい。

## 仕組みで縛っていない理由

エージェントはオーナーの `gh` トークンで動くので、GitHub 側では人間の操作と区別できない。
「Todo にするのは人間だけ」は権限では強制できず、ルールとして守らせている。
フローが固まったら、次を GitHub Actions で足すことを検討する。

- PR がマージされずに閉じられたら、Issue を In progress から戻す
- 長く In progress のままの Issue を定期的に一覧にする
