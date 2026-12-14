import type { Context } from "hono";
import type { DrizzleDb } from "@api/db/client";
import { html, joinHtml, raw, type HtmlEscapedString } from "@api/lib/html";
import {
  fetchFollowingRedirects,
  isPublicImageUrl,
  readBodyWithLimit,
} from "@api/lib/http";
import { serveWorkImage, workImageUrl } from "@api/lib/catalog/workImage";
import type { GuestCtaSource } from "@animeishi/observability";
import {
  SEASON_BEST_HASHTAG,
  WATCH_STATE_LABELS,
  tierLabelTextColor,
  type SharedWatchHistorySort,
  type WatchState,
} from "@animeishi/shared";
import { renderSharePage, statsHtml } from "./layout";
import { isKnownImageUrl } from "./repository";
import type { SharedWatchHistory, SharedWorkList } from "./repository";
import type { SharedSeasonBest } from "../season-bests/repository";
import type {
  TierListItem,
  TierListItemWithCharacter,
  TierListItemWithWork,
} from "../tier-lists/repository";

export type TierRow = { key: string; label: string; color: string };

export function parseTiersJson(json: string): TierRow[] {
  const isTierRow = (r: unknown): r is TierRow =>
    typeof r === "object" &&
    r !== null &&
    typeof (r as TierRow).key === "string" &&
    typeof (r as TierRow).label === "string" &&
    typeof (r as TierRow).color === "string";
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed) || !parsed.every(isTierRow)) return [];
    return parsed;
  } catch {
    return [];
  }
}

const IMAGE_PROXY_TIMEOUT_MS = 8000;
const IMAGE_PROXY_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_PROXY_MAX_REDIRECTS = 3;
const IMAGE_CONTENT_TYPE_PATTERN = /^image\//i;

export function buildCanonicalShareUrl(
  publicWebUrl: string | undefined,
  requestUrl: string,
): string {
  const request = new URL(requestUrl);
  if (!publicWebUrl) return request.toString();
  const base = new URL(`${publicWebUrl.replace(/\/+$/, "")}/`);
  return new URL(request.pathname + request.search, base).toString();
}

type ProxyTarget =
  | { kind: "internal_work_image"; url: URL }
  | { kind: "external"; url: URL };

type VerifiedProxyTarget =
  | { kind: "internal_work_image"; url: string }
  | { kind: "known_external"; url: string };

async function resolveProxyTarget(
  c: Context,
  db: DrizzleDb,
  url: string,
  options: {
    bucket?: R2Bucket | undefined;
    malClientId?: string | undefined;
  },
): Promise<
  | { kind: "response"; response: Response }
  | { kind: "target"; target: ProxyTarget }
> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return {
      kind: "response",
      response: c.json({ error: "Invalid URL", code: "invalid_url" }, 400),
    };
  }

  const workImageMatch = /^\/images\/works\/(\d+)$/.exec(target.pathname);
  if (
    options.bucket == null ||
    workImageMatch == null ||
    target.origin !== new URL(c.req.url).origin
  ) {
    return { kind: "target", target: { kind: "external", url: target } };
  }

  const served = await serveWorkImage(
    db,
    options.bucket,
    Number(workImageMatch[1]),
    { malClientId: options.malClientId },
  );
  if (served.status === 200) {
    return { kind: "response", response: served };
  }
  if (served.status !== 302) {
    return {
      kind: "response",
      response: c.json(
        {
          error: "Upstream image not available",
          code: "upstream_image_not_available",
        },
        502,
      ),
    };
  }
  try {
    return {
      kind: "target",
      target: {
        kind: "internal_work_image",
        url: new URL(served.headers.get("location") ?? ""),
      },
    };
  } catch {
    return {
      kind: "response",
      response: c.json(
        {
          error: "Upstream image not available",
          code: "upstream_image_not_available",
        },
        502,
      ),
    };
  }
}

async function verifyProxyTarget(
  c: Context,
  db: DrizzleDb,
  target: ProxyTarget,
): Promise<
  | { kind: "response"; response: Response }
  | { kind: "verified"; target: VerifiedProxyTarget }
