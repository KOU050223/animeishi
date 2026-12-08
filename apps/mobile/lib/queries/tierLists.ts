import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch } from "@/lib/api";
import { ApiRequestError } from "@/lib/apiError";
export type PublicTierListsResponse = InferResponseType<
  (typeof apiClient)["tier-lists"]["public"]["$get"],
  200
>;
export type PublicTierListItem = PublicTierListsResponse["items"][number];
export type PublicTierListsSort = "likes" | "new";

type MyTierListsResponse = InferResponseType<
  (typeof apiClient.me)["tier-lists"]["$get"],
  200
>;
export type SavedTierListResponse = InferResponseType<
  (typeof apiClient.me)["tier-lists"][":id"]["$get"],
  200
>;
type WorkCharactersResponse = InferResponseType<
  (typeof apiClient.works)[":annictWorkId"]["characters"]["$get"],
  200
>;
type PublicTierListDetailResponse = InferResponseType<
  (typeof apiClient)["tier-lists"][":id"]["$get"],
  200
>;
export type TierListLikeResponse = InferResponseType<
  (typeof apiClient)["tier-lists"][":id"]["like"]["$put"],
  200
>;
export type TierListShareResponse = { shareToken: string };

const PUBLIC_LIST_PAGE_LIMIT = "20";

export type TierListScope =
  | { kind: "season"; season: string }
  | { kind: "character"; annictWorkId: number }
  | { kind: "custom"; id: number };

export const tierListQueries = {
  all: ["tier-list"] as const,
  list: {
    all: ["tier-list", "list"] as const,
    query: () =>
      queryOptions({
        queryKey: tierListQueries.list.all,
        queryFn: async () => {
          const res = await apiClient.me["tier-lists"].$get(
            { query: {} },
            {
              fetch: apiFetch({
                errorMessage: "tier 表の一覧取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<MyTierListsResponse>;
        },
      }),
  },
  saved: {
    key: (scope: TierListScope) =>
      scope.kind === "custom"
        ? ([...tierListQueries.all, "saved", "id", scope.id] as const)
        : scope.kind === "character"
          ? ([
              ...tierListQueries.all,
              "saved",
              "character",
              scope.annictWorkId,
            ] as const)
          : ([
              ...tierListQueries.all,
              "saved",
              "season",
              scope.season,
            ] as const),
    query: (scope: TierListScope) =>
      queryOptions({
        queryKey: tierListQueries.saved.key(scope),
        queryFn: async (): Promise<SavedTierListResponse | null> => {
          if (scope.kind === "custom") {
            try {
              const res = await apiClient.me["tier-lists"][":id"].$get(
                { param: { id: String(scope.id) } },
                {
                  fetch: apiFetch({
                    errorMessage: "tier 表の取得に失敗しました",
                  }),
                },
              );
              return (await res.json()) as SavedTierListResponse;
            } catch (error) {
              if (error instanceof ApiRequestError && error.status === 404) {
                return null;
              }
              throw error;
            }
          }
          const query =
            scope.kind === "season"
              ? ({ kind: "season", season: scope.season } as const)
              : ({
                  kind: "character",
                  annictWorkId: String(scope.annictWorkId),
                } as const);
          const res = await apiClient.me["tier-lists"].$get(
            { query },
            {
              fetch: apiFetch({
                errorMessage: "tier 表の取得に失敗しました",
              }),
            },
          );
          const rows = (await res.json()) as MyTierListsResponse;
          const head = rows[0];
          if (!head) return null;
          const detail = await apiClient.me["tier-lists"][":id"].$get(
            { param: { id: String(head.id) } },
            {
              fetch: apiFetch({
                errorMessage: "tier 表の取得に失敗しました",
              }),
            },
          );
          return detail.json() as Promise<SavedTierListResponse>;
        },
      }),
  },
  workSearch: {
    key: (title: string) =>
      [...tierListQueries.all, "work-search", title] as const,
    query: (args: { title: string }) =>
      queryOptions({
        queryKey: tierListQueries.workSearch.key(args.title),
        queryFn: async () => {
          const res = await apiClient.works.search.$get(
            { query: { title: args.title } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "作品の検索に失敗しました",
              }),
            },
          );
          return res.json() as Promise<
            InferResponseType<typeof apiClient.works.search.$get, 200>
          >;
        },
      }),
  },
  workCharacters: {
    key: (annictWorkId: number | null) =>
      ["character-tier-list", "work-characters", annictWorkId] as const,
    query: (args: { annictWorkId: number | null }) =>
      queryOptions({
        queryKey: tierListQueries.workCharacters.key(args.annictWorkId),
        queryFn: async () => {
          const res = await apiClient.works[":annictWorkId"].characters.$get(
            { param: { annictWorkId: String(args.annictWorkId) } },
            {
              fetch: apiFetch({
                annict: true,
                errorMessage: "キャラクター一覧の取得に失敗しました",
              }),
            },
          );
          return res.json() as Promise<WorkCharactersResponse>;
        },
      }),
  },
  public: {
    all: ["tier-list", "public"] as const,
    key: (sort: PublicTierListsSort) =>
      [...tierListQueries.public.all, sort] as const,
    detail: {
      key: (id: number) =>
        [...tierListQueries.public.all, "detail", id] as const,
      query: (args: { id: number }) =>
        queryOptions({
          queryKey: tierListQueries.public.detail.key(args.id),
          queryFn: async () => {
            const res = await apiClient["tier-lists"][":id"].$get(
              { param: { id: String(args.id) } },
              {
                fetch: apiFetch({
                  errorMessage: "公開 tier 表の取得に失敗しました",
                }),
              },
            );
            return res.json() as Promise<PublicTierListDetailResponse>;
          },
        }),
    },
    list: {
      query: (args: { sort: PublicTierListsSort }) =>
        infiniteQueryOptions({
          queryKey: tierListQueries.public.key(args.sort),
          initialPageParam: undefined as string | undefined,
          queryFn: async ({ pageParam }) => {
            const res = await apiClient["tier-lists"].public.$get(
              {
                query: {
                  sort: args.sort,
                  limit: PUBLIC_LIST_PAGE_LIMIT,
                  ...(pageParam !== undefined ? { cursor: pageParam } : {}),
                },
              },
              {
                fetch: apiFetch({
                  errorMessage: "公開 tier 表の取得に失敗しました",
                }),
              },
            );
            return res.json() as Promise<PublicTierListsResponse>;
          },
          getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        }),
    },
  },
} as const;
