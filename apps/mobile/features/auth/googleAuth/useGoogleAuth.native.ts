import { useEffect } from "react";
import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as AuthSession from "expo-auth-session";
import { useSSO } from "@clerk/expo";
import type { GoogleAuthResult, UseGoogleAuth } from "./types";

// アプリがバックグラウンド/終了していた間に認証セッションが完了していた場合に
// ブラウザを閉じて結果を回収する（Android ではリダイレクトがアプリ側へ
// 届くため必要）。呼び出しはモジュール読み込み時の 1 度でよい。
WebBrowser.maybeCompleteAuthSession();

function useWarmUpBrowser() {
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);
}

function googleRedirectUrl(): string {
  try {
    return AuthSession.makeRedirectUri({ path: "sso-callback" });
  } catch {
    return "animeishi://sso-callback";
  }
}

export const useGoogleAuth: UseGoogleAuth = () => {
  useWarmUpBrowser();
  const { startSSOFlow } = useSSO();

  const startGoogleAuth = async (): Promise<GoogleAuthResult> => {
    const { createdSessionId, authSessionResult, signUp } = await startSSOFlow({
      strategy: "oauth_google",
      redirectUrl: googleRedirectUrl(),
    });

    if (createdSessionId) {
      const isNewUser = signUp?.status === "complete";
      return {
        status: "session-created",
        sessionId: createdSessionId,
        isNewUser,
      };
    }
    if (
      authSessionResult?.type === "cancel" ||
      authSessionResult?.type === "dismiss"
    ) {
      return { status: "cancelled" };
    }
    return { status: "incomplete" };
  };

  return { startGoogleAuth };
};
