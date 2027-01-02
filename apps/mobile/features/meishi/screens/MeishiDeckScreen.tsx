import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import { BackButton } from "@mobile/components/ui";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { alert, confirm } from "@mobile/lib/dialog";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { MEISHI_ASPECT_RATIO } from "@mobile/features/meishi/defaults";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { loadMeishiLibrary } from "@mobile/features/meishi/storage";
import { usePublicMeishiSnapshot } from "@mobile/features/meishi/publicSnapshot/usePublicMeishiSnapshot";
import { useFavoriteIdsQuery } from "@mobile/features/favorites/useFavorites";
import { useWatchHistoryIndex } from "@mobile/features/watch-history/useWatchHistory";
import { useAchievements } from "@mobile/features/achievements/useAchievements";
import { useAnalysis } from "@mobile/features/analysis/useAnalysis";
import { toMeishiAnalysis } from "@mobile/features/meishi/analysisBadge";
import { buildMeishiAnimeContext } from "@mobile/features/meishi/animeContext";
import { buildWorkImageUrl } from "@mobile/lib/workImageUrl";
import type { MeishiCardData } from "@mobile/features/meishi/types";
import { useProfile } from "@mobile/features/me/useProfile";
import { useThemeColors } from "@mobile/lib/theme";
import type { ThemeColors } from "@mobile/lib/theme";

