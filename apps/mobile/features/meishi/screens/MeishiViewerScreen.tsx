import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { BackButton } from "@mobile/components/ui";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { useMeishiPrintExport } from "@mobile/features/meishi/printExport";
import { useMeishiRenderContext } from "@mobile/features/meishi/useMeishiRenderContext";
import { useProfile } from "@mobile/features/me/useProfile";
import { useThemeColors } from "@mobile/lib/theme";
import { useSocialLinks } from "@mobile/features/social-links/socialLinks";
import { SocialLinksList } from "@mobile/features/social-links/components/SocialLinksList";
import type { ThemeColors } from "@mobile/lib/theme";

export type MeishiViewerScreenParams = { id: string };

export function MeishiViewerScreen({
  params,
}: {
  params: MeishiViewerScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const { id } = params;
  const { cards, loaded, reload } = useMeishiLibrary();
  const { data: profile } = useProfile();
  const { data: socialLinks } = useSocialLinks();

  const cardProfile = {
    username: profile?.username,
    bio: profile?.bio,
    favoriteQuote: profile?.favoriteQuote,
    profileImageUrl: profile?.profileImageUrl,
    profileUrl: buildProfileUrl(profile?.id),
  };
  const context = useMeishiRenderContext(cardProfile);

  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const card = cards.find((c) => c.id === id) ?? null;

  const {
    exportPrintImages,
    isExporting: isPrintExporting,
    snapshotElement: printSnapshotElement,
  } = useMeishiPrintExport({ document: card?.document, context });

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/meishi");
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.canvasBackdrop }}
      edges={["top", "bottom", "left", "right"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <BackButton onPress={handleBack} accessibilityLabel={t("戻る")} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {card?.name ?? t("名刺")}
        </Text>
        {card ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/meishi/edit",
                params: { id: card.id },
              })
            }
            style={styles.headerBtn}
            accessibilityRole="button"
            accessibilityLabel={t("名刺を編集")}
          >
            <Ionicons name="create-outline" size={18} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {!loaded ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryText} />
        </View>
      ) : card ? (
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
        >
          <View style={styles.cardWrapper}>
            <MeishiCard
              username={profile?.username}
              bio={profile?.bio}
              favoriteQuote={profile?.favoriteQuote}
              profileImageUrl={profile?.profileImageUrl}
              profileUrl={buildProfileUrl(profile?.id)}
              document={card.document}
              zoomable
            />
          </View>
          <Pressable
            onPress={() => void exportPrintImages()}
            disabled={isPrintExporting}
            style={[styles.printButton, isPrintExporting && { opacity: 0.5 }]}
            accessibilityRole="button"
            accessibilityLabel={t("印刷用に書き出す")}
            testID="meishi-print-export"
          >
            <Ionicons
              name="print-outline"
              size={16}
              color={colors.primaryText}
            />
            <Text style={styles.printButtonText}>
              {isPrintExporting ? t("書き出し中...") : t("印刷用に書き出す")}
            </Text>
          </Pressable>
          <SocialLinksList links={socialLinks?.items ?? []} />
        </ScrollView>
      ) : (
        <View style={[styles.center, { padding: 24 }]}>
          <Text style={styles.emptyText}>
            {t("この名刺は見つかりませんでした")}
          </Text>
        </View>
      )}
      {printSnapshotElement}
    </SafeAreaView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: "600",
      color: colors.text,
      textAlign: "center",
    },
    headerBtn: { width: 40, alignItems: "center", paddingVertical: 6 },
    headerSpacer: { width: 40 },
    body: {
      flex: 1,
    },
    bodyContent: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: 12,
    },
    cardWrapper: {
      width: "100%",
      maxWidth: 720,
      borderRadius: 16,
      boxShadow: "0px 6px 16px rgba(0, 0, 0, 0.15)",
    },
    printButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 16,
      marginBottom: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    printButtonText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.primaryText,
    },
    emptyText: { fontSize: 14, color: colors.textMuted },
  });
}
