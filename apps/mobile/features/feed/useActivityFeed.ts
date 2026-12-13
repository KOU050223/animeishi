import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import {
  activityFeedQueries,
  type ActivityFeedItem,
} from "@mobile/lib/queries/activity";

export type { ActivityFeedItem };

export const ACTIVITY_FEED_QUERY_KEY = activityFeedQueries.all;

export function useActivityFeed() {
  const { isSignedIn, userId } = useAuth();

  return useInfiniteQuery({
    ...activityFeedQueries.list.query({ userId }),
    enabled: !!isSignedIn && !!userId,
  });
}
