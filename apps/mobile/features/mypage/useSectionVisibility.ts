import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { PROFILE_QUERY_KEY } from "@mobile/features/me/useProfile";
import { publicProfileKeys } from "@mobile/features/user/publicProfile";
import type { VisibilityInput } from "./visibility";

/** マイページのセクションごとの公開範囲を変える。指定したものだけ変わる */
export function useUpdateSectionVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: VisibilityInput) => {
      await apiClient.me.profile.visibility.$put(
        { json: input },
        {
          fetch: apiFetch({ errorMessage: "公開設定の更新に失敗しました" }),
        },
      );
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: publicProfileKeys.all }),
      ]);
    },
  });
}
