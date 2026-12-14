import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

export type NotificationSettings = {
  enabled: boolean;
  friendActivity: boolean;
  friendRequests: boolean;
};

const notificationSettingsKey = (userId: string | null | undefined) =>
  ["notification-settings", userId ?? null] as const;

export function useNotificationSettings() {
  const { isSignedIn, userId } = useAuth();
  return useQuery({
    queryKey: notificationSettingsKey(userId),
    queryFn: async (): Promise<NotificationSettings> =>
      readOkJson(
        await apiClient.me["notification-settings"].$get(
          {},
          {
            fetch: apiFetch({
              errorMessage: "通知の設定を読み込めませんでした",
            }),
          },
        ),
      ),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useUpdateNotificationSettings() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const key = notificationSettingsKey(userId);
  return useMutation({
    mutationFn: async (
      patch: Partial<NotificationSettings>,
    ): Promise<NotificationSettings> =>
      readOkJson(
        await apiClient.me["notification-settings"].$put(
          { json: patch },
          {
            fetch: apiFetch({
              errorMessage: "通知の設定を保存できませんでした",
            }),
          },
        ),
      ),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotificationSettings>(key);
      if (previous) {
        queryClient.setQueryData<NotificationSettings>(key, {
          ...previous,
          ...patch,
        });
      }
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (settings) => queryClient.setQueryData(key, settings),
  });
}
