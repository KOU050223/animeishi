import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";
import { NOT_PERSISTED_QUERY_META } from "@/lib/queryClient";
import { ApiRequestError } from "@/lib/apiError";
import {
  normalizeTitle,
  toMatchWorks,
  type DanimeAnnictWork,
  type DanimeExtractedEpisode,
  type DanimeExtractedLists,
  type DanimeMatchItem,
} from "@animeishi/danime-core";
import { WATCH_HISTORY_QUERY_KEY } from "@/features/watch-history/watchHistoryKey";
import { ACHIEVEMENTS_QUERY_KEY } from "@/features/achievements/useAchievements";
import { invalidateCommonPoints } from "@/features/users/useCommonPoints";
import type { TranslationKey } from "@/lib/i18n/keys";
import { danimeQueries, type DanimeEpisodeJob } from "@/lib/queries/danime";

export type BulkRegisterEntry = {
  annictWorkId: number;
  state: "WATCHED" | "WATCHING";
};

export type BulkRegisterResult = {
  results: { annictWorkId: number; ok: boolean; error?: string }[];
  aborted: boolean;
  requestError: TranslationKey | null;
  requestErrorStatus: number | null;
  elapsedMs: number;
};

export type DanimeMatchStats = {
  localPassSearches?: number;
  firstPassSearches: number;
  secondPassSearches: number;
  retries: number;
  pending?: number;
  elapsedMs: number;
};

type DanimeMatchOutput = {
  items: DanimeMatchItem[];
  elapsedMs: number;
  stats?: DanimeMatchStats | undefined;
};

// 1 リクエストあたりの上限（API 側スキーマ WATCH_HISTORY_BULK_MAX_ENTRIES と
// 揃える）。Workers のサブリクエスト上限 50/req に対し、bulk 1 件あたり
// 最悪 11 サブリクエスト（Annict 2 呼び出し × 最大 3 試行 + D1 5）と
// ステータス一括取得 3 を数えると 3 件までしか収まらない。計算の内訳は
// apps/api/src/features/watch-history/schema.ts のコメント参照。
const BULK_CHUNK_SIZE = 3;

// 1 リクエストあたりの照合件数。API 側は 500 件まで受け付けるが、
// Workers のサブリクエスト上限（issue #219）に収まるよう
// 小さく分割して逐次送信する。pending の再送もこの単位で行う。
const MATCH_CHUNK_SIZE = 100;

