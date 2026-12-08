import { infiniteQueryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

type FeedResponse = InferResponseType<(typeof apiClient.me.feed)["$get"], 200>;
export type ActivityFeedItem = FeedResponse["items"][number];

const FEED_PAGE_LIMIT = "20";

export const activityFeedQueries = {
  all: ["activity-feed"] as const,
  list: {
    query: (args: { userId: string | null | undefined }) =>
      infiniteQueryOptions({
        queryKey: [...activityFeedQueries.all, args.userId],
        initialPageParam: undefined as number | undefined,
        queryFn: async ({ pageParam }) => {
          const res = await apiClient.me.feed.$get(
            {
              query: {
                limit: FEED_PAGE_LIMIT,
                ...(pageParam !== undefined
                  ? { cursor: String(pageParam) }
                  : {}),
              },
            },
            {
              fetch: apiFetch({
                errorMessage: "活動フィードの取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<FeedResponse>;
        },
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      }),
  },
} as const;
