import type { Context } from "hono";
import { requireAuth } from "@/middleware/auth";
import type { AuthEnv, AuthVariables } from "@/middleware/auth";
import {
  catalogStatusRoute,
  lookupWorksRoute,
  searchWorksRoute,
  workCandidatesRoute,
  workCharactersRoute,
  workDetailRoute,
} from "./schema";
import { createOpenApiApp } from "@/lib/openapi";
import { currentAnnictSeason } from "@/lib/annict/client";
import { sharedAnnictReadToken } from "@/lib/annict/middleware";
import { workImageUrl } from "@/lib/catalog/workImage";
import {
  fetchKitsuCharacters,
  isAnilistImageUrl,
  isKitsuDerivativeImageUrl,
  matchCharacterImages,
} from "@/lib/catalog/characterImageFallback";
import { worksRepository } from "./repository";
import {
  attachResolvedImages,
  fetchWorkDetail,
  searchSeasonWorks,
  searchTitleWorks,
  type SearchWorkWithResolved,
} from "./service";
import { createDb } from "@/db/client";

function getBindings(c: Context): AuthEnv["Bindings"] & {
  DB: D1Database;
} {
  return c.env as AuthEnv["Bindings"] & {
    DB: D1Database;
  };
}

const WORKS_CANDIDATES_DEFAULT_LIMIT = 30;

