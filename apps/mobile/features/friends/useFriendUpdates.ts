import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { friendQueries } from "@mobile/lib/queries/friends";

export type { FriendUpdateItem } from "@mobile/lib/queries/friends";

export function useFriendUpdates(
  friendId: string | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendQueries.updates.query({ userId: userId ?? null, friendId }),
    enabled: enabled && !!isSignedIn && !!userId && !!friendId,
  });
}