function demoteAmbiguousExactAcrossChunks(
  items: DanimeMatchItem[],
): DanimeMatchItem[] {
  const groups = new Map<string, DanimeMatchItem[]>();
  for (const item of items) {
    if (item.status !== "exact" || !item.work) continue;
    const key = normalizeTitle(item.work.title);
    if (!key) continue;
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return items.map((item) => {
    if (item.status !== "exact" || !item.work) return item;
    const group = groups.get(normalizeTitle(item.work.title));
    if (!group || new Set(group.map((g) => g.work?.annictWorkId)).size <= 1) {
      return item;
    }
    const groupWorks = new Map<number, DanimeAnnictWork>();
    for (const g of group) {
      if (g.work) groupWorks.set(g.work.annictWorkId, g.work);
    }
    const rest = item.candidates.filter((c) => !groupWorks.has(c.annictWorkId));
    return {
      ...item,
      status: "candidates",
      work: null,
      candidates: [...groupWorks.values(), ...rest],
    };
  });
}

// クエリキーは描画のたびに文字列化されるため、数百作品の抽出結果そのものではなく
// 抽出結果ごとに振った ID をキーにする。
const extractedListsIds = new WeakMap<DanimeExtractedLists, number>();
let nextExtractedListsId = 0;

function extractedListsId(lists: DanimeExtractedLists | null): number | null {
  if (!lists) return null;
  let id = extractedListsIds.get(lists);
  if (id === undefined) {
    id = ++nextExtractedListsId;
    extractedListsIds.set(lists, id);
  }
  return id;
}

export function useDanimeMatch({
  lists,
  registeredWorkIds = [],
  enabled = true,
}: {
  lists: DanimeExtractedLists | null;
  registeredWorkIds?: number[];
  enabled?: boolean;
}) {
  return useQuery({
    queryKey: ["danime", "match", extractedListsId(lists)],
    // 照合結果は抽出結果ごとの使い捨て。永続化すると、再起動後に採番し直した
    // 同じ ID の前回結果を拾い、取り込み直しても未照合の作品が照合されない。
    meta: NOT_PERSISTED_QUERY_META,
    enabled: enabled && lists !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    queryFn: async () => {
      if (!lists) {
        throw new Error("照合対象の作品がありません");
      }
      const works = toMatchWorks(lists);
      if (works.length === 0) {
        throw new Error("照合対象の作品がありません");
      }

      const startedAt = Date.now();
      let stats: DanimeMatchStats | undefined;

      const postMatch = async (chunk: typeof works) => {
        const res = await apiClient.me["import"].danime.match.$post(
          {
            json: { works: chunk, registeredWorkIds },
          },
          {
            fetch: apiFetch({
              annict: true,
              onHttpError: async (errorRes) => {
                const detail = await errorRes.text().catch(() => "");
                let code: string | undefined;
                try {
                  const parsed = JSON.parse(detail) as { code?: unknown };
                  if (typeof parsed.code === "string") code = parsed.code;
                } catch {}
                console.error(
                  `danime match request failed (HTTP ${errorRes.status}): ${detail.slice(0, 500)}`,
                );
                return new ApiRequestError(
                  errorRes.status,
                  `Annict とのマッチングに失敗しました（HTTP ${errorRes.status}）`,
                  code,
                );
              },
            }),
          },
        );
        const body = (await res.json()) as InferResponseType<
          (typeof apiClient.me)["import"]["danime"]["match"]["$post"],
          200
        >;
        if (body.stats) {
          stats = {
            localPassSearches:
              (stats?.localPassSearches ?? 0) +
              (body.stats.localPassSearches ?? 0),
            firstPassSearches:
              (stats?.firstPassSearches ?? 0) + body.stats.firstPassSearches,
            secondPassSearches:
              (stats?.secondPassSearches ?? 0) + body.stats.secondPassSearches,
            retries: (stats?.retries ?? 0) + body.stats.retries,
            elapsedMs: (stats?.elapsedMs ?? 0) + body.stats.elapsedMs,
          };
        }
        return body.results;
      };

      const resultById = new Map<string, DanimeMatchItem>();
      const workById = new Map(works.map((w) => [w.danimeWorkId, w]));
      let remaining = [...workById.values()];
      while (remaining.length > 0) {
        const pending: typeof works = [];
        let resolved = 0;
        for (let i = 0; i < remaining.length; i += MATCH_CHUNK_SIZE) {
          const chunk = remaining.slice(i, i + MATCH_CHUNK_SIZE);
          for (const r of await postMatch(chunk)) {
            if (r.status === "pending") {
              const work = workById.get(r.danimeWorkId);
              if (work) pending.push(work);
            } else {
              resultById.set(r.danimeWorkId, r);
              resolved++;
            }
          }
        }
        if (resolved === 0) break;
        remaining = pending;
      }
      const items = works.map(
        (w) =>
          resultById.get(w.danimeWorkId) ?? {
            ...w,
            status: "pending" as const,
            work: null,
            candidates: [],
          },
      );
      if (stats) {
        stats.pending = items.filter((i) => i.status === "pending").length;
      }
      return {
        items: demoteAmbiguousExactAcrossChunks(items),
        elapsedMs: Date.now() - startedAt,
        stats,
      } satisfies DanimeMatchOutput;
    },
  });
}

export function useBulkRegisterWatchHistory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      entries,
      onProgress,
    }: {
      entries: BulkRegisterEntry[];
      onProgress?: (done: number, total: number) => void;
    }): Promise<BulkRegisterResult> => {
      const startedAt = Date.now();
      const results: BulkRegisterResult["results"] = [];
      let aborted = false;
      let requestError: TranslationKey | null = null;
      let requestErrorStatus: number | null = null;

      for (let i = 0; i < entries.length; i += BULK_CHUNK_SIZE) {
        const chunk = entries.slice(i, i + BULK_CHUNK_SIZE);
        let body;
        try {
          const res = await apiClient.me["watch-histories"].bulk.$post(
            { json: { entries: chunk } },
            {
              fetch: apiFetch({
                annict: true,
                onHttpError: async (errorRes) =>
                  new ApiRequestError(
                    errorRes.status,
                    "一括登録リクエストが失敗しました（HTTP {{status}}）",
                  ),
              }),
            },
          );
          body = (await res.json()) as InferResponseType<
            (typeof apiClient.me)["watch-histories"]["bulk"]["$post"],
            200
          >;
        } catch (error) {
          if (error instanceof ApiRequestError) {
            requestError =
              "一括登録リクエストが失敗しました（HTTP {{status}}）";
            requestErrorStatus = error.status;
          } else {
            requestError = "一括登録リクエストで通信エラーが発生しました";
          }
        }

        if (!body) {
          for (const rest of entries.slice(i)) {
            results.push({
              annictWorkId: rest.annictWorkId,
              ok: false,
              error: "not_sent",
            });
          }
          break;
        }

        results.push(...body.results);
        onProgress?.(results.length, entries.length);
        if (body.aborted) {
          aborted = true;
          for (const rest of entries.slice(i + BULK_CHUNK_SIZE)) {
            results.push({
              annictWorkId: rest.annictWorkId,
              ok: false,
              error: "aborted",
            });
          }
          break;
        }
      }
      return {
        results,
        aborted,
        requestError,
        requestErrorStatus,
        elapsedMs: Date.now() - startedAt,
      };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: WATCH_HISTORY_QUERY_KEY });
      void queryClient.invalidateQueries({
        queryKey: ACHIEVEMENTS_QUERY_KEY,
      });
      invalidateCommonPoints(queryClient);
    },
  });
}

export type { DanimeEpisodeJob } from "@/lib/queries/danime";

const DANIME_EPISODE_JOB_QUERY_KEY = danimeQueries.episodeJob.all;

export function useDanimeEpisodeJob(enabled = true) {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    ...danimeQueries.episodeJob.query({ userId }),
    enabled: enabled && !!isSignedIn && !!userId,
    refetchInterval: (query) => {
      const job = query.state.data;
      return job && (job.status === "matching" || job.status === "writing")
        ? 5_000
        : false;
    },
  });
}

export type DanimeEpisodeJobWorkInput = {
  danimeWorkId: string;
  annictWorkId: number;
  episodes: DanimeExtractedEpisode[];
};

export function useCreateDanimeEpisodeJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      works,
    }: {
      works: DanimeEpisodeJobWorkInput[];
    }): Promise<{ job: DanimeEpisodeJob | null; created: boolean }> => {
      const res = await apiClient.me["import"].danime["episode-jobs"].$post(
        { json: { works } },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) =>
              new ApiRequestError(
                errorRes.status,
                `話数記録ジョブの登録に失敗しました（HTTP ${errorRes.status}）`,
              ),
          }),
        },
      );
      return res.json() as Promise<{
        job: DanimeEpisodeJob | null;
        created: boolean;
      }>;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: DANIME_EPISODE_JOB_QUERY_KEY,
      });
    },
  });
}
