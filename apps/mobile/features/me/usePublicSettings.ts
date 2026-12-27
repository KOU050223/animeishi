import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { PROFILE_QUERY_KEY, useProfile } from "@mobile/features/me/useProfile";
import type { PublicSettingVisibility } from "@mobile/features/me/components/PublicSettingsSection";

export function usePublicSettings() {
  const profile = useProfile();
  const queryClient = useQueryClient();
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  // セクションごとの公開範囲の設定画面（#1069）までは、基本情報の公開範囲だけを切り替える
  const profileVisibility: PublicSettingVisibility =
    profile.data?.basicVisibility === "friends" ? "private" : "public";

  async function toggle(key: string, visibility: PublicSettingVisibility) {
    if (pendingKey) return;
    setPendingKey(key);
    // React Compiler は try/finally を扱えずコンポーネントの最適化を諦めるため、
    // 後始末は Promise の finally で行う。
    await (async () => {
      if (key === "profile") {
        await apiClient.me.profile.visibility.$put(
          {
            json: {
              basicVisibility: visibility === "public" ? "public" : "friends",
            },
          },
          {
            fetch: apiFetch({
              errorMessage: "公開設定の更新に失敗しました",
            }),
          },
        );
        await queryClient.invalidateQueries({
          queryKey: PROFILE_QUERY_KEY,
        });
      } else {
        throw new Error(`未知の公開設定キーです: ${key}`);
      }
    })().finally(() => setPendingKey(null));
  }

  return { profileVisibility, pendingKey, toggle };
}
