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
import { workListQueries } from "@mobile/lib/queries/workLists";
import type {
  PublicWorkListsResponse,
  PublicWorkListSort,
} from "@mobile/lib/queries/workLists";

const workListQueryKey = workListQueries.saved.key;
const workListsQueryKey = workListQueries.list.all;
export const PUBLIC_WORK_LISTS_KEY = workListQueries.public.all;
const publicWorkListsQueryKey = workListQueries.public.key;
const publicWorkListQueryKey = workListQueries.public.detail.key;

export type {
  PublicWorkListItem,
  PublicWorkListSort,
  PublicWorkListsResponse,
} from "@mobile/lib/queries/workLists";

export function useWorkLists() {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...workListQueries.list.query(),
    enabled: !!isSignedIn,
  });
}

export function useWorkListsContaining(annictWorkId: number | null) {
  const { isSignedIn } = useAuth();
  const enabled =
    !!isSignedIn &&
    annictWorkId !== null &&
    Number.isFinite(annictWorkId) &&
    annictWorkId > 0;

  return useQuery({
    ...workListQueries.containing.query({ annictWorkId }),
    enabled,
  });
}

export function useAddWorkToWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { listId: number; annictWorkId: number }) => {
      const res = await apiClient.me["work-lists"][":id"].items.$post(
        {
          param: { id: String(input.listId) },
          json: { annictWorkId: input.annictWorkId },
        },
        {
          fetch: apiFetch({
            errorMessage: "作品リストへの追加に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (data, input) => {
      queryClient.setQueryData(workListQueryKey(input.listId), data);
      void queryClient.invalidateQueries({ queryKey: workListsQueryKey });
    },
  });
}

export function useSavedWorkList(id: number | null) {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...workListQueries.saved.query({ id: id ?? 0 }),
    enabled: !!isSignedIn && id !== null && Number.isFinite(id) && id > 0,
  });
}

export function useSaveWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      id?: number | undefined;
      title: string;
      description?: string | null;
      isPublic?: boolean;
      items: { annictWorkId: number }[];
    }) => {
      const { id, ...json } = input;
      const fetch = apiFetch({
        errorMessage: "作品リストの保存に失敗しました",
      });
      const res = id
        ? await apiClient.me["work-lists"][":id"].$put(
            { param: { id: String(id) }, json },
            { fetch },
          )
        : await apiClient.me["work-lists"].$post({ json }, { fetch });
      return readOkJson(res);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(workListQueryKey(data.id), data);
      void queryClient.invalidateQueries({ queryKey: workListsQueryKey });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_WORK_LISTS_KEY });
    },
  });
}

export function useShareWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.me["work-lists"][":id"].share.$post(
        { param: { id: String(id) } },
        {
          fetch: apiFetch({
            errorMessage: "共有リンクの発行に失敗しました",
          }),
        },
      );
      return readOkJson(res);
    },
    onSuccess: (data, id) => {
      queryClient.setQueryData(
        workListQueryKey(id),
        (prev: { shareToken?: string | null } | undefined) =>
          prev ? { ...prev, shareToken: data.shareToken } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: workListsQueryKey });
    },
  });
}

export function useUnshareWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.me["work-lists"][":id"].share.$delete(
        { param: { id: String(id) } },
        {
          fetch: apiFetch({
            errorMessage: "共有リンクの解除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, id) => {
      queryClient.setQueryData(
        workListQueryKey(id),
        (prev: { shareToken?: string | null } | undefined) =>
          prev ? { ...prev, shareToken: null } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: workListsQueryKey });
    },
  });
}

export function usePublicWorkLists(sort: PublicWorkListSort) {
  const { isSignedIn } = useAuth();

  return useInfiniteQuery({
    ...workListQueries.public.list.query({ sort }),
    enabled: !!isSignedIn,
  });
}

export function usePublicWorkList(id: number | null) {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...workListQueries.public.detail.query({ id: id ?? 0 }),
    enabled: !!isSignedIn && id !== null,
  });
}

/** 共有リンク（/share/work-lists/:token）の作品リスト。サインインしていなくても取れる。 */
export function useSharedWorkList(token: string | null) {
  return useQuery({
    ...workListQueries.shared.query({ token: token ?? "" }),
    enabled: token !== null,
  });
}

export function useToggleWorkListLike() {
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
        ? await apiClient["work-lists"][":id"].like.$put({ param }, { fetch })
        : await apiClient["work-lists"][":id"].like.$delete(
            { param },
            { fetch },
          );
      return readOkJson(res);
    },
    onSuccess: (data, input) => {
      for (const sort of ["likes", "new"] as const) {
        queryClient.setQueryData(
          publicWorkListsQueryKey(sort),
          (prev: { pages: PublicWorkListsResponse[] } | undefined) =>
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
        publicWorkListQueryKey(input.id),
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

export function useReportWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: number; reason: string }) => {
      const res = await apiClient["work-lists"][":id"].report.$post(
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
      void queryClient.invalidateQueries({ queryKey: PUBLIC_WORK_LISTS_KEY });
    },
  });
}

export function useDeleteWorkList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.me["work-lists"][":id"].$delete(
        { param: { id: String(id) } },
        {
          fetch: apiFetch({
            errorMessage: "作品リストの削除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: workListQueryKey(id) });
      void queryClient.invalidateQueries({ queryKey: workListsQueryKey });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_WORK_LISTS_KEY });
    },
  });
}
