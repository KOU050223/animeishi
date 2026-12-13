import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export const commonPointsQueries = {
  all: ["common-points"] as const,
  key: (userId: string | null | undefined, uid: string) =>
    [...commonPointsQueries.all, userId, uid] as const,
  detail: {
    query: (args: { userId: string | null | undefined; uid: string }) =>
      queryOptions({
        queryKey: commonPointsQueries.key(args.userId, args.uid),
        queryFn: async () => {
          const res = await apiClient.users[":id"].common.$get(
            { param: { id: args.uid } },
            {
              fetch: apiFetch({
                errorMessage: "共通点を取得できませんでした",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
