import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { tierListQueries } from "@mobile/lib/queries/tierLists";
import type {
  PublicTierListsResponse,
  PublicTierListsSort,
} from "@mobile/lib/queries/tierLists";

export const PUBLIC_TIER_LISTS_KEY = tierListQueries.public.all;
const publicTierListsQueryKey = tierListQueries.public.key;
const publicTierListQueryKey = tierListQueries.public.detail.key;

export type {
  PublicTierListItem,
  PublicTierListsResponse,
  PublicTierListsSort,
} from "@mobile/lib/queries/tierLists";

export function usePublicTierLists(sort: PublicTierListsSort) {
  const { isSignedIn } = useAuth();

  return useInfiniteQuery({
    ...tierListQueries.public.list.query({ sort }),
    enabled: !!isSignedIn,
  });
}

export function usePublicTierList(id: number | null) {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...tierListQueries.public.detail.query({ id: id ?? 0 }),
    enabled: !!isSignedIn && id !== null,
  });
}

/** 共有リンク（/share/tier-lists/:token）の Tier 表。サインインしていなくても取れる。 */
export function useSharedTierList(token: string | null) {
  return useQuery({
    ...tierListQueries.shared.query({ token: token ?? "" }),
    enabled: token !== null,
  });
}

export function useToggleTierListLike() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: number; like: boolean }) => {
      const fetch = apiFetch({
        onHttpError: async (errorRes) => {
          if (errorRes.status === 429) {
            const code = await readApiErrorCode(errorRes);
            return new ApiRequestError(
              errorRes.status,
              apiErrorMessage(code) ?? "いいねの更新に失敗しました",
              code,
              readRetryAfterSeconds(errorRes),
            );
          }
          return new ApiRequestError(
            errorRes.status,
            "いいねの更新に失敗しました",
          );
        },
      });
      const param = { id: String(input.id) };
      const res = input.like
        ? await apiClient["tier-lists"][":id"].like.$put({ param }, { fetch })
        : await apiClient["tier-lists"][":id"].like.$delete(
            { param },
            { fetch },
          );
      return readOkJson(res);
    },
    onSuccess: (data, input) => {
      for (const sort of ["likes", "new"] as const) {
        queryClient.setQueryData(
          publicTierListsQueryKey(sort),
          (prev: { pages: PublicTierListsResponse[] } | undefined) =>
            prev
              ? {
                  ...prev,
                  pages: prev.pages.map((page) => ({
                    ...page,
                    items: page.items.map((item) =>
                      item.id === input.id
                        ? {
                            ...item,
                            likeCount: data.likeCount,
                            likedByMe: data.likedByMe,
                          }
                        : item,
                    ),
                  })),
                }
              : prev,
        );
      }
      queryClient.setQueryData(
        publicTierListQueryKey(input.id),
        (prev: { likeCount: number; likedByMe: boolean } | undefined) =>
          prev
            ? {
                ...prev,
                likeCount: data.likeCount,
                likedByMe: data.likedByMe,
              }
            : prev,
      );
    },
  });
}

export function useReportTierList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: number; reason: string }) => {
      const res = await apiClient["tier-lists"][":id"].report.$post(
        {
          param: { id: String(input.id) },
          json: { reason: input.reason },
        },
        {
          fetch: apiFetch({
            onHttpError: async (errorRes) => {
              if (errorRes.status === 429) {
                const code = await readApiErrorCode(errorRes);
                return new ApiRequestError(
                  errorRes.status,
                  apiErrorMessage(code) ?? "通報の送信回数が上限に達しました",
                  code,
                  readRetryAfterSeconds(errorRes),
                );
              }
              return new ApiRequestError(errorRes.status, "通報に失敗しました");
            },
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PUBLIC_TIER_LISTS_KEY });
    },
  });
}
