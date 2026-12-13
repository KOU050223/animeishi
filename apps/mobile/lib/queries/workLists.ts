import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";

export type PublicWorkListsResponse = InferResponseType<
  (typeof apiClient)["work-lists"]["public"]["$get"],
  200
>;
export type PublicWorkListItem = PublicWorkListsResponse["items"][number];
export type PublicWorkListSort = "likes" | "new";

export type PublicWorkListDetailResponse = InferResponseType<
  (typeof apiClient)["work-lists"][":id"]["$get"],
  200
>;
/**
 * /share/work-lists/:token は同じルートで HTML も返すので、RPC の型推論が JSON の
 * 本文を拾えない。公開リストの詳細と同じ形を返すことに頼り、そこから型を取る。
 */
export type SharedWorkListResponse = Pick<
  PublicWorkListDetailResponse,
  "title" | "description" | "items"
> & { owner: { username: string } };

const PUBLIC_LIST_PAGE_LIMIT = "20";

export const workListQueries = {
  all: ["work-list"] as const,
  saved: {
    key: (id: number) => [...workListQueries.all, "saved", id] as const,
    query: (args: { id: number }) =>
      queryOptions({
        queryKey: workListQueries.saved.key(args.id),
        queryFn: async () => {
          try {
            const res = await apiClient.me["work-lists"][":id"].$get(
              { param: { id: String(args.id) } },
              {
                fetch: apiFetch({
                  errorMessage: "作品リストの取得に失敗しました",
                }),
              },
            );
            return await readOkJson(res);
          } catch (error) {
            if (error instanceof ApiRequestError && error.status === 404) {
              return null;
            }
            throw error;
          }
        },
      }),
  },
  list: {
    all: ["work-list", "list"] as const,
    query: () =>
      queryOptions({
        queryKey: workListQueries.list.all,
        queryFn: async () => {
          const res = await apiClient.me["work-lists"].$get(
            { query: {} },
            {
              fetch: apiFetch({
                errorMessage: "作品リストの一覧取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
  containing: {
    key: (annictWorkId: number | null) =>
      [...workListQueries.list.all, "contains", annictWorkId ?? 0] as const,
    query: (args: { annictWorkId: number | null }) =>
      queryOptions({
        queryKey: workListQueries.containing.key(args.annictWorkId),
        queryFn: async () => {
          const res = await apiClient.me["work-lists"].$get(
            { query: { contains: String(args.annictWorkId) } },
            {
              fetch: apiFetch({
                errorMessage: "作品リストの一覧取得に失敗しました",
              }),
            },
          );
          return readOkJson(res);
        },
      }),
  },
  public: {
    all: ["work-list", "public"] as const,
    key: (sort: PublicWorkListSort) =>
      [...workListQueries.public.all, sort] as const,
    detail: {
      key: (id: number) =>
        [...workListQueries.public.all, "detail", id] as const,
      query: (args: { id: number }) =>
        queryOptions({
          queryKey: workListQueries.public.detail.key(args.id),
          queryFn: async () => {
            const res = await apiClient["work-lists"][":id"].$get(
              { param: { id: String(args.id) } },
              {
                fetch: apiFetch({
                  errorMessage: "公開作品リストの取得に失敗しました",
                }),
              },
            );
            return readOkJson(res);
          },
        }),
    },
    list: {
      query: (args: { sort: PublicWorkListSort }) =>
        infiniteQueryOptions({
          queryKey: workListQueries.public.key(args.sort),
          initialPageParam: undefined as string | undefined,
          queryFn: async ({ pageParam }) => {
            const res = await apiClient["work-lists"].public.$get(
              {
                query: {
                  sort: args.sort,
                  limit: PUBLIC_LIST_PAGE_LIMIT,
                  ...(pageParam !== undefined ? { cursor: pageParam } : {}),
                },
              },
              {
                fetch: apiFetch({
                  errorMessage: "公開作品リストの取得に失敗しました",
                }),
              },
            );
            return readOkJson(res);
          },
          getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
        }),
    },
  },
  shared: {
    key: (token: string) => [...workListQueries.all, "shared", token] as const,
    query: (args: { token: string }) =>
      queryOptions({
        queryKey: workListQueries.shared.key(args.token),
        queryFn: async () => {
          const res = await apiClient.share["work-lists"][":token"].$get(
            { param: { token: args.token } },
            {
              fetch: apiFetch({
                allowGuest: true,
                errorMessage: "共有された作品リストの取得に失敗しました",
              }),
            },
          );
          const body = await res.json();
          if (typeof body !== "object" || body === null || !("items" in body)) {
            throw new ApiRequestError(res.status, "unexpected_response");
          }
          return body as SharedWorkListResponse;
        },
      }),
  },
} as const;
