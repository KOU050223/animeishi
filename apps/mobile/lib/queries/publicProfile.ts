import { queryOptions } from "@tanstack/react-query";
import { clerkSessionToken } from "@mobile/lib/api";
import {
  fetchPublicProfile,
  publicProfileQueryKey,
} from "@mobile/features/user/publicProfile";

export const publicProfileQueries = {
  detail: {
    query: (args: { uid: string; viewerId: string | null | undefined }) =>
      queryOptions({
        queryKey: publicProfileQueryKey(args.uid, args.viewerId),
        queryFn: async () =>
          fetchPublicProfile(args.uid, await clerkSessionToken()),
        retry: false,
      }),
  },
} as const;
