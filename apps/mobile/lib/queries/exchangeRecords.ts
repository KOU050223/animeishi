import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

type ExchangeRecordsResponse = InferResponseType<
  (typeof apiClient.me)["exchange-records"]["$get"],
  200
>;
export type ExchangeRecordItem = ExchangeRecordsResponse[number];

export const exchangeRecordQueries = {
  all: ["exchange-records"] as const,
  key: (userId: string) => [...exchangeRecordQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null }) =>
      queryOptions({
        queryKey: args.userId
          ? exchangeRecordQueries.key(args.userId)
          : exchangeRecordQueries.all,
        queryFn: async () => {
          const res = await apiClient.me["exchange-records"].$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "交換記録の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
