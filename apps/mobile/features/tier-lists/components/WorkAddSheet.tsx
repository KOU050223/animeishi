import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { Input } from "@mobile/components/ui";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColors } from "@mobile/lib/theme";
import { WorkImage } from "@mobile/components/anime-list/WorkImage";
import { dedupeWorksById } from "@mobile/features/works/useAnimeList";
import { useWorkSearch } from "@mobile/features/tier-lists/useWorkSearch";
import type { TierItem } from "@mobile/features/tier-lists/types";
import { formatYearSeason } from "@mobile/components/anime-list/animeListUtils";

export function WorkAddSheet({
  visible,
  onClose,
  onAdd,
  existingWorkIds,
  heading,
  description,
  actionLabel,
  scrimAccessibilityLabel,
}: {
  visible: boolean;
  onClose: () => void;
  onAdd: (work: TierItem) => void;
  existingWorkIds: ReadonlySet<number>;
  heading: string;
  description: string;
  actionLabel: string;
  scrimAccessibilityLabel: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [query, setQuery] = useState("");
  const [prevVisible, setPrevVisible] = useState(visible);
  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) setQuery("");
  }

  const search = useWorkSearch(query, visible);

  return (
    <Modal
      transparent
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            alignItems: "center",
          }}
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={scrimAccessibilityLabel}
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          />
          <Pressable
            onPress={() => {}}
            accessibilityRole="none"
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              padding: 16,
              // Modal は全画面を覆うため下端はホームインジケータまで届く。
              // 固定 32 ではホームインジケータ領域に掛かるので inset を足す
              // （issue #462。タブバーではなくウィンドウの inset を使う）。
              paddingBottom: 32 + (initialWindowMetrics?.insets.bottom ?? 0),
              width: "100%",
              maxWidth: 560,
              height: "72%",
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "bold",
                marginBottom: 4,
                color: colors.text,
              }}
            >
              {heading}
            </Text>
            <Text
              style={{
                fontSize: 12,
                color: colors.textMuted,
                marginBottom: 12,
              }}
            >
              {description}
            </Text>
            <Input
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder={t("タイトル・よみがな・英語名で検索")}
              returnKeyType="search"
              testID="work-add-input"
              style={{
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 8,
                padding: 12,
                fontSize: 16,
                color: colors.text,
              }}
            />
            <View style={{ flex: 1, marginTop: 8 }}>
              <WorkSearchResults
                search={search}
                works={dedupeWorksById(search.works)}
                existingWorkIds={existingWorkIds}
                actionLabel={actionLabel}
                onAdd={onAdd}
              />
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("閉じる")}
              testID="work-add-close"
              style={{
                marginTop: 12,
                paddingVertical: 12,
                borderRadius: 8,
                backgroundColor: colors.surfaceMuted,
                alignItems: "center",
              }}
            >
              <Text style={{ fontWeight: "600", color: colors.text }}>
                {t("閉じる")}
              </Text>
            </Pressable>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type WorkSearch = ReturnType<typeof useWorkSearch>;
type SearchWork = WorkSearch["works"][number];

function WorkSearchResults({
  search,
  works,
  existingWorkIds,
  actionLabel,
  onAdd,
}: {
  search: WorkSearch;
  works: SearchWork[];
  existingWorkIds: ReadonlySet<number>;
  actionLabel: string;
  onAdd: (work: TierItem) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const messageStyle = {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center" as const,
    marginTop: 24,
  };
  if (!search.hasQuery) {
    return (
      <Text style={messageStyle}>
        {t("追加する作品のタイトルを入力してください")}
      </Text>
    );
  }
  if (search.works.length === 0 && (search.isFetching || search.resultsStale)) {
    return (
      <View style={{ alignItems: "center", marginTop: 24, gap: 8 }}>
        <ActivityIndicator color={colors.textMuted} />
        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
          {t("検索しています")}
        </Text>
      </View>
    );
  }
  if (search.isError) {
    return (
      <View style={{ alignItems: "center", marginTop: 24, gap: 8 }}>
        <Text style={{ color: colors.danger, fontSize: 13 }}>
          {t("検索に失敗しました")}
        </Text>
        <TouchableOpacity
          onPress={() => search.refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("作品検索を再試行")}
          testID="work-add-retry"
          style={{
            backgroundColor: colors.primary,
            borderRadius: 8,
            paddingHorizontal: 16,
            paddingVertical: 8,
          }}
        >
          <Text style={{ color: colors.onPrimary, fontWeight: "600" }}>
            {t("再試行")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (search.works.length === 0) {
    return <Text style={messageStyle}>{t("見つかりませんでした")}</Text>;
  }
  return (
    <FlatList
      data={works}
      keyExtractor={(item) => String(item.annictWorkId)}
      keyboardShouldPersistTaps="handled"
      ListFooterComponent={
        search.hasMore ? (
          <Text
            style={{
              color: colors.textMuted,
              fontSize: 12,
              textAlign: "center",
              paddingVertical: 12,
            }}
          >
            {t("上位の結果のみを表示しています。タイトルを絞り込んでください")}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <WorkSearchRow
          work={item}
          added={existingWorkIds.has(item.annictWorkId)}
          stale={search.resultsStale}
          actionLabel={actionLabel}
          onAdd={onAdd}
        />
      )}
    />
  );
}

function WorkSearchRow({
  work,
  added,
  stale,
  actionLabel,
  onAdd,
}: {
  work: SearchWork;
  added: boolean;
  stale: boolean;
  actionLabel: string;
  onAdd: (work: TierItem) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const disabled = added || stale;
  const seasonText = formatYearSeason(
    work.seasonYear,
    work.seasonName?.includes("-")
      ? work.seasonName.split("-")[1]
      : work.seasonName,
    t,
  );
  return (
    <TouchableOpacity
      onPress={() =>
        onAdd({
          id: work.annictWorkId,
          title: work.title,
          imageUrl: work.hostedImageUrl,
        })
      }
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t("{{title}}を{{action}}", {
        title: work.title,
        action: actionLabel,
      })}
      accessibilityState={{ disabled }}
      testID={`work-add-item-${work.annictWorkId}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderMuted,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <WorkImage
        uri={work.hostedImageUrl}
        style={{
          width: 36,
          height: 50,
          borderRadius: 4,
          backgroundColor: colors.surfaceMuted,
        }}
        placeholder={
          <View
            style={{
              width: 36,
              height: 50,
              borderRadius: 4,
              backgroundColor: colors.surfaceMuted,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="film-outline" size={14} color={colors.textMuted} />
          </View>
        }
      />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, color: colors.text }} numberOfLines={2}>
          {work.title}
        </Text>
        {seasonText ? (
          <Text style={{ fontSize: 11, color: colors.textMuted }}>
            {seasonText}
          </Text>
        ) : null}
      </View>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: added ? colors.textMuted : colors.primaryText,
        }}
      >
        {added ? t("追加済み") : actionLabel}
      </Text>
    </TouchableOpacity>
  );
}