export function MeishiDeckScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const { data: profile } = useProfile();
  const { data: favorites } = useFavoriteIdsQuery();
  const { data: watchHistory } = useWatchHistoryIndex();
  const { data: achievements } = useAchievements();
  const { data: analysis } = useAnalysis();
  const {
    cards,
    defaultCard,
    loaded,
    isAtCardLimit,
    limitExceededOnSync,
    pendingSnapshotRepublish,
    clearPendingSnapshotRepublish,
    duplicateCard,
    removeCard,
    setDefault,
    reload,
  } = useMeishiLibrary();
  const [menuCard, setMenuCard] = useState<MeishiCardData | null>(null);
  const [publishDocument, setPublishDocument] = useState<
    MeishiCardData["document"] | null
  >(null);
  const snapshotContext = {
    profile: {
      username: profile?.username,
      bio: profile?.bio,
      favoriteQuote: profile?.favoriteQuote,
      profileImageUrl: profile?.profileImageUrl,
      profileUrl: buildProfileUrl(profile?.id),
    },
    ...buildMeishiAnimeContext({
      favorites: favorites?.annictWorkIds.map((id) => ({
        hostedImageUrl: buildWorkImageUrl(id),
      })),
      watchHistory: watchHistory?.items.map((item) => ({
        hostedImageUrl: buildWorkImageUrl(item.annictWorkId),
        state: item.state,
      })),
    }),
    achievements: achievements?.achievements,
    analysis: toMeishiAnalysis(analysis?.analysis),
  };
  const { publish, clear, snapshotElement } = usePublicMeishiSnapshot(
    publishDocument,
    snapshotContext,
  );
  const publishPending = useRef(false);
  const initialSnapshotStarted = useRef(false);
  useEffect(() => {
    if (!publishPending.current || !publishDocument) return;
    publishPending.current = false;
    void publish()
      .then(() => {
        if (initialSnapshotStarted.current) {
          initialSnapshotStarted.current = false;
          return clearPendingSnapshotRepublish?.();
        }
      })
      .catch((error: unknown) => {
        initialSnapshotStarted.current = false;
        console.warn("Public meishi snapshot upload failed", error);
      });
  }, [publishDocument, publish, clearPendingSnapshotRepublish]);

  useEffect(() => {
    if (
      !pendingSnapshotRepublish ||
      !defaultCard ||
      !profile ||
      initialSnapshotStarted.current
    ) {
      return;
    }
    initialSnapshotStarted.current = true;
    publishPending.current = true;
    setPublishDocument(defaultCard.document);
  }, [pendingSnapshotRepublish, defaultCard, profile]);

  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/card");
  };

  const openCard = (card: MeishiCardData) =>
    router.push({ pathname: "/meishi/[id]", params: { id: card.id } });
  const editCard = (card: MeishiCardData) =>
    router.push({ pathname: "/meishi/edit", params: { id: card.id } });
  const createCard = () =>
    router.push({ pathname: "/meishi/edit", params: { create: "1" } });

  const showSaveFailed = () =>
    alert(
      t("名刺を保存できませんでした"),
      t("処理に失敗しました。もう一度お試しください"),
      {
        okLabel: "OK",
      },
    );

  const confirmDelete = (card: MeishiCardData) =>
    confirm(
      t("名刺を削除"),
      t("削除した名刺は元に戻せません"),
      () =>
        void (async () => {
          const before = await loadMeishiLibrary();
          try {
            await removeCard(card.id);
          } catch {
            showSaveFailed();
            return;
          }
          const after = await loadMeishiLibrary();
          if (before?.defaultCardId === after?.defaultCardId) return;
          const next = after?.cards.find(
            (candidate) => candidate.id === after.defaultCardId,
          );
          if (next) {
            publishPending.current = true;
            setPublishDocument(next.document);
          } else {
            await clear();
          }
        })().catch((error: unknown) =>
          console.warn("Public meishi snapshot update failed", error),
        ),
      {
        confirmLabel: t("削除する"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "bottom", "left", "right"]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <BackButton onPress={handleBack} accessibilityLabel={t("戻る")} />
        <Text style={styles.headerTitle}>{t("名刺一覧")}</Text>
        <View style={styles.headerSpacer} />
      </View>

      {!loaded ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryText} />
        </View>
      ) : cards.length === 0 ? (
        <View style={[styles.center, { padding: 24 }]}>
          <Text style={styles.emptyText}>{t("まだ名刺がありません")}</Text>
          <Pressable
            onPress={createCard}
            style={styles.createButton}
            accessibilityRole="button"
            accessibilityLabel={t("新しい名刺を作る")}
          >
            <Text style={styles.createButtonText}>{t("新しい名刺を作る")}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={cards}
          numColumns={2}
          keyExtractor={(card) => card.id}
          contentContainerStyle={styles.grid}
          ListHeaderComponent={
            <View>
              {limitExceededOnSync ? (
                <View
                  style={styles.limitNotice}
                  testID="meishi-limit-exceeded-banner"
                >
                  <Text style={styles.limitNoticeText}>
                    {t(
                      "名刺の上限（{{max}} 枚）を超えたため、一部の名刺はこの端末にのみ保存されています。不要な名刺を削除すると同期されます",
                      { max: MEISHI_MAX_CARDS },
                    )}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.defaultHelp}>
                {t(
                  "既定の名刺はマイページに表示されます。プロフィール用 QR は公開プロフィールを開き、画像共有は編集中の名刺を使います",
                )}
              </Text>
            </View>
          }
          renderItem={({ item: card }) => (
            <View style={styles.cell}>
              <Pressable
                onPress={() => openCard(card)}
                accessibilityRole="button"
                accessibilityLabel={t("{{name}}を開く", { name: card.name })}
              >
                <MeishiCard
                  username={profile?.username}
                  bio={profile?.bio}
                  favoriteQuote={profile?.favoriteQuote}
                  profileImageUrl={profile?.profileImageUrl}
                  profileUrl={buildProfileUrl(profile?.id)}
                  document={card.document}
                />
              </Pressable>
              <View style={styles.cellFooter}>
                <View style={styles.nameRow}>
                  <Text style={styles.cardName} numberOfLines={1}>
                    {card.name}
                  </Text>
                  {card.id === defaultCard?.id ? (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>{t("既定")}</Text>
                    </View>
                  ) : null}
                  {card.revision === undefined && card.pendingSync ? (
                    <View style={styles.unsyncedBadge}>
                      <Text style={styles.unsyncedBadgeText}>
                        {t("未同期")}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => setMenuCard(card)}
                  style={styles.menuButton}
                  accessibilityRole="button"
                  accessibilityLabel={t("{{name}}のメニュー", {
                    name: card.name,
                  })}
                  hitSlop={8}
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={18}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
            </View>
          )}
          ListFooterComponent={
            <View style={styles.newCardCell}>
              <Pressable
                onPress={createCard}
                disabled={isAtCardLimit}
                style={[
                  styles.newCardTile,
                  isAtCardLimit && styles.newCardTileDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("新しい名刺を作る")}
                accessibilityState={{ disabled: isAtCardLimit }}
              >
                <Ionicons name="add" size={28} color={colors.textMuted} />
                <Text style={styles.newCardText}>{t("新しい名刺")}</Text>
                {isAtCardLimit ? (
                  <Text style={styles.limitReasonText}>
                    {t("上限（{{max}} 枚）に達しています", {
                      max: MEISHI_MAX_CARDS,
                    })}
                  </Text>
                ) : null}
              </Pressable>
            </View>
          }
        />
      )}

      <BottomSheet
        visible={menuCard !== null}
        onClose={() => setMenuCard(null)}
        scrimAccessibilityLabel={t("メニューを閉じる")}
      >
        {menuCard ? (
          <View style={styles.sheetBody}>
            <Text style={styles.sheetTitle}>{menuCard.name}</Text>
            <SheetItem
              label={t("全画面で見る")}
              onPress={() => {
                const card = menuCard;
                setMenuCard(null);
                openCard(card);
              }}
              styles={styles}
            />
            <SheetItem
              label={t("編集する")}
              onPress={() => {
                const card = menuCard;
                setMenuCard(null);
                editCard(card);
              }}
              styles={styles}
            />
            <SheetItem
              label={t("複製する")}
              disabled={isAtCardLimit}
              subtitle={
                isAtCardLimit
                  ? t("上限（{{max}} 枚）に達しています", {
                      max: MEISHI_MAX_CARDS,
                    })
                  : undefined
              }
              onPress={() => {
                const card = menuCard;
                setMenuCard(null);
                void duplicateCard(card.id).catch(showSaveFailed);
              }}
              styles={styles}
            />
            {menuCard.id !== defaultCard?.id ? (
              <SheetItem
                label={t("既定にする")}
                onPress={() => {
                  const card = menuCard;
                  setMenuCard(null);
                  void setDefault(card.id).then(() => {
                    publishPending.current = true;
                    setPublishDocument(card.document);
                  }, showSaveFailed);
                }}
                styles={styles}
              />
            ) : null}
            <SheetItem
              label={t("削除する")}
              destructive
              onPress={() => {
                const card = menuCard;
                setMenuCard(null);
                confirmDelete(card);
              }}
              styles={styles}
            />
          </View>
        ) : null}
      </BottomSheet>
      {snapshotElement}
    </SafeAreaView>
  );
}

function SheetItem({
  label,
  subtitle,
  onPress,
  destructive,
  disabled,
  styles,
}: {
  label: string;
  subtitle?: string | undefined;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  styles: DeckStyles;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.sheetItem, disabled && styles.sheetItemDisabled]}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <Text
        style={[styles.sheetItemText, destructive && styles.sheetItemDanger]}
      >
        {label}
      </Text>
      {subtitle ? (
        <Text style={styles.sheetItemSubtitle}>{subtitle}</Text>
      ) : null}
    </Pressable>
  );
}

