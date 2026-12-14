#!/usr/bin/env bash
# Issue 本体の status（Projects ではない）を読み書きする。運用ルールは docs/development/dev-flow.md。
#
#   scripts/issue-status.sh list <status>          その status の open な Issue を一覧する
#   scripts/issue-status.sh get <番号>             Issue の status を表示する
#   scripts/issue-status.sh set <番号> <status>    Issue の status を変える
#
# <status> は backlog / todo / in-progress / in-review。
# set で todo にするのは人間の判断なので、エージェントは使わない。done は PR のマージで自動的に付く。
set -euo pipefail

usage() {
  sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
}

status_name() {
  case "$1" in
    backlog) echo "Backlog" ;;
    todo) echo "Todo" ;;
    in-progress) echo "In progress" ;;
    in-review) echo "In review" ;;
    *)
      echo "エラー: 不明な status: $1（backlog / todo / in-progress / in-review）" >&2
      exit 1
      ;;
  esac
}

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
owner=${repo%/*}
name=${repo#*/}

issue_id() {
  gh api graphql -f query='query($o:String!,$n:String!,$num:Int!){repository(owner:$o,name:$n){issue(number:$num){id}}}' \
    -f o="$owner" -f n="$name" -F num="$1" --jq .data.repository.issue.id
}

current_status() {
  gh api graphql -f query='query($o:String!,$n:String!,$num:Int!){repository(owner:$o,name:$n){issue(number:$num){status{name}}}}' \
    -f o="$owner" -f n="$name" -F num="$1" --jq '.data.repository.issue.status.name // "（なし）"'
}

[ $# -ge 1 ] || usage

case "$1" in
  list)
    [ $# -eq 2 ] || usage
    target=$(status_name "$2")
    gh api graphql --paginate \
      -f query='query($o:String!,$n:String!,$endCursor:String){repository(owner:$o,name:$n){issues(first:100,states:OPEN,after:$endCursor){pageInfo{hasNextPage endCursor}nodes{number title status{name}}}}}' \
      -f o="$owner" -f n="$name" \
      --jq ".data.repository.issues.nodes[] | select((.status.name // \"Backlog\") == \"$target\") | \"#\(.number)\t\(.title)\""
    ;;
  get)
    [ $# -eq 2 ] || usage
    current_status "$2"
    ;;
  set)
    [ $# -eq 3 ] || usage
    target=$(status_name "$3")
    status_id=$(gh api graphql -f query='query($o:String!,$n:String!){repository(owner:$o,name:$n){planningStatuses(first:20){nodes{id name}}}}' \
      -f o="$owner" -f n="$name" --jq ".data.repository.planningStatuses.nodes[] | select(.name == \"$target\") | .id")
    if [ -z "$status_id" ]; then
      echo "エラー: リポジトリに status「$target」がありません。" >&2
      exit 1
    fi
    before=$(current_status "$2")
    if [ "$target" = "In progress" ] && [ "$before" = "In progress" ]; then
      echo "エラー: #$2 はすでに In progress です。別のエージェントが作業中の可能性があります。" >&2
      exit 1
    fi
    gh api graphql -f query='mutation($i:ID!,$s:ID!){setIssueStatus(input:{issueId:$i,statusId:$s}){issue{number}}}' \
      -f i="$(issue_id "$2")" -f s="$status_id" > /dev/null
    echo "#$2: $before → $target"
    ;;
  *)
    usage
    ;;
esac
