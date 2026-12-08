import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";

type FriendThanksResponse = InferResponseType<
  (typeof apiClient.me)["friend-thanks"]["$get"],
  200
>;
export type ReceivedThanksItem = FriendThanksResponse["received"][number];
export type SentThanksItem = FriendThanksResponse["sent"][number];
export type ThanksPresetKey = ReceivedThanksItem["presetKey"];

export const friendThanksQueries = {
  all: ["friend-thanks"] as const,
  key: (userId: string) => [...friendThanksQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? friendThanksQueries.key(args.userId)
          : friendThanksQueries.all,
        queryFn: async () => {
          const res = await apiClient.me["friend-thanks"].$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "お礼の取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<FriendThanksResponse>;
        },
      }),
  },
} as const;