> {
  if (target.url.protocol !== "https:") {
    return {
      kind: "response",
      response: c.json(
        { error: "Only https URLs are allowed", code: "https_url_required" },
        400,
      ),
    };
  }
  const urlString = target.url.toString();
  if (!isPublicImageUrl(urlString)) {
    return {
      kind: "response",
      response: c.json(
        {
          error: "Only public https URLs are allowed",
          code: "public_https_url_required",
        },
        400,
      ),
    };
  }
  switch (target.kind) {
    case "internal_work_image":
      return {
        kind: "verified",
        target: { kind: "internal_work_image", url: urlString },
      };
    case "external":
      if (!(await isKnownImageUrl(db, urlString))) {
        return {
          kind: "response",
          response: c.json(
            {
              error: "Image URL is not a known image",
              code: "unknown_image_url",
            },
            403,
          ),
        };
      }
      return {
        kind: "verified",
        target: { kind: "known_external", url: urlString },
      };
  }
}

function isAllowedRedirect(
  db: DrizzleDb,
  verified: VerifiedProxyTarget,
): (location: string) => Promise<boolean> {
  return async (location) => {
    if (!isPublicImageUrl(location)) return false;
    switch (verified.kind) {
      case "internal_work_image":
        return true;
      case "known_external":
        return isKnownImageUrl(db, location);
    }
  };
}

