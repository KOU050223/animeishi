import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@/lib/apiError";
import { apiErrorMessage } from "@/lib/apiErrorMessages";
import {
  publicUserQueries,
  type PublicUsersResponse,
  type PublicUsersSort,
} from "@/lib/queries/users";

export const PUBLIC_USERS_KEY = publicUserQueries.all;
const publicUsersQueryKey = (sort: PublicUsersSort) =>
  publicUserQueries.key(sort);

export type { PublicUsersSort, PublicUserItem } from "@/lib/queries/users";

export function usePublicUsers(sort: PublicUsersSort) {
  const { isSignedIn } = useAuth();

  return useInfiniteQuery({
    ...publicUserQueries.list.query({ sort }),
    enabled: !!isSignedIn,
  });
}

export function useToggleUserLike() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: string; like: boolean }) => {
      const param = { id: input.id };
      const fetcher = apiFetch({
        onHttpError: async (res) => {
          const status = res.status;
          if (status === 429) {
            const code = await readApiErrorCode(res);
            return new ApiRequestError(
              status,
              apiErrorMessage(code) ?? "いいねの更新に失敗しました",
              code,
              readRetryAfterSeconds(res),
            );
          }
          return new ApiRequestError(status, "いいねの更新に失敗しました");
        },
      });
      const res = input.like
        ? await apiClient.users[":id"].like.$put({ param }, { fetch: fetcher })
        : await apiClient.users[":id"].like.$delete(
            { param },
            { fetch: fetcher },
          );
      return res.json() as Promise<{
        likeCount: number;
        likedByMe: boolean;
      }>;
    },
    onSuccess: (data, input) => {
      for (const sort of ["likes", "new"] as const) {
        queryClient.setQueryData(
          publicUsersQueryKey(sort),
          (prev: { pages: PublicUsersResponse[] } | undefined) =>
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
    },
  });
}
