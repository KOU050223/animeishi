import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch } from "@/lib/api";
import { ApiRequestError } from "@/lib/apiError";

export type DanimeEpisodeJob = {
  id: string;
  status: "matching" | "writing" | "completed" | "failed";
  total: number;
  done: number;
  failed: number;
  skipped: number;
  unmatched: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export const danimeQueries = {
  episodeJob: {
    all: ["danime-episode-job"] as const,
    key: (userId: string | null | undefined) =>
      [...danimeQueries.episodeJob.all, userId] as const,
    query: (args: { userId: string | null | undefined }) =>
      queryOptions({
        queryKey: danimeQueries.episodeJob.key(args.userId),
        queryFn: async (): Promise<DanimeEpisodeJob | null> => {
          const res = await apiClient.me["import"].danime[
            "episode-jobs"
          ].current.$get(
            {},
            {
              fetch: apiFetch({
                onHttpError: async (errorRes) =>
                  new ApiRequestError(
                    errorRes.status,
                    `話数記録ジョブの取得に失敗しました（HTTP ${errorRes.status}）`,
                  ),
              }),
            },
          );
          return ((await res.json()) as { job: DanimeEpisodeJob | null }).job;
        },
      }),
  },
} as const;
