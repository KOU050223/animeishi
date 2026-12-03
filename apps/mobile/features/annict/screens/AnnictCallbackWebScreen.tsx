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
} from "@/features/annict";
import { exchangeAnnictWebCallback } from "@/features/annict/useAnnictConnect.web";
import { refetchWorksAfterAnnictConnect } from "@/features/annict/afterConnect";
import { clerkSessionToken } from "@/lib/api";

// 連携完了後に戻す画面。作品検索から連携する導線が主のためアニメ一覧へ戻す。
const RETURN_PATH = "/(tabs)/library?section=anime";

type Phase =
  | { kind: "processing" }
  | { kind: "success" }
  | { kind: "error"; reason: string };

/**
 * Annict OAuth の Web コールバック着地ルート（/annict、Web 専用）。
 *
 * authorize 後に `https://<host>/annict?code=...&state=...` へ戻る。sessionStorage
 * の state と照合し、exchange(mode:web) を叩いてサーバー(D1)にトークンを暗号化
 * 保存する。成功後は連携元画面へ戻す。ネイティブは annict.native.tsx が担う。
 */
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

/**
 * コールバック URL の code を交換し、表示すべき結果を返す。
 * 別オリジンへ中継したときは画面を切り替えないため null を返す。
 */
async function completeAnnictWebCallback(
  queryClient: QueryClient,
  getUserId: () => string | null | undefined,
): Promise<Phase | null> {
  // 登録済みの正規 redirect_uri で受け取った code を、state に埋め込まれた
  // 本来のオリジン（プレビュー等）へ中継する。state が sessionStorage にあるのは
  // 戻り先側なので、ここでは照合せず許可済みオリジンへそのまま転送するだけ。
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
    // ファネル計測（issue #64）の oauth_result にハッシュ化して使う。
    { getUserId },
  );
  if (result.status !== "success") {
    return {
      kind: "error",
      reason: result.status === "error" ? result.reason : "unexpected",
    };
  }
  // 連携状態を再取得させてから元画面へ戻す。評価クエリも捨てる —
  // 連携後は Annict レビュー由来の初期評価（annictRating）を GET で
  // 拾えるため（issue #416 レビュー）。キーは useWorkRating の
  // WORK_RATING_QUERY_KEY と一致させる（import すると循環参照になる）。
  // 実績クエリも捨てる — 今期完走は Annict トークンが無いと判定不可
  // で返るため（issue #415）。キーは useAchievements の
  // ACHIEVEMENTS_QUERY_KEY と一致。
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: ANNICT_CONNECTION_QUERY_KEY,
    }),
    queryClient.invalidateQueries({ queryKey: ["work-ratings"] }),
    queryClient.invalidateQueries({ queryKey: ["achievements"] }),
    refetchWorksAfterAnnictConnect(queryClient),
  ]);
  return { kind: "success" };
}