const KITSU_DERIVATIVE_RERESOLVE_DEADLINE_MS = Date.UTC(2026, 10, 15);

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const works = app
  .openapi(catalogStatusRoute, (c) =>
    c.json({ sharedCatalogAvailable: sharedAnnictReadToken(c) != null }, 200),
  )
  .openapi(searchWorksRoute, async (c) => {
    const { title, season, after } = c.req.valid("query");
    const trimmedTitle = title?.trim();

    const catalog = c.var.annictWorkCatalog;
    const result = trimmedTitle
      ? await searchTitleWorks(catalog, trimmedTitle, after ?? null)
      : await searchSeasonWorks(
          catalog,
          season ?? currentAnnictSeason(),
          after ?? null,
        );

    const db = createDb(getBindings(c).DB);
    const repo = worksRepository(db);
    const enriched = await attachResolvedImages(repo, result.works, c.req.url);

    return c.json({ ...result, works: enriched }, 200);
  })
  .openapi(lookupWorksRoute, async (c) => {
    const { ids } = c.req.valid("query");
    const db = createDb(getBindings(c).DB);
    const repo = worksRepository(db);

    const cached = await repo.getAnnictWorksByIds(ids);
    const cachedById = new Map(cached.map((w) => [w.annictWorkId, w]));
    const missingIds = ids.filter((id) => !cachedById.has(id));

    const fetched = missingIds.length
      ? await attachResolvedImages(
          repo,
          await c.var.annictWorkCatalog.searchByIds(missingIds),
          c.req.url,
        )
      : [];
    const fetchedById = new Map(fetched.map((w) => [w.annictWorkId, w]));

    type LookupWork = Omit<SearchWorkWithResolved, "nodeId" | "state"> & {
      nodeId: string | null;
      state: string | null;
    };
    const result = ids.flatMap((id): LookupWork[] => {
      const fetchedWork = fetchedById.get(id);
      if (fetchedWork) return [fetchedWork];
      const cachedWork = cachedById.get(id);
      if (!cachedWork) return [];
      return [
        {
          annictWorkId: cachedWork.annictWorkId,
          nodeId: cachedWork.nodeId,
          state: null,
          title: cachedWork.title,
          titleKana: cachedWork.titleKana,
          titleEn: cachedWork.titleEn,
          seasonName: cachedWork.seasonName,
          seasonYear: cachedWork.seasonYear,
          imageUrl: cachedWork.imageUrl,
          malAnimeId: cachedWork.malAnimeId,
          watchersCount: cachedWork.watchersCount,
          resolvedImageUrl: cachedWork.resolvedImageUrl,
          hostedImageUrl: workImageUrl(c.req.url, id),
          genres: cachedWork.genres,
        },
      ];
    });
    return c.json({ works: result }, 200);
  })
  // /:annictWorkId より先に登録する（"candidates" がパスパラメータに
  // マッチして 400 になるのを防ぐ）。
  .openapi(workCandidatesRoute, async (c) => {
    const { title, limit } = c.req.valid("query");
    const db = createDb(getBindings(c).DB);
    const repo = worksRepository(db);
    const rows = await repo.searchAnnictWorkCandidates({
      title,
      limit: limit ?? WORKS_CANDIDATES_DEFAULT_LIMIT,
    });
    return c.json(
      {
        works: rows.map((w) => ({
          annictWorkId: w.annictWorkId,
          nodeId: w.nodeId,
          state: null,
          title: w.title,
          titleKana: w.titleKana,
          titleEn: w.titleEn,
          seasonName: w.seasonName,
          seasonYear: w.seasonYear,
          imageUrl: w.imageUrl,
          malAnimeId: w.malAnimeId,
          watchersCount: w.watchersCount,
          resolvedImageUrl: w.resolvedImageUrl,
          hostedImageUrl: workImageUrl(c.req.url, w.annictWorkId),
          genres: w.genres,
        })),
      },
      200,
    );
  })
  // /lookup より後に登録する（先に置くと "lookup" が :annictWorkId に
  // マッチして 400 になる）。
  .openapi(workDetailRoute, async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const detail = await fetchWorkDetail(c.var.annictWorkCatalog, annictWorkId);
    if (!detail)
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);

    const db = createDb(getBindings(c).DB);
    const repo = worksRepository(db);
    const [enriched] = await attachResolvedImages(repo, [detail], c.req.url);
    if (!enriched) throw new Error("attachResolvedImages dropped the work");
    return c.json({ work: enriched }, 200);
  })
  // Annict GraphQL の Character 型は画像を持たないため、キャラクター画像は
  // work.malAnimeId 経由で Kitsu のキャラクター一覧を取り、正規化名の
  // 名寄せで補完する（characterImageFallback.ts。AniList は Workers から
  // 403 になるため #227 で Kitsu に切り替え）。取れないキャラは
  // imageUrl: null で返す（best-effort で応答自体は壊さない）。
  .openapi(workCharactersRoute, async (c) => {
    const { annictWorkId } = c.req.valid("param");
    const result = await c.var.annictWorkCatalog.fetchWorkCasts(annictWorkId);
    if (!result)
      return c.json({ error: "Work not found", code: "work_not_found" }, 404);
    const { work, characters } = result;

    const db = createDb(getBindings(c).DB);
    const repo = worksRepository(db);

    if (work.title?.trim()) {
      try {
        await repo.upsertAnnictWork({
          annictWorkId: work.annictWorkId,
          nodeId: work.nodeId,
          malAnimeId: work.malAnimeId,
          title: work.title,
          titleKana: work.titleKana,
          titleEn: work.titleEn,
          seasonName: work.seasonName,
          seasonYear: work.seasonYear,
          imageUrl: work.imageUrl,
          updatedAt: new Date(),
        });
      } catch (err) {
        console.error(
          JSON.stringify({
            level: "warn",
            event: "work_cache_upsert_failed",
            annictWorkId: work.annictWorkId,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }

    const cachedCharacters = await repo.getAnnictCharactersByIds(
      characters.map((ch) => ch.annictCharacterId),
    );
    const cachedById = new Map(
      cachedCharacters.map((ch) => [ch.annictCharacterId, ch]),
    );

    const resolvedImages = new Map<number, string>();
    const hasUnresolved = characters.some((ch) => {
      const cached = cachedById.get(ch.annictCharacterId);
      if (cached?.imageUrl == null) return true;
      return (
        isAnilistImageUrl(cached.imageUrl) ||
        (isKitsuDerivativeImageUrl(cached.imageUrl) &&
          cached.updatedAt.getTime() < KITSU_DERIVATIVE_RERESOLVE_DEADLINE_MS)
      );
    });
    if (work.malAnimeId != null && hasUnresolved) {
      try {
        const kitsuCharacters = await fetchKitsuCharacters(work.malAnimeId);
        for (const [id, url] of matchCharacterImages(
          characters,
          kitsuCharacters,
        )) {
          resolvedImages.set(id, url);
        }
      } catch (err) {
        console.error(
          JSON.stringify({
            level: "warn",
            event: "character_image_resolve_failed",
            annictWorkId: work.annictWorkId,
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }

    const now = new Date();
    try {
      await repo.upsertAnnictCharacters(
        characters.map((ch) => ({
          annictCharacterId: ch.annictCharacterId,
          name: ch.name,
          nameKana: ch.nameKana,
          nameEn: ch.nameEn,
          imageUrl: resolvedImages.get(ch.annictCharacterId) ?? null,
          updatedAt: now,
        })),
      );
      await repo.upsertAnnictWorkCasts(
        work.annictWorkId,
        characters.map((ch) => ({
          annictCharacterId: ch.annictCharacterId,
          sortNumber: ch.sortNumber,
        })),
      );
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "character_cache_upsert_failed",
          annictWorkId: work.annictWorkId,
          count: characters.length,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }

    return c.json(
      {
        work,
        characters: characters.map((ch) => ({
          ...ch,
          imageUrl:
            resolvedImages.get(ch.annictCharacterId) ??
            cachedById.get(ch.annictCharacterId)?.imageUrl ??
            null,
        })),
      },
      200,
    );
  });

export { works };
