#!/usr/bin/env bash
# 起動時のお知らせの登録・一覧・公開終了（issue #978）
#
# announcements テーブルを wrangler d1 execute 経由で操作する運営用スクリプト。
# 管理画面は作らず、このスクリプト（または task announcements:*）で操作する。
#
# 使い方（先頭のグローバルオプションは全コマンド共通）:
#   scripts/announcements.sh [--env production|preview | --local] <command>
#
#   list [--all]   公開中と公開予定のお知らせ。--all は終了したものも出す
#   create         環境変数の内容で 1 件登録する（下記）
#   end <id>       今の時刻で公開を終える（ends_at を現在時刻にする）。
#                  id は ANN_ID 環境変数でも渡せる
#
# create で使う環境変数（Taskfile では同名の変数で渡す）:
#   ANN_TITLE_JA / ANN_BODY_JA     必須。日本語のタイトル・本文
#   ANN_TITLE_EN / ANN_BODY_EN     任意。空なら英語環境でも日本語を出す
#   ANN_LINK_URL                   任意。https:// で始まる URL。開くボタンを出す
#   ANN_PLATFORMS                  all（既定）| ios | web
#   ANN_MIN_APP_VERSION / ANN_MAX_APP_VERSION
#                                  任意。semver（1.2.3）。両端を含む
#   ANN_STARTS_AT                  任意。公開開始（例 2026-12-20T09:00:00+09:00）。既定は今
#   ANN_ENDS_AT                    任意。公開終了。空なら end するまで出し続ける
#
# 既定の接続先は本番（--env production）。--local は wrangler dev が使う
# ローカル D1。
set -euo pipefail

# help() が冒頭コメントを $0 から読むため、cd 前に絶対パスに解決しておく。
SCRIPT_PATH="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SCRIPT_PATH")/.."

help() {
  sed -n '2,27p' "$SCRIPT_PATH"
}

ENV="production"
LOCAL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --local) LOCAL=1; shift ;;
    --env) ENV="${2:?--env には production|preview を指定}"; shift 2 ;;
    --env=*) ENV="${1#*=}"; shift ;;
    -h | --help) help; exit 0 ;;
    *) break ;;
  esac
done

DB_NAME="animeishi-db"
# -y: 本番更新の確認は Taskfile 側の prompt: が担う（reports.sh と同じ）。
D1_TARGET=(--remote --env "$ENV" -y)
if [ "$LOCAL" = 1 ]; then
  D1_TARGET=(--local)
elif [ "$ENV" = "preview" ]; then
  DB_NAME="animeishi-db-preview"
elif [ "$ENV" != "production" ]; then
  echo "不明な --env: ${ENV}（production|preview のみ）" >&2
  exit 1
fi

# 本文に引用符や改行を含められるよう、SQL は一時ファイル経由（--file）で実行する。
SQL_TMPFILE="$(mktemp "${TMPDIR:-/tmp}/animeishi-announcements.XXXXXX")"
trap 'rm -f "$SQL_TMPFILE"' EXIT

run_sql_file() {
  printf '%s\n' "$1" >"$SQL_TMPFILE"
  pnpm wrangler d1 execute "$DB_NAME" "${D1_TARGET[@]}" --file="$SQL_TMPFILE"
}

print_rows() {
  sed -n '/^\[/,$p' | node -e '
    const out = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const rows = out[0]?.results ?? [];
    if (rows.length === 0) {
      console.error("（0 件）");
      process.exit(0);
    }
    for (const row of rows) console.log(JSON.stringify(row));
  '
}

sql_literal() {
  local escaped
  escaped="$(printf '%s_' "$1" | sed "s/'/''/g")"
  printf "'%s'" "${escaped%_}"
}

# 空なら NULL、そうでなければ文字列リテラル
sql_nullable() {
  if [ -z "$1" ]; then printf 'NULL'; else sql_literal "$1"; fi
}

require_semver() {
  if [ -n "$2" ] && ! printf '%s' "$2" | grep -Eq '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'; then
    echo "$1 は semver（例 1.2.3）で指定してください: '$2'" >&2
    exit 1
  fi
}

