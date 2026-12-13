import { useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@clerk/expo";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  annictErrorKey,
  ANNICT_CONNECTION_QUERY_KEY,
  resolveAnnictRelayTarget,
} from "@mobile/features/annict";
import { exchangeAnnictWebCallback } from "@mobile/features/annict/useAnnictConnect.web";
import { refetchWorksAfterAnnictConnect } from "@mobile/features/annict/afterConnect";
import { clerkSessionToken } from "@mobile/lib/api";
import { ACHIEVEMENTS_QUERY_KEY } from "@mobile/lib/queries/achievements";
import { workRatingQueries } from "@mobile/lib/queries/workRatings";

const RETURN_PATH = "/(tabs)/library?section=anime";

type Phase =
  | { kind: "processing" }
  | { kind: "success" }
  | { kind: "error"; reason: string };

export function AnnictCallbackWebScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ kind: "processing" });
  // code は 1 回しか交換できないため、StrictMode の再マウントでも exchange を
  // 二重実行しないよう Promise を ref に持ち、effect ごとに結果を購読する。
  const exchangeRef = useRef<Promise<Phase | null> | null>(null);
  // /annict 着地直後は Clerk がセッション復元中で userId が未解決なことがある。
  // ファネル計測の user_key は結果確定時の最新値を使いたいため ref 経由で渡す。
  const userIdRef = useRef(userId);
  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  useEffect(() => {
    if (!exchangeRef.current) {
      exchangeRef.current = completeAnnictWebCallback(
        queryClient,
        () => userIdRef.current,
      );
    }
    let ignore = false;
    void exchangeRef.current.then((next) => {
      if (ignore || !next) return;
      setPhase(next);
      if (next.kind === "success") router.replace(RETURN_PATH);
    });
    return () => {
      ignore = true;
    };
  }, [queryClient, router]);

  return (
    <View className="flex-1 items-center justify-center bg-white dark:bg-slate-900 px-8">
      {phase.kind === "processing" && (
        <Text className="text-lg font-semibold text-foreground">
          {t("連携中...")}
        </Text>
      )}
      {phase.kind === "success" && (
        <Text className="text-lg font-semibold text-foreground">
          {t("Annict と連携しました")}
        </Text>
      )}
      {phase.kind === "error" && (
        <View className="items-center">
          <Text className="text-lg font-semibold text-danger mb-4 text-center">
            {t(annictErrorKey(phase.reason))}
          </Text>
          <TouchableOpacity
            className="bg-slate-200 dark:bg-slate-700 rounded-lg px-6 py-3"
            onPress={() => router.replace(RETURN_PATH)}
            accessibilityRole="button"
            accessibilityLabel={t("キャンセル")}
          >
            <Text className="text-secondary font-semibold">
              {t("キャンセル")}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

async function completeAnnictWebCallback(
  queryClient: QueryClient,
  getUserId: () => string | null | undefined,
): Promise<Phase | null> {
  const relayTarget = resolveAnnictRelayTarget(
    window.location.href,
    window.location.origin,
  );
  if (relayTarget) {
    window.location.replace(relayTarget);
    return null;
  }

  const result = await exchangeAnnictWebCallback(
    window.location.href,
    clerkSessionToken,
    { getUserId },
  );
  if (result.status !== "success") {
    return {
      kind: "error",
      reason: result.status === "error" ? result.reason : "unexpected",
    };
  }
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: ANNICT_CONNECTION_QUERY_KEY,
    }),
    queryClient.invalidateQueries({ queryKey: workRatingQueries.all }),
    queryClient.invalidateQueries({ queryKey: ACHIEVEMENTS_QUERY_KEY }),
    refetchWorksAfterAnnictConnect(queryClient),
  ]);
  return { kind: "success" };
}
