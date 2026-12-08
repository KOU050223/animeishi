import { queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, clerkSessionToken } from "@/lib/api";

type SocialLinksResponse = InferResponseType<
  (typeof apiClient.me)["social-links"]["$get"],
  200
>;

export const socialLinkQueries = {
  all: ["social-links"] as const,
  key: (userId: string | null | undefined) =>
    [...socialLinkQueries.all, userId] as const,
  list: {
    query: (args: { userId: string | null | undefined }) =>
      queryOptions({
        queryKey: socialLinkQueries.key(args.userId),
        queryFn: async () => {
          if (!(await clerkSessionToken())) throw new Error("Unauthorized");
          const res = await apiClient.me["social-links"].$get(
            {},
            {
              fetch: apiFetch({
                errorMessage: "SNS リンクの取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<SocialLinksResponse>;
        },
      }),
  },
} as const;
