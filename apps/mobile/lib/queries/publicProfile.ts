import { queryOptions } from "@tanstack/react-query";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { ApiRequestError } from "@mobile/lib/apiError";
import {
  publicProfileKeys,
  type PublicProfile,
} from "@mobile/features/user/publicProfile";

const PUBLIC_PROFILE_TIMEOUT_MS = 10_000;

async function fetchPublicProfile(uid: string): Promise<PublicProfile> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    PUBLIC_PROFILE_TIMEOUT_MS,
  );
  try {
    const res = await apiClient.user[":uid"].$get(
      { param: { uid } },
      {
        fetch: apiFetch({
          allowGuest: true,
          errorMessage: "プロフィールの取得に失敗しました",
        }),
        init: { signal: controller.signal },
      },
    );
    const body = await res.json();
    if (typeof body !== "object" || !("id" in body)) {
      throw new ApiRequestError(res.status, "unexpected_response");
    }
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchPublicProfileByHandle(
  handle: string,
): Promise<PublicProfile> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    PUBLIC_PROFILE_TIMEOUT_MS,
  );
  try {
    const res = await apiClient.user["by-handle"][":handle"].$get(
      { param: { handle } },
      {
        fetch: apiFetch({
          allowGuest: true,
          errorMessage: "プロフィールの取得に失敗しました",
        }),
        init: { signal: controller.signal },
      },
    );
    const body = await res.json();
    if (typeof body !== "object" || !("id" in body)) {
      throw new ApiRequestError(res.status, "unexpected_response");
    }
    return body;
  } finally {
    clearTimeout(timeout);
  }
}

export const publicProfileQueries = {
  detail: {
    query: (args: { uid: string; viewerId: string | null | undefined }) =>
      queryOptions({
        queryKey: publicProfileKeys.detail(args.uid, args.viewerId),
        queryFn: () => fetchPublicProfile(args.uid),
        retry: false,
      }),
  },

  lookup: {
    query: (args: {
      uid?: string | undefined;
      handle?: string | undefined;
      viewerId: string | null | undefined;
    }) => {
      const kind = args.handle ? "handle" : "uid";
      const value = args.handle ?? args.uid ?? "";
      return queryOptions({
        queryKey: publicProfileKeys.lookup(kind, value, args.viewerId),
        queryFn: () =>
          args.handle
            ? fetchPublicProfileByHandle(args.handle)
            : fetchPublicProfile(value),
        retry: false,
      });
    },
  },
} as const;