type DeckStyles = ReturnType<typeof createStyles>;

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 14, fontWeight: "600", color: colors.text },
    headerSpacer: { width: 40 },
    grid: { padding: 8 },
    defaultHelp: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 18,
      paddingHorizontal: 8,
      paddingVertical: 8,
    },
    limitNotice: {
      marginHorizontal: 8,
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    limitNoticeText: {
      color: colors.text,
      fontSize: 12,
      lineHeight: 18,
    },
    cell: { flex: 1, padding: 8 },
    // ListFooterComponent は全幅になるため、1 セル分の見た目に合わせて半分に
    newCardCell: { width: "50%", padding: 8 },
    cellFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 6,
    },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexShrink: 1,
    },
    cardName: { fontSize: 13, fontWeight: "600", color: colors.text },
    defaultBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    defaultBadgeText: {
      fontSize: 10,
      fontWeight: "700",
      color: colors.onPrimary,
    },
    unsyncedBadge: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    unsyncedBadgeText: {
      fontSize: 10,
      fontWeight: "600",
      color: colors.textMuted,
    },
    menuButton: { padding: 4 },
    newCardTile: {
      aspectRatio: MEISHI_ASPECT_RATIO,
      borderRadius: 16,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 8,
    },
    newCardTileDisabled: {
      opacity: 0.45,
    },
    newCardText: { fontSize: 13, fontWeight: "600", color: colors.textMuted },
    limitReasonText: {
      fontSize: 11,
      color: colors.textMuted,
      textAlign: "center",
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
      marginBottom: 16,
    },
    createButton: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: colors.primary,
    },
    createButtonText: {
      color: colors.onPrimary,
      fontWeight: "600",
      fontSize: 15,
    },
    sheetBody: { paddingBottom: 8 },
    sheetTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textMuted,
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    sheetItem: {
      paddingHorizontal: 20,
      paddingVertical: 14,
    },
    sheetItemDisabled: { opacity: 0.45 },
    sheetItemText: { fontSize: 16, color: colors.text },
    sheetItemSubtitle: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    sheetItemDanger: { color: colors.danger },
  });
}
