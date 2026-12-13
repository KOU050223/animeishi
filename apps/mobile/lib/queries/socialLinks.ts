import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export const socialLinkQueries = {
  all: ["social-links"] as const,
  key: (userId: string | null | undefined) =>
    [...socialLinkQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null | undefined }) =>
      queryOptions({
        queryKey: socialLinkQueries.key(args.userId),
        queryFn: async () => {
          const res = await apiClient.me["social-links"].$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "SNS リンクの取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
} as const;
