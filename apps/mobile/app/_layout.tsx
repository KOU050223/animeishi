import "../global.css";
import "@mobile/lib/i18n";
import { initObservability, wrapWithSentry } from "@mobile/lib/observability";
import { configureObserve, wrapWithObserveRoot } from "@mobile/lib/observe";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ClerkProvider, useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { tokenCache } from "@mobile/features/auth/tokenCache";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
} from "expo-router";
import { useEffect } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { RootErrorBoundary } from "@mobile/components/RootErrorBoundary";
import { AchievementCelebrationHost } from "@mobile/features/achievements/components/AchievementCelebrationHost";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import {
  queryClient,
  asyncStoragePersister,
  queryCacheBuster,
  persistDehydrateOptions,
} from "@mobile/lib/queryClient";
import { useClearQueryCacheOnSignOut } from "@mobile/features/auth/useSignOut";
import { usePostAuthFlowStore } from "@mobile/features/auth/postAuthFlow";
import { useThemeColors } from "@mobile/lib/theme";
import { useStackHeaderOptions } from "@mobile/lib/theme/stackHeaderOptions";
import { useEventTrackingContext } from "@mobile/lib/useEventTrackingContext";
import { useAppOpenTracking } from "@mobile/lib/useAppOpenTracking";
import { useGuestCtaReturn } from "@mobile/features/auth/guestCta";
import { useProfile } from "@mobile/features/me/useProfile";
import { useExchangeQueueSync } from "@mobile/features/friends/useExchangeQueueSync";
import { useMeishiSync } from "@mobile/features/meishi/useMeishiSync";
import { guestLandingPath } from "@mobile/features/auth/guestLandingRoute";
import { WorkDetailProvider } from "@mobile/features/works/components/WorkDetailProvider";
import { ForceUpdateGate } from "@mobile/features/force-update";
import { shouldDeferRouteRender } from "@mobile/lib/staticRendering/shouldDeferRouteRender";
import { WebAppShell } from "@mobile/components/layout/web-shell";

initObservability();
// EAS Observe の設定も画面マウント前に済ませる（integrations の変更は
// マウント後だと例外になる）。Expo Go 等では no-op（lib/observe.ts 参照）。
configureObserve();

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error(
    "Clerk publishable key が設定されていません。.env に EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY を設定してください。",
  );
}

function AuthGuard() {
  const { isLoaded, isSignedIn } = useAuth();
  const { t } = useTranslation();
  const segments = useSegments();
  const router = useRouter();
  const colors = useThemeColors();
  const headerOptions = useStackHeaderOptions();
  const postAuthFlow = usePostAuthFlowStore((s) => s.state);
  const profileQuery = useProfile();
  useEventTrackingContext();
  useAppOpenTracking();
  useGuestCtaReturn();
  useExchangeQueueSync();
  useMeishiSync();
  useClearQueryCacheOnSignOut();

  useEffect(() => {
    if (!isLoaded) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inPublicGroup =
      segments[0] === "welcome" ||
      segments[0] === "user" ||
      segments[0] === "[handle]" ||
      segments[0] === "annict" ||
      segments[0] === "privacy" ||
      segments[0] === "terms" ||
      segments[0] === "support" ||
      segments[0] === "incoming-share" ||
      segments[0] === "share" ||
      segments[0] === "season" ||
      (__DEV__ && segments.join("/") === "dev/design-system");

    const guestLanding = guestLandingPath(segments);

    const profileMissingHandle =
      isSignedIn && profileQuery.isSuccess && !profileQuery.data?.handle;
    const inHandleSetup = segments[0] === "handle-setup";

    if (!isSignedIn && guestLanding) {
      router.replace(guestLanding);
    } else if (!isSignedIn && !inAuthGroup && !inPublicGroup) {
      router.replace("/(auth)/sign-in");
    } else if (
      profileMissingHandle &&
      !inHandleSetup &&
      segments[0] !== "onboarding" &&
      postAuthFlow === "idle"
    ) {
      router.replace("/handle-setup");
    } else if (isSignedIn && inAuthGroup && postAuthFlow === "idle") {
      router.replace("/");
    }
  }, [
    isLoaded,
    isSignedIn,
    segments,
    router,
    postAuthFlow,
    profileQuery.isSuccess,
    profileQuery.data?.handle,
  ]);

  if (shouldDeferRouteRender(segments[0], isLoaded)) return null;

  return (
    <WebAppShell>
      <Stack
        screenOptions={{
          ...headerOptions,
          // Web の画面モジュールは遅延読み込みされ、解決前は画面側の
          // <Stack.Screen options> がまだ効かない。title 未指定だと
          // React Navigation が route.name（"event/[slug]" 等）を
          // ヘッダーに出してしまうため、既定のタイトルを持たせる
          // （issue #525）。各画面の options が読み込み後に上書きする。
          title: t("読み込み中..."),
          // ルート Stack は小タイトル画面のみ。バーの背景を画面背景に揃える
          // （ネスト Stack の large title は ThemeProvider のスキームに
          // 追従する純正ブラーを活かすため headerStyle なし）。
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="user/[uid]" />
        <Stack.Screen name="[handle]" />
        <Stack.Screen name="work/[id]" />
        <Stack.Screen name="season/[season]" />
        <Stack.Screen name="incoming-share" options={{ headerShown: false }} />
        <Stack.Screen name="annict" options={{ headerShown: false }} />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="terms" />
        <Stack.Screen name="support" />
        <Stack.Screen name="feedback" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="profile-edit" />
        <Stack.Screen name="qr-exchange" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="activity" />
        <Stack.Screen name="passkey-prompt" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="handle-setup" options={{ headerShown: false }} />
        <Stack.Screen name="meishi/edit" options={{ headerShown: false }} />
        <Stack.Screen name="meishi/index" options={{ headerShown: false }} />
        <Stack.Screen name="meishi/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="tier-lists" />
        <Stack.Screen name="tier-list" options={{ headerShown: false }} />
        <Stack.Screen name="work-lists" />
        <Stack.Screen name="work-list" />
        <Stack.Screen name="season-best" />
        <Stack.Screen name="danime-import" options={{ headerShown: false }} />
        <Stack.Screen
          name="danime-import-review"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="changelog" />
        <Stack.Screen name="notification-settings" />
        <Stack.Screen name="analysis" />
        <Stack.Screen name="achievements" />
      </Stack>
    </WebAppShell>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RootErrorBoundary {...props} />;
}

export default wrapWithObserveRoot(
  wrapWithSentry(function RootLayout() {
    // expo-router の NavigationContainer は theme 未指定だと DefaultTheme
    // （light）で固定される。渡さないとネイティブヘッダーがダーク時も
    // 白いままになるため、スキームに応じて ThemeProvider を被せる。
    const colorScheme = useColorScheme();
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="auto" />
        <SafeAreaProvider>
          <ClerkProvider
            publishableKey={publishableKey}
            {...(tokenCache !== undefined ? { tokenCache } : {})}
          >
            <PersistQueryClientProvider
              client={queryClient}
              persistOptions={{
                persister: asyncStoragePersister,
                buster: queryCacheBuster,
                dehydrateOptions: persistDehydrateOptions,
              }}
            >
              <ThemeProvider
                value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
              >
                <WorkDetailProvider>
                  <AuthGuard />
                </WorkDetailProvider>
                <AchievementCelebrationHost />
                <ForceUpdateGate />
              </ThemeProvider>
            </PersistQueryClientProvider>
          </ClerkProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }),
);
