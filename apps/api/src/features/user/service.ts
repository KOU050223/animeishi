import { escapeHtml } from "@api/lib/html";
import { workImageUrl } from "@api/lib/catalog/workImage";
import type { NowWatching, UserWatchSummary } from "./repository";

export function nowWatchingResponse(
  nowWatching: NowWatching,
  requestUrl: string,
) {
  return {
    annictWorkId: nowWatching.annictWorkId,
    annictEpisodeId: nowWatching.annictEpisodeId,
    title: nowWatching.title,
    titleEn: nowWatching.titleEn,
    seasonName: nowWatching.seasonName,
    seasonYear: nowWatching.seasonYear,
    hostedImageUrl: workImageUrl(requestUrl, nowWatching.annictWorkId),
    recordedAt: nowWatching.recordedAt.toISOString(),
  };
}

function formatSnapshotDate(d: Date): string {
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${jst.getUTCFullYear()}/${jst.getUTCMonth() + 1}/${jst.getUTCDate()}`;
}

function buildWatchSummaryText(summary: UserWatchSummary): string {
  const parts = [
    summary.watchedCount > 0 ? `視聴済み${summary.watchedCount}作品` : "",
    summary.watchingCount > 0 ? `視聴中${summary.watchingCount}作品` : "",
    summary.wannaWatchCount > 0 ? `見たい${summary.wannaWatchCount}作品` : "",
    summary.favoriteCount > 0 ? `推し${summary.favoriteCount}作品` : "",
  ].filter(Boolean);
  if (parts.length === 0) return "";
  const synced = summary.syncedAt
    ? `（${formatSnapshotDate(summary.syncedAt)}時点）`
    : "";
  return `${parts.join("・")}${synced}`;
}

export function buildWebProfileUrl(
  publicWebUrl: string | undefined,
  requestUrl: string,
  userId: string,
  handle?: string | null,
): string {
  const base = (publicWebUrl ?? new URL(requestUrl).origin).replace(/\/+$/, "");
  if (handle) return `${base}/${encodeURIComponent(handle)}`;
  return `${base}/user/${encodeURIComponent(userId)}`;
}

export function buildOgpHtml(
  profile: {
    id: string;
    username: string;
    bio: string | null;
    favoriteQuote: string | null;
    profileImageUrl: string | null;
  },
  genres: string[],
  watchSummary: UserWatchSummary,
  webProfileUrl: string,
  meishiSnapshotUrl: string | null,
): string {
  const title = `${escapeHtml(profile.username)} - Animeishi`;
  const summaryText = buildWatchSummaryText(watchSummary);
  const baseDescription = profile.bio
    ? escapeHtml(profile.bio)
    : `${escapeHtml(profile.username)} のアニメプロフィール`;
  const description = summaryText
    ? `${summaryText} / ${baseDescription}`
    : baseDescription;
  const ogImage = meishiSnapshotUrl
    ? escapeHtml(meishiSnapshotUrl)
    : profile.profileImageUrl
      ? escapeHtml(profile.profileImageUrl)
      : "";
  const image = profile.profileImageUrl
    ? escapeHtml(profile.profileImageUrl)
    : "";
  const genreText =
    genres.length > 0 ? escapeHtml(genres.join("・")) : "未設定";
  const quoteText = profile.favoriteQuote
    ? escapeHtml(profile.favoriteQuote)
    : "";

  const statItems = (
    [
      ["視聴済み", watchSummary.watchedCount],
      ["視聴中", watchSummary.watchingCount],
      ["見たい", watchSummary.wannaWatchCount],
      ["推し", watchSummary.favoriteCount],
    ] as const
  ).filter(([, n]) => n > 0);
  const statsHtml =
    statItems.length > 0
      ? `<div class="stats">${statItems
          .map(
            ([label, n]) =>
              `<div class="stat"><span class="stat-num">${n}</span><span class="stat-label">${label}</span></div>`,
          )
          .join("")}</div>`
      : "";
  const favoriteTitlesHtml =
    watchSummary.favoriteTitles.length > 0
      ? `<p class="favorite-works">推し: ${watchSummary.favoriteTitles
          .map((t) => escapeHtml(t))
          .join(" / ")}</p>`
      : "";
  const snapshotNoteHtml =
    watchSummary.syncedAt && (statItems.length > 0 || favoriteTitlesHtml !== "")
      ? `<p class="snapshot-note">視聴データは ${formatSnapshotDate(watchSummary.syncedAt)} 時点のスナップショットです</p>`
      : "";

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:type" content="profile" />
  <meta property="og:site_name" content="Animeishi" />
  <meta property="og:locale" content="ja_JP" />
  <meta property="og:url" content="${escapeHtml(webProfileUrl)}" />
  <link rel="canonical" href="${escapeHtml(webProfileUrl)}" />
  <link rel="icon" href="${escapeHtml(new URL(webProfileUrl).origin)}/favicon.ico" />
  ${ogImage ? `<meta property="og:image" content="${ogImage}" />` : ""}
  <meta name="twitter:card" content="${meishiSnapshotUrl ? "summary_large_image" : "summary"}" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${description}" />
  ${ogImage ? `<meta name="twitter:image" content="${ogImage}" />` : ""}
  <style>
    body { font-family: sans-serif; max-width: 600px; margin: 40px auto; padding: 0 16px; color: #1a1a1a; }
    .avatar { width: 80px; height: 80px; border-radius: 50%; object-fit: cover; }
    .username { font-size: 1.5rem; font-weight: bold; margin: 16px 0 4px; }
    .bio { color: #555; margin: 8px 0; }
    .quote { border-left: 3px solid #e0a; padding-left: 12px; color: #777; margin: 12px 0; font-style: italic; }
    .stats { display: flex; gap: 16px; margin-top: 16px; }
    .stat { text-align: center; }
    .stat-num { display: block; font-size: 1.25rem; font-weight: bold; }
    .stat-label { font-size: 0.75rem; color: #777; }
    .favorite-works { margin-top: 12px; font-size: 0.9rem; color: #555; }
    .snapshot-note { margin-top: 16px; font-size: 0.75rem; color: #999; }
    .genres { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    .genre { background: #f0f0f0; border-radius: 12px; padding: 2px 10px; font-size: 0.85rem; }
    .app-link { display: inline-block; margin-top: 24px; padding: 10px 20px; background: #7c3aed; color: #fff; border-radius: 8px; text-decoration: none; }
    .web-link { margin-top: 12px; font-size: 0.9rem; color: #666; }
    .web-link a { color: #7c3aed; }
  </style>
</head>
<body>
  ${image ? `<img class="avatar" src="${image}" alt="${escapeHtml(profile.username)}" />` : ""}
  <div class="username">${escapeHtml(profile.username)}</div>
  ${profile.bio ? `<p class="bio">${escapeHtml(profile.bio)}</p>` : ""}
  ${quoteText ? `<blockquote class="quote">${quoteText}</blockquote>` : ""}
  ${statsHtml}
  ${favoriteTitlesHtml}
  ${snapshotNoteHtml}
  <div class="genres">
    ${genres.map((g) => `<span class="genre">${escapeHtml(g)}</span>`).join("")}
    ${genres.length === 0 ? `<span class="genre">${genreText}</span>` : ""}
  </div>
  <a class="app-link" href="animeishi://user/${escapeHtml(profile.id)}">アプリで見る</a>
  <p class="web-link">アプリをお持ちでない方は <a href="${escapeHtml(webProfileUrl)}">Web 版で見る</a></p>
</body>
</html>`;
}

export function notFoundHtml(): string {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>ユーザーが見つかりません - Animeishi</title>
</head>
<body>
  <h1>ユーザーが見つかりません</h1>
  <p>このプロフィールは存在しないか、非公開に設定されています。</p>
</body>
</html>`;
}
