import { type Context, Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";

const shareValidationHook = (
  result: { success: boolean },
  c: Context,
): Response | undefined => {
  if (!result.success) {
    return c.json({ error: "Invalid request", code: "invalid_request" }, 400);
  }
  return undefined;
};
import { createDb } from "@api/db/client";
import type { Env } from "@api/db/client";
import {
  getSharedTierList,
  getSharedWatchHistory,
  getSharedWorkList,
} from "./repository";
import { shareTokenParamSchema } from "./schema";
import { getSharedSeasonBest } from "../season-bests/repository";
import {
  applyWatchHistoryView,
  buildCanonicalShareUrl,
  buildSharedSeasonBestHtml,
  buildSharedTierListHtml,
  buildSharedWatchHistoryHtml,
  buildSharedWatchHistoryMarkdown,
  buildSharedWorkListHtml,
  notFoundHtml,
  parseTiersJson,
  parseWatchHistoryView,
  proxyImage,
  seasonBestNotFoundHtml,
  sharedTierListCtaSource,
  watchHistoryNotFoundHtml,
  workListNotFoundHtml,
} from "./service";
import type { SharedTierListPageInput } from "./service";
import { workImageUrl } from "@api/lib/catalog/workImage";
import type {
  TierListItemWithCharacter,
  TierListItemWithWork,
} from "../tier-lists/repository";
import type { GuestCtaSource } from "@animeishi/observability";
import type { SharedWatchHistoryJson } from "@animeishi/shared";

function logGuestCtaView(source: GuestCtaSource): void {
  console.log(
    JSON.stringify({ level: "info", event: "guest_cta_view", source }),
  );
}

type ShareBindings = {
  Bindings: Env & { DB: D1Database } & {
    PUBLIC_WEB_URL?: string;
    AVATARS?: R2Bucket;
    MAL_CLIENT_ID?: string;
  };
};

const share = new Hono<ShareBindings>()
  .get(
    "/tier-lists/:token",
    zValidator("param", shareTokenParamSchema, shareValidationHook),
    async (c) => {
      const { token } = c.req.valid("param");
      const db = createDb(c.env.DB);
      const list = await getSharedTierList(db, token);
      const wantsHtml = (c.req.header("Accept") ?? "").includes("text/html");

      if (!list) {
        if (wantsHtml) return c.html(notFoundHtml(), 404);
        return c.json(
          {
            error: "Shared tier list not found",
            code: "shared_tier_list_not_found",
          },
          404,
        );
      }

      const workItems = list.items.filter(
        (item): item is TierListItemWithWork => item.kind === "work",
      );
      const characterItems = list.items.filter(
        (item): item is TierListItemWithCharacter => item.kind === "character",
      );

      if (wantsHtml) {
        const canonicalUrl = buildCanonicalShareUrl(
          c.env.PUBLIC_WEB_URL,
          c.req.url,
        );
        let pageInput: SharedTierListPageInput;
        logGuestCtaView(sharedTierListCtaSource(list.kind));
        if (list.kind === "character") {
          pageInput = {
            kind: "character",
            workTitle: list.workTitle ?? "",
            title: list.title,
            description: list.description,
            tiersJson: list.tiersJson,
            ownerUsername: list.ownerUsername,
            items: characterItems,
          };
        } else {
          const page = {
            title: list.title,
            description: list.description,
            tiersJson: list.tiersJson,
            ownerUsername: list.ownerUsername,
            items: workItems,
          };
          if (list.kind === "season") {
            pageInput = { ...page, kind: "season", season: list.season ?? "" };
          } else {
            pageInput = { ...page, kind: "custom" };
          }
        }
        const html = buildSharedTierListHtml(
          pageInput,
          c.req.url,
          canonicalUrl,
        );
        return c.html(html, 200, { "Cache-Control": "no-store" });
      }

      return c.json(
        {
          kind: list.kind,
          title: list.title,
          description: list.description,
          season: list.season,
          annictWorkId: list.annictWorkId,
          workTitle: list.workTitle,
          tiers: parseTiersJson(list.tiersJson),
          owner: { username: list.ownerUsername },
          items: list.items.map((item) =>
            item.kind === "work"
              ? {
                  ...item,
                  hostedImageUrl: workImageUrl(c.req.url, item.annictWorkId),
                }
              : item,
          ),
        },
        200,
      );
    },
  )
  .get(
    "/work-lists/:token",
    zValidator("param", shareTokenParamSchema, shareValidationHook),
    async (c) => {
      const { token } = c.req.valid("param");
      const db = createDb(c.env.DB);
      const list = await getSharedWorkList(db, token);
      const wantsHtml = (c.req.header("Accept") ?? "").includes("text/html");

      if (!list) {
        if (wantsHtml) return c.html(workListNotFoundHtml(), 404);
        return c.json(
          {
            error: "Shared work list not found",
            code: "shared_work_list_not_found",
          },
          404,
        );
      }

      if (wantsHtml) {
        logGuestCtaView("share_work_list");
        return c.html(
          buildSharedWorkListHtml(
            list,
            c.req.url,
            buildCanonicalShareUrl(c.env.PUBLIC_WEB_URL, c.req.url),
          ),
          200,
          {
            "Cache-Control": "no-store",
          },
        );
      }

      return c.json(
        {
          title: list.title,
          description: list.description,
          owner: { username: list.ownerUsername },
          items: list.items.map((item) => ({
            ...item,
            hostedImageUrl: workImageUrl(c.req.url, item.annictWorkId),
          })),
        },
        200,
        { "Cache-Control": "no-store" },
      );
    },
  )
  .get(
    "/watch-history/:token",
    zValidator("param", shareTokenParamSchema, shareValidationHook),
    zValidator(
      "query",
      z.object({
        sort: z.union([z.string(), z.array(z.string())]).optional(),
        state: z.union([z.string(), z.array(z.string())]).optional(),
      }),
      shareValidationHook,
    ),
    async (c) => {
      const { token } = c.req.valid("param");
      // 不正な値・重複したキーは 400 にせず、先頭の値か既定の並びに落とす
      // （Web の古いリンクを壊さない）
      const query = c.req.valid("query");
      const view = parseWatchHistoryView({
        sort: [query.sort].flat()[0],
        state: [query.state].flat()[0],
      });
      const db = createDb(c.env.DB);
      const history = await getSharedWatchHistory(db, token);
      const accept = c.req.header("Accept") ?? "";
      const wantsHtml =
        !accept.includes("text/markdown") &&
        !accept.includes("text/plain") &&
        accept.includes("text/html");

      if (!history) {
        if (wantsHtml) return c.html(watchHistoryNotFoundHtml(), 404);
        return c.json(
          {
            error: "Shared watch history not found",
            code: "shared_watch_history_not_found",
          },
          404,
        );
      }

      const headers = { "Cache-Control": "no-store" };
      // 既定（*/* など）は Markdown を返す（AI エージェント向け）。JSON は
      // アプリが明示したときだけにして、既存の読み手の形を変えない
      if (!wantsHtml && accept.includes("application/json")) {
        const body: SharedWatchHistoryJson = {
          owner: { username: history.ownerUsername },
          items: applyWatchHistoryView(history, view).items.map((item) => ({
            annictWorkId: item.annictWorkId,
            title: item.title,
            seasonName: item.seasonName,
            seasonYear: item.seasonYear,
            state: item.state,
            updatedAt: item.updatedAt.toISOString(),
            hostedImageUrl: workImageUrl(c.req.url, item.annictWorkId),
          })),
        };
        return c.json(body, 200, headers);
      }
      if (wantsHtml) {
        logGuestCtaView("share_watch_history");
        const canonicalSource = new URL(c.req.url);
        canonicalSource.search = "";
        return c.html(
          buildSharedWatchHistoryHtml(
            history,
            c.req.url,
            buildCanonicalShareUrl(
              c.env.PUBLIC_WEB_URL,
              canonicalSource.toString(),
            ),
            view,
          ),
          200,
          headers,
        );
      }
      const contentType = accept.includes("text/plain")
        ? "text/plain; charset=utf-8"
        : "text/markdown; charset=utf-8";
      const markdown = buildSharedWatchHistoryMarkdown(history, view);
      return c.body(markdown, 200, {
        ...headers,
        "Content-Type": contentType,
      });
    },
  )
  .get(
    "/season-bests/:token",
    zValidator("param", shareTokenParamSchema, shareValidationHook),
    async (c) => {
      const { token } = c.req.valid("param");
      const db = createDb(c.env.DB);
      const best = await getSharedSeasonBest(db, token);
      // X などのクローラーは Accept: */* で取りに来るため、JSON を明示したときだけ JSON にする
      const wantsHtml = !(c.req.header("Accept") ?? "").includes(
        "application/json",
      );

      if (!best) {
        if (wantsHtml) return c.html(seasonBestNotFoundHtml(), 404);
        return c.json(
          {
            error: "Shared season best not found",
            code: "shared_season_best_not_found",
          },
          404,
        );
      }

      if (wantsHtml) {
        logGuestCtaView("share_season_best");
        return c.html(
          buildSharedSeasonBestHtml(
            best,
            c.req.url,
            buildCanonicalShareUrl(c.env.PUBLIC_WEB_URL, c.req.url),
          ),
          200,
          { "Cache-Control": "no-store" },
        );
      }

      return c.json(
        {
          season: best.season,
          owner: { username: best.ownerUsername },
          items: best.items.map((item) => ({
            ...item,
            hostedImageUrl: workImageUrl(c.req.url, item.annictWorkId),
          })),
        },
        200,
        { "Cache-Control": "no-store" },
      );
    },
  )
  .get(
    "/image-proxy",
    zValidator(
      "query",
      z.object({ url: z.string().min(1).max(2048) }),
      shareValidationHook,
    ),
    async (c) => {
      const { url } = c.req.valid("query");
      const db = createDb(c.env.DB);
      return proxyImage(c, db, url, {
        bucket: c.env.AVATARS,
        malClientId: c.env.MAL_CLIENT_ID,
      });
    },
  );

export { share };