export async function proxyImage(
  c: Context,
  db: DrizzleDb,
  url: string,
  options: {
    bucket?: R2Bucket | undefined;
    malClientId?: string | undefined;
  } = {},
) {
  const resolved = await resolveProxyTarget(c, db, url, options);
  if (resolved.kind === "response") return resolved.response;

  const verification = await verifyProxyTarget(c, db, resolved.target);
  if (verification.kind === "response") return verification.response;

  const followed = await fetchFollowingRedirects(verification.target.url, {
    timeoutMs: IMAGE_PROXY_TIMEOUT_MS,
    maxRedirects: IMAGE_PROXY_MAX_REDIRECTS,
    isAllowed: isAllowedRedirect(db, verification.target),
  });
  if (followed.kind === "failed") {
    const message = {
      fetch_error: "Failed to fetch image",
      missing_location: "Upstream image not available",
      blocked: "Redirect target is not allowed",
      too_many_redirects: "Too many redirects",
    }[followed.reason];
    return c.json(
      { error: message, code: "upstream_image_not_available" },
      502,
    );
  }
  const upstream = followed.response;
  if (!upstream.ok) {
    return c.json(
      {
        error: "Upstream image not available",
        code: "upstream_image_not_available",
      },
      502,
    );
  }

  const contentType = upstream.headers.get("content-type") ?? "";
  if (
    !IMAGE_CONTENT_TYPE_PATTERN.test(contentType) ||
    /svg/i.test(contentType)
  ) {
    return c.json(
      {
        error: "Upstream response is not an image",
        code: "upstream_not_image",
      },
      502,
    );
  }

  const declaredLength = Number(upstream.headers.get("content-length") ?? 0);
  if (declaredLength > IMAGE_PROXY_MAX_BYTES) {
    return c.json({ error: "Image too large", code: "image_too_large" }, 502);
  }
  const read = await readBodyWithLimit(upstream.body, IMAGE_PROXY_MAX_BYTES);
  if (!read.ok) {
    return c.json(
      read.tooLarge
        ? { error: "Image too large", code: "image_too_large" }
        : {
            error: "Failed to fetch image",
            code: "upstream_image_not_available",
          },
      502,
    );
  }

  return new Response(read.data, {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

function isSafeImageUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export const WORK_IMAGE_ONERROR =
  "var a=[];try{a=JSON.parse(this.dataset.fallback||'[]')}catch(e){}var u=a.shift();if(u){this.dataset.fallback=JSON.stringify(a);this.src=u}else{this.remove()}";

export const REMOVE_IMAGE_ONERROR = "this.remove()";

export function workImageHtml(
  item: {
    annictWorkId: number;
    resolvedImageUrl: string | null;
    imageUrl: string | null;
  },
  requestUrl: string,
): HtmlEscapedString {
  const candidates = [
    ...new Set(
      [
        workImageUrl(requestUrl, item.annictWorkId),
        item.resolvedImageUrl,
        item.imageUrl,
      ].filter((u): u is string => !!u && isSafeImageUrl(u)),
    ),
  ];
  const [src, ...fallbacks] = candidates;
  if (!src) return html``;
  // onerror のハンドラ本文は CSP ハッシュ（SHARE_INLINE_HANDLER_HASHES）と
  // バイト単位で一致させる必要があるため raw() で埋め、エスケープさせない。
  const fallbackAttr =
    fallbacks.length > 0
      ? html` data-fallback="${JSON.stringify(fallbacks)}" onerror="${raw(WORK_IMAGE_ONERROR)}"`
      : html` onerror="${raw(REMOVE_IMAGE_ONERROR)}"`;
  return html`<img class="work-image" src="${src}"${fallbackAttr} alt="" loading="lazy" />`;
}

function posterHtml(
  item: Parameters<typeof workImageHtml>[0],
  requestUrl: string,
): HtmlEscapedString {
  return html`<div class="poster">${workImageHtml(item, requestUrl)}</div>`;
}

function pickWorkOgImage(
  items: Parameters<typeof workImageHtml>[0][],
  requestUrl: string,
): string | undefined {
  const candidates = items
    .flatMap((item) => [
      workImageUrl(requestUrl, item.annictWorkId),
      item.resolvedImageUrl,
      item.imageUrl,
    ])
    .filter((u): u is string => !!u && isSafeImageUrl(u));
  return candidates.find((u) => /^https:/i.test(u.trim())) ?? candidates[0];
}

const TIER_BOARD_CSS = `
    .board { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; box-shadow: var(--shadow); }
    .tier-row { display: flex; align-items: stretch; border-bottom: 1px solid var(--border); }
    .tier-row:last-child { border-bottom: 0; }
    .tier-label { display: flex; align-items: center; justify-content: center; width: 76px; flex-shrink: 0; padding: 8px;
      font-weight: 800; font-size: 1.1rem; text-align: center; overflow-wrap: anywhere; }
    .tier-items { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 10px; padding: 10px; flex: 1; min-height: 88px; min-width: 0; }
    .card { width: 84px; }
    .poster { width: 100%; aspect-ratio: 3 / 4; border-radius: 8px; overflow: hidden; background: var(--poster-fallback); }
    .poster img { width: 100%; height: 100%; object-fit: cover; }
    .card-title { display: -webkit-box; margin-top: 4px; font-size: 0.72rem; line-height: 1.3; color: var(--text-secondary);
      overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
    @media (max-width: 480px) {
      .tier-label { width: 56px; font-size: 1rem; }
      .tier-items { gap: 8px; padding: 8px; }
      .card { width: 68px; }
    }
`;

const TIER_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const TIER_FALLBACK_COLOR = "#e2e8f0";

function tierLabelHtml(tier: TierRow): HtmlEscapedString {
  const color = TIER_COLOR_PATTERN.test(tier.color.trim())
    ? tier.color.trim()
    : TIER_FALLBACK_COLOR;
  return html`<div class="tier-label" style="background-color: ${color}; color: ${tierLabelTextColor(color)}">${tier.label}</div>`;
}

type SharedTierListPageInputBase = {
  title: string;
  description: string | null;
  tiersJson: string;
  ownerUsername: string;
};

export type SharedTierListPageInput =
  | (SharedTierListPageInputBase & {
      kind: "season";
      season: string;
      items: TierListItemWithWork[];
    })
  | (SharedTierListPageInputBase & {
      kind: "custom";
      items: TierListItemWithWork[];
    })
  | (SharedTierListPageInputBase & {
      kind: "character";
      workTitle: string;
      items: TierListItemWithCharacter[];
    });

export function sharedTierListCtaSource(
  kind: SharedTierListPageInput["kind"],
): GuestCtaSource {
  switch (kind) {
    case "season":
      return "share_tier_list";
    case "custom":
      return "share_custom_tier_list";
    case "character":
      return "share_character_tier_list";
  }
}

function tierListItemHtml(
  item: TierListItem,
  requestUrl: string,
): HtmlEscapedString {
  if (item.kind === "work") {
    return html`<div class="card">
        ${posterHtml(item, requestUrl)}
        <span class="card-title">${item.title}</span>
      </div>`;
  }
  return html`<div class="card">
        <div class="poster">${characterImageHtml(item)}</div>
        <span class="card-title">${item.name}</span>
      </div>`;
}

function pickCharacterOgImage(
  items: TierListItemWithCharacter[],
): string | undefined {
  return items
    .map((item) => item.imageUrl)
    .find((u): u is string => !!u && isSafeImageUrl(u) && /^https:/i.test(u));
}

export function buildSharedTierListHtml(
  list: SharedTierListPageInput,
  requestUrl: string,
  canonicalUrl: string,
): string {
  const tiers = parseTiersJson(list.tiersJson);
  const itemsByTier = new Map<string, TierListItem[]>();
  for (const item of list.items) {
    const arr = itemsByTier.get(item.tierKey) ?? [];
    arr.push(item);
    itemsByTier.set(item.tierKey, arr);
  }
  const placedCount = tiers.reduce(
    (sum, tier) => sum + (itemsByTier.get(tier.key)?.length ?? 0),
    0,
  );

  const rowsHtml = joinHtml(
    tiers.map((tier) => {
      const itemsHtml = (itemsByTier.get(tier.key) ?? []).map((item) =>
        tierListItemHtml(item, requestUrl),
      );
      return html`<div class="tier-row">
      ${tierLabelHtml(tier)}
      <div class="tier-items">${itemsHtml}</div>
    </div>`;
    }),
    "\n    ",
  );

  const ownerLine =
    list.kind === "season"
      ? `${list.ownerUsername} の Tier 表（${list.season}）`
      : list.kind === "character"
        ? `${list.ownerUsername} の${list.workTitle} キャラクター Tier 表`
        : `${list.ownerUsername} の Tier 表`;

  return renderSharePage({
    title: `${list.title} - Animeishi`,
    metaDescription:
      list.kind === "character"
        ? ownerLine
        : `${list.ownerUsername} のアニメ Tier 表`,
    canonicalUrl,
    ogImage:
      list.kind === "character"
        ? pickCharacterOgImage(list.items)
        : pickWorkOgImage(list.items, requestUrl),
    kind: list.kind === "character" ? "キャラクター Tier 表" : "Tier 表",
    heading: list.title,
    ownerLine,
    description: list.description,
    statsHtml: statsHtml([
      {
        label: list.kind === "character" ? "キャラクター" : "作品",
        value: placedCount,
      },
    ]),
    bodyHtml:
      tiers.length > 0
        ? html`<div class="board">
    ${rowsHtml}
  </div>`
        : html`<p class="empty">Tier 表はまだありません。</p>`,
    pageCss: raw(TIER_BOARD_CSS),
    width: "wide",
    guestCta: {
      source: sharedTierListCtaSource(list.kind),
      label: TIER_LIST_CTA_LABEL,
    },
  });
}

const TIER_LIST_CTA_LABEL = "あなたも Tier 表を作る";

export function buildSharedWorkListHtml(
  list: SharedWorkList,
  requestUrl: string,
  canonicalUrl: string,
): string {
  const itemsHtml = joinHtml(
    list.items.map((item) => {
      const rank = item.position + 1;
      const season =
        item.seasonName || item.seasonYear !== null
          ? html`<span class="work-meta">${sharedWatchSeasonLabel(item)}</span>`
          : "";
      return html`<li class="rank-item">
      <span class="rank${rank <= 3 ? ` rank-${rank}` : ""}">${rank}</span>
      ${posterHtml(item, requestUrl)}
      <div class="rank-body">
        <span class="work-title">${item.title}</span>
        ${season}
      </div>
    </li>`;
    }),
    "\n    ",
  );

  return renderSharePage({
    title: `${list.title} - Animeishi`,
    metaDescription: `${list.ownerUsername} の作品リスト`,
    canonicalUrl,
    ogImage: pickWorkOgImage(list.items, requestUrl),
    kind: "作品リスト",
    guestCta: { source: "share_work_list", label: "あなたも作品リストを作る" },
    heading: list.title,
    ownerLine: `${list.ownerUsername} の作品リスト`,
    description: list.description,
    statsHtml: statsHtml([{ label: "作品", value: list.items.length }]),
    bodyHtml:
      list.items.length > 0
        ? html`<ol class="ranking">
    ${itemsHtml}
  </ol>`
        : html`<p class="empty">作品はまだありません。</p>`,
    pageCss: raw(`
    .ranking { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .rank-item { display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 10px; background: var(--surface);
      border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow); }
    .rank { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 32px; height: 32px;
      border-radius: 999px; background: var(--surface-muted); color: var(--text-secondary); font-weight: 800; font-size: 0.9rem; }
    .rank-1 { background: #f59e0b; color: #ffffff; }
    .rank-2 { background: #94a3b8; color: #ffffff; }
    .rank-3 { background: #b45309; color: #ffffff; }
    .poster { flex-shrink: 0; width: 52px; aspect-ratio: 3 / 4; border-radius: 8px; overflow: hidden; background: var(--poster-fallback); }
    .poster img { width: 100%; height: 100%; object-fit: cover; }
    .rank-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .work-title { font-weight: 600; overflow-wrap: anywhere; }
    .work-meta { color: var(--text-muted); font-size: 0.8rem; }
`),
  });
}

export function workListNotFoundHtml(): string {
  return notFoundPage("作品リスト");
}

function characterImageHtml(
  item: TierListItemWithCharacter,
): HtmlEscapedString {
  const src = item.imageUrl;
  if (!src || !isSafeImageUrl(src)) return html``;
  return html`<img class="character-image" src="${src}" alt="" loading="lazy" onerror="${raw(REMOVE_IMAGE_ONERROR)}" />`;
}

export function notFoundHtml(): string {
  return notFoundPage("Tier 表");
}

function notFoundPage(kind: string): string {
  const heading = `${kind}が見つかりません`;
  return renderSharePage({
    title: `${heading} - Animeishi`,
    kind,
    heading,
    bodyHtml: html`<p class="empty">この共有リンクは無効になったか、存在しません。</p>`,
  });
}

function watchStateLabel(state: string): string {
  return WATCH_STATE_LABELS[state as WatchState] ?? state;
}

const SEASON_JA: Record<string, string> = {
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
};

function sharedWatchSeasonLabel(entry: {
  seasonName: string | null;
  seasonYear: number | null;
}): string {
  const match = /^(\d{4})-(\w+)$/.exec(entry.seasonName ?? "");
  const ja = match?.[2] ? SEASON_JA[match[2]] : undefined;
  if (match && ja) return `${match[1]}年${ja}`;
  if (entry.seasonName) return entry.seasonName;
  return entry.seasonYear !== null ? String(entry.seasonYear) : "-";
}

function sharedWatchDateLabel(updatedAt: Date): string {
  return new Date(updatedAt.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function escapeMarkdownCell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

export function buildSharedWatchHistoryMarkdown(
  fullHistory: SharedWatchHistory,
  view: WatchHistoryView = { sort: "updated", state: null },
): string {
  const history = applyWatchHistoryView(fullHistory, view);
  const lines = [
    `# ${history.ownerUsername} の視聴履歴`,
    "",
    ...(view.state
      ? [
          `視聴状態「${watchStateLabel(view.state)}」で絞り込み（全 ${fullHistory.items.length} 件中 ${history.items.length} 件）`,
          "",
        ]
      : []),
    "| 作品名 | シーズン | 視聴状態 | 最終更新日 |",
    "| --- | --- | --- | --- |",
    ...history.items.map(
      (item) =>
        `| ${escapeMarkdownCell(item.title)} | ${escapeMarkdownCell(sharedWatchSeasonLabel(item))} | ${watchStateLabel(item.state)} | ${sharedWatchDateLabel(item.updatedAt)} |`,
    ),
  ];
  if (history.items.length === 0) {
    lines.push(
      "| | | | |",
      "",
      fullHistory.items.length === 0
        ? "視聴履歴はありません。"
        : "条件に合う作品はありません。",
    );
  }
  return `${lines.join("\n")}\n`;
}

const WATCH_STATE_ORDER = [
  "WATCHING",
  "WATCHED",
  "WANNA_WATCH",
  "ON_HOLD",
  "STOP_WATCHING",
] as const;
type SharedWatchState = (typeof WATCH_STATE_ORDER)[number];

const WATCH_HISTORY_SORTS = {
  updated: "更新順",
  added_desc: "追加が新しい順",
  added_asc: "追加が古い順",
  year_desc: "放送年が新しい順",
  year_asc: "放送年が古い順",
} as const satisfies Record<SharedWatchHistorySort, string>;
type WatchHistorySort = SharedWatchHistorySort;

export type WatchHistoryView = {
  sort: WatchHistorySort;
  state: SharedWatchState | null;
};

export function parseWatchHistoryView(query: {
  sort?: string | undefined;
  state?: string | undefined;
}): WatchHistoryView {
  const sort =
    query.sort && Object.hasOwn(WATCH_HISTORY_SORTS, query.sort)
      ? (query.sort as WatchHistorySort)
      : "updated";
  const state = WATCH_STATE_ORDER.find((s) => s === query.state) ?? null;
  return { sort, state };
}

const SEASON_ORDER: Record<string, number> = {
  winter: 0,
  spring: 1,
  summer: 2,
  autumn: 3,
  fall: 3,
};

function seasonSortKey(entry: {
  seasonName: string | null;
  seasonYear: number | null;
}): { year: number | null; season: number | null } {
  const match = /^(?:(\d{4})-)?(\w+)$/.exec(entry.seasonName ?? "");
  const year = entry.seasonYear ?? (match?.[1] ? Number(match[1]) : null);
  const season = match?.[2]
    ? (SEASON_ORDER[match[2].toLowerCase()] ?? null)
    : null;
  return { year, season };
}

function compareSeason(
  a: { seasonName: string | null; seasonYear: number | null },
  b: { seasonName: string | null; seasonYear: number | null },
  direction: 1 | -1,
): number {
  const ka = seasonSortKey(a);
  const kb = seasonSortKey(b);
  if (ka.year !== kb.year) {
    if (ka.year === null) return 1;
    if (kb.year === null) return -1;
    return (ka.year - kb.year) * direction;
  }
  if (ka.year === null) return 0;
  if (ka.season === kb.season) return 0;
  if (ka.season === null) return 1;
  if (kb.season === null) return -1;
  return (ka.season - kb.season) * direction;
}

export function applyWatchHistoryView(
  history: SharedWatchHistory,
  view: WatchHistoryView,
): SharedWatchHistory {
  const filtered = view.state
    ? history.items.filter((item) => item.state === view.state)
    : [...history.items];
  if (view.sort === "added_desc" || view.sort === "added_asc") {
    const direction = view.sort === "added_desc" ? -1 : 1;
    filtered.sort((a, b) => (a.entryId - b.entryId) * direction);
  } else if (view.sort === "year_desc" || view.sort === "year_asc") {
    const direction = view.sort === "year_desc" ? -1 : 1;
    filtered.sort((a, b) => compareSeason(a, b, direction));
  }
  return { ...history, items: filtered };
}

function watchHistoryViewHref(view: WatchHistoryView): string {
  const params = new URLSearchParams();
  if (view.state) params.set("state", view.state);
  if (view.sort !== "updated") params.set("sort", view.sort);
  return `?${params.toString()}`;
}

function chipHtml(
  label: string,
  href: string,
  current: boolean,
  count?: number,
): HtmlEscapedString {
  return html`<a class="chip" href="${href}"${current ? html` aria-current="page"` : ""}>${label}${count !== undefined ? html` <span class="chip-count">${count}</span>` : ""}</a>`;
}

const STATE_CLASS: Record<string, string> = {
  WATCHING: "state-watching",
  WATCHED: "state-watched",
  WANNA_WATCH: "state-wanna",
  ON_HOLD: "state-hold",
  STOP_WATCHING: "state-stop",
};

export function buildSharedWatchHistoryHtml(
  history: SharedWatchHistory,
  requestUrl: string,
  canonicalUrl: string,
  view: WatchHistoryView = { sort: "updated", state: null },
): string {
  const visible = applyWatchHistoryView(history, view).items;

  const counts = new Map<string, number>();
  for (const item of history.items) {
    counts.set(item.state, (counts.get(item.state) ?? 0) + 1);
  }

  const stateChips = [
    chipHtml(
      "すべて",
      watchHistoryViewHref({ ...view, state: null }),
      view.state === null,
      history.items.length,
    ),
    ...WATCH_STATE_ORDER.map((state) =>
      chipHtml(
        watchStateLabel(state),
        watchHistoryViewHref({ ...view, state }),
        view.state === state,
        counts.get(state) ?? 0,
      ),
    ),
  ];
  const sortChips = (
    Object.keys(WATCH_HISTORY_SORTS) as WatchHistorySort[]
  ).map((sort) =>
    chipHtml(
      WATCH_HISTORY_SORTS[sort],
      watchHistoryViewHref({ ...view, sort }),
      view.sort === sort,
    ),
  );

  const rowsHtml = joinHtml(
    visible.map(
      (item) => html`<tr>
      <td class="cell-work">${posterHtml(item, requestUrl)}<span class="work-title">${item.title}</span></td>
      <td class="cell-meta">${sharedWatchSeasonLabel(item)}</td>
      <td><span class="state ${STATE_CLASS[item.state] ?? ""}">${watchStateLabel(item.state)}</span></td>
      <td class="cell-meta">${sharedWatchDateLabel(item.updatedAt)}</td>
    </tr>`,
    ),
    "\n    ",
  );

  const emptyMessage =
    history.items.length === 0
      ? "視聴履歴はありません。"
      : "条件に合う作品はありません。";

  return renderSharePage({
    title: `${history.ownerUsername} の視聴履歴 - Animeishi`,
    metaDescription: `${history.ownerUsername} のアニメ視聴履歴`,
    canonicalUrl,
    ogImage: history.items
      .flatMap((item) => [item.resolvedImageUrl, item.imageUrl])
      .find(
        (u): u is string =>
          !!u && isSafeImageUrl(u) && /^https:/i.test(u.trim()),
      ),
    kind: "視聴履歴",
    guestCta: {
      source: "share_watch_history",
      label: "あなたも視聴履歴を記録する",
    },
    heading: `${history.ownerUsername} の視聴履歴`,
    ownerLine: "Animeishi で共有された視聴履歴",
    statsHtml: statsHtml([
      { label: "作品", value: history.items.length },
      { label: "視聴済", value: counts.get("WATCHED") ?? 0 },
      { label: "視聴中", value: counts.get("WATCHING") ?? 0 },
    ]),
    bodyHtml: html`<nav class="controls" aria-label="絞り込みと並び替え">
    <div class="control-group"><span class="control-label">ステータス</span><div class="chips">${stateChips}</div></div>
    <div class="control-group"><span class="control-label">並び順</span><div class="chips">${sortChips}</div></div>
  </nav>
  <p class="result-count">${visible.length} 件</p>
  <table>
    <thead>
      <tr><th>作品名</th><th>シーズン</th><th>視聴状態</th><th>最終更新日</th></tr>
    </thead>
    <tbody>
    ${rowsHtml}
    </tbody>
  </table>
  ${visible.length === 0 ? html`<p class="empty">${emptyMessage}</p>` : ""}`,
    pageCss: raw(`
    .controls { display: flex; flex-direction: column; gap: 10px; padding: 14px; background: var(--surface);
      border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow); }
    .control-group { display: flex; align-items: baseline; gap: 10px; }
    .control-label { flex-shrink: 0; width: 5.5em; color: var(--text-muted); font-size: 0.75rem; font-weight: 600; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 12px; border-radius: 999px;
      border: 1px solid var(--border); background: var(--surface-muted); color: var(--text-secondary);
      font-size: 0.8rem; font-weight: 600; text-decoration: none; white-space: nowrap; }
    .chip:hover { border-color: var(--primary-border); }
    .chip[aria-current] { background: var(--primary); border-color: var(--primary); color: #ffffff; }
    .chip-count { font-weight: 500; opacity: 0.75; font-size: 0.72rem; }
    .result-count { margin: 16px 2px 8px; color: var(--text-muted); font-size: 0.8rem; }
    @media (max-width: 480px) {
      .control-group { flex-direction: column; gap: 6px; }
    }
    table { display: block; width: 100%; border-collapse: collapse; }
    thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; }
    tbody { display: flex; flex-direction: column; gap: 8px; }
    tr { display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; row-gap: 6px; padding: 10px 14px 10px 10px;
      border-radius: 14px; background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); }
    td { padding: 0; }
    .cell-work { flex: 1 1 240px; display: flex; align-items: center; gap: 12px; min-width: 0; }
    .poster { flex-shrink: 0; width: 48px; aspect-ratio: 3 / 4; border-radius: 8px; overflow: hidden; background: var(--poster-fallback); }
    .poster img { width: 100%; height: 100%; object-fit: cover; }
    .work-title { font-weight: 600; overflow-wrap: anywhere; }
    .cell-meta { color: var(--text-muted); font-size: 0.8rem; white-space: nowrap; }
    .state { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; white-space: nowrap;
      background: var(--primary-soft); color: var(--primary-text); }
    .state-watching { background: #dbeafe; color: #1d4ed8; }
    .state-watched { background: #dcfce7; color: #15803d; }
    .state-hold { background: #fef3c7; color: #b45309; }
    .state-stop { background: #f1f5f9; color: #475569; }
    @media (prefers-color-scheme: dark) {
      .state-watching { background: #1e3a8a; color: #bfdbfe; }
      .state-watched { background: #14532d; color: #bbf7d0; }
      .state-hold { background: #78350f; color: #fde68a; }
      .state-stop { background: #334155; color: #cbd5e1; }
    }
`),
  });
}

export function watchHistoryNotFoundHtml(): string {
  return notFoundPage("視聴履歴");
}

function seasonBestSeasonLabel(season: string): string {
  return sharedWatchSeasonLabel({ seasonName: season, seasonYear: null });
}

export function buildSharedSeasonBestHtml(
  best: SharedSeasonBest,
  requestUrl: string,
  canonicalUrl: string,
): string {
  const seasonLabel = seasonBestSeasonLabel(best.season);
  const heading = `${seasonLabel}アニメ マイベスト`;
  const itemsHtml = joinHtml(
    best.items.map(
      (item, index) => html`<li class="best-item">
      <span class="rank rank-${index + 1}">${index + 1}</span>
      ${posterHtml(item, requestUrl)}
      <span class="work-title">${item.title}</span>
    </li>`,
    ),
    "\n    ",
  );

  return renderSharePage({
    title: `${best.ownerUsername} の${heading} - Animeishi`,
    metaDescription: `${best.ownerUsername} が選んだ${seasonLabel}アニメのベスト ${best.items.length} 本 ${SEASON_BEST_HASHTAG}`,
    canonicalUrl,
    ogImage: pickWorkOgImage(best.items, requestUrl),
    kind: "今期のマイベスト",
    guestCta: {
      source: "share_season_best",
      label: "あなたも今期のベストを選ぶ",
    },
    heading,
    ownerLine: `${best.ownerUsername} が選んだ ${SEASON_BEST_HASHTAG}`,
    bodyHtml:
      best.items.length > 0
        ? html`<ol class="best-list">
    ${itemsHtml}
  </ol>`
        : html`<p class="empty">作品はまだありません。</p>`,
    pageCss: raw(`
    .best-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .best-item { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 10px; background: var(--surface);
      border: 1px solid var(--border); border-radius: 14px; box-shadow: var(--shadow); }
    .rank { position: absolute; top: 4px; left: 4px; z-index: 1; display: flex; align-items: center; justify-content: center;
      width: 32px; height: 32px; border-radius: 999px; color: #ffffff; font-weight: 800; }
    .rank-1 { background: #f59e0b; }
    .rank-2 { background: #94a3b8; }
    .rank-3 { background: #b45309; }
    .poster { width: 100%; aspect-ratio: 3 / 4; border-radius: 10px; overflow: hidden; background: var(--poster-fallback); }
    .poster img { width: 100%; height: 100%; object-fit: cover; }
    .work-title { font-weight: 700; font-size: 0.9rem; line-height: 1.35; overflow-wrap: anywhere; }
`),
  });
}

export function seasonBestNotFoundHtml(): string {
  return notFoundPage("今期のマイベスト");
}