# 日時は Unix 秒に直して渡す。SQLite の unixepoch() は 09:60 のような実在しない時刻を
# エラーにせず NULL にし、終了日時では「期限なし」と区別できなくなるため、ここで弾く。
sql_time() {
  local label="$1" value="$2" seconds
  if [ -z "$value" ]; then printf 'NULL'; return; fi
  if ! printf '%s' "$value" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}([T ][0-9]{2}:[0-9]{2}(:[0-9]{2})?)?(Z|[+-][0-9]{2}:[0-9]{2})?$' \
    || ! seconds="$(ANN_TIME="$value" /usr/bin/python3 -c 'import os
from datetime import datetime, timezone
t = datetime.fromisoformat(os.environ["ANN_TIME"].replace("Z", "+00:00"))
if t.tzinfo is None:
    t = t.replace(tzinfo=timezone.utc)
print(int(t.timestamp()))' 2>/dev/null)"; then
    echo "$label は実在する日時を ISO 8601（例 2026-12-20T09:00:00+09:00）で指定してください: '$value'" >&2
    exit 1
  fi
  printf '%s' "$seconds"
}

cmd="${1:-}"
if [ $# -gt 0 ]; then shift; fi

COLUMNS_SQL="id, platforms, title_ja, title_en, link_url, min_app_version, max_app_version, datetime(starts_at, 'unixepoch') AS starts_at_utc, datetime(ends_at, 'unixepoch') AS ends_at_utc"

case "$cmd" in
  list)
    WHERE="ends_at IS NULL OR ends_at > unixepoch()"
    case "${1:-}" in
      --all) WHERE="1 = 1" ;;
      '') ;;
      *) echo "不明な引数: $1" >&2; exit 1 ;;
    esac
    run_sql_file "SELECT $COLUMNS_SQL FROM announcements WHERE $WHERE ORDER BY starts_at ASC, id ASC;" | print_rows
    ;;

  create)
    : "${ANN_TITLE_JA:?ANN_TITLE_JA（日本語タイトル）は必須です}"
    : "${ANN_BODY_JA:?ANN_BODY_JA（日本語本文）は必須です}"
    PLATFORMS="${ANN_PLATFORMS:-all}"
    case "$PLATFORMS" in
      all | ios | web) ;;
      *) echo "ANN_PLATFORMS は all|ios|web のどれかです: '$PLATFORMS'" >&2; exit 1 ;;
    esac
    LINK="${ANN_LINK_URL:-}"
    case "$LINK" in
      '' | https://*) ;;
      *) echo "ANN_LINK_URL は https:// で始まる URL にしてください: '$LINK'" >&2; exit 1 ;;
    esac
    require_semver ANN_MIN_APP_VERSION "${ANN_MIN_APP_VERSION:-}"
    require_semver ANN_MAX_APP_VERSION "${ANN_MAX_APP_VERSION:-}"
    STARTS="$(sql_time ANN_STARTS_AT "${ANN_STARTS_AT:-}")"
    if [ "$STARTS" = "NULL" ]; then STARTS="unixepoch()"; fi
    ENDS="$(sql_time ANN_ENDS_AT "${ANN_ENDS_AT:-}")"
    run_sql_file "INSERT INTO announcements (title_ja, body_ja, title_en, body_en, link_url, platforms, min_app_version, max_app_version, starts_at, ends_at, created_at) VALUES ($(sql_literal "$ANN_TITLE_JA"), $(sql_literal "$ANN_BODY_JA"), $(sql_nullable "${ANN_TITLE_EN:-}"), $(sql_nullable "${ANN_BODY_EN:-}"), $(sql_nullable "$LINK"), '$PLATFORMS', $(sql_nullable "${ANN_MIN_APP_VERSION:-}"), $(sql_nullable "${ANN_MAX_APP_VERSION:-}"), $STARTS, $ENDS, unixepoch()) RETURNING $COLUMNS_SQL;" | print_rows
    ;;

  end)
    ID="${1:-${ANN_ID:-}}"
    case "$ID" in
      '' | *[!0-9]*) echo "お知らせの id は数値で指定してください（list で確認できます）: '$ID'" >&2; exit 1 ;;
    esac
    run_sql_file "UPDATE announcements SET ends_at = unixepoch() WHERE id = $ID RETURNING $COLUMNS_SQL;" | print_rows
    ;;

  "" | -h | --help | help)
    help
    ;;

  *)
    echo "不明なコマンド: $cmd" >&2
    help >&2
    exit 1
    ;;
esac
