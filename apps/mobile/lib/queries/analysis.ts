import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

export type GetAnalysisResponse = InferResponseType<
  (typeof apiClient.me.analysis)["$get"],
  200
>;
export type GenerateAnalysisResponse = InferResponseType<
  (typeof apiClient.me.analysis)["$post"],
  200
>;
export type GetRecommendationsResponse = InferResponseType<
  (typeof apiClient.me.analysis.recommendations)["$get"],
  200
>;
export type GenerateRecommendationsResponse = InferResponseType<
  (typeof apiClient.me.analysis.recommendations)["$post"],
  200
>;

export const analysisQueries = {
  all: ["analysis"] as const,
  key: (userId: string) => [...analysisQueries.all, userId] as const,
  result: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? analysisQueries.key(args.userId)
          : analysisQueries.all,
        queryFn: async () => {
          const res = await apiClient.me.analysis.$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "分析結果の取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<GetAnalysisResponse>;
        },
      }),
  },

  recommendations: {
    all: ["analysis", "recommendations"] as const,
    key: (userId: string) =>
      [...analysisQueries.recommendations.all, userId] as const,
    result: {
      query: (args: { userId: string | null }) =>
        queryOptions({
          queryKey: args.userId
            ? analysisQueries.recommendations.key(args.userId)
            : analysisQueries.recommendations.all,
          queryFn: async () => {
            const res = await apiClient.me.analysis.recommendations.$get(
              {},
              {
                fetch: apiFetch({
                  errorMessage: "おすすめの取得に失敗しました",
                }),
              },
            );
            return res.json() as Promise<GetRecommendationsResponse>;
          },
        }),
    },
  },
} as const;
