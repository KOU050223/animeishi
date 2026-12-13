import { infiniteQueryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export type CreditKind = "person" | "organization";

export type CreditWorksResponse = InferResponseType<
  (typeof apiClient.credits.people)[":annictId"]["works"]["$get"],
  200
>;
export type CreditWork = CreditWorksResponse["items"][number];

export const creditQueries = {
  works: {
    key: (kind: CreditKind, annictId: number) =>
      ["credit-works", kind, annictId] as const,
    query: (args: { kind: CreditKind; annictId: number }) =>
      infiniteQueryOptions({
        queryKey: creditQueries.works.key(args.kind, args.annictId),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) => {
          const route =
            args.kind === "organization"
              ? apiClient.credits.organizations[":annictId"].works
              : apiClient.credits.people[":annictId"].works;
          const res = await route.$get(
            {
              param: { annictId: String(args.annictId) },
              query: pageParam !== undefined ? { cursor: pageParam } : {},
            },
            {
              fetch: apiFetch({
                errorMessage: "作品一覧の取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      }),
  },
} as const;
