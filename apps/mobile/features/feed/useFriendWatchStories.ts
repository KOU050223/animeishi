import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { friendWatchStoriesQueries } from "@mobile/lib/queries/friendStories";

export type { FriendWatchStory } from "@mobile/lib/queries/friendStories";

export const FRIEND_WATCH_STORIES_QUERY_KEY = friendWatchStoriesQueries.all;

export function useFriendWatchStories() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendWatchStoriesQueries.list.query({ userId }),
    enabled: !!isSignedIn && !!userId,
  });
}
