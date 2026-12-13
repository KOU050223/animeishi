import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, Input } from "@mobile/components/ui";
import { WorkThumbnail } from "@mobile/components/anime-list/WorkThumbnail";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import {
  useWorkCandidates,
  type WorkCandidate,
} from "@mobile/features/works/useWorkCandidates";
import { useThemeColors } from "@mobile/lib/theme";
import { OnboardingScaffold } from "./OnboardingScaffold";

export const ONBOARDING_FAVORITE_COUNT = 3;

const SEARCH_DEBOUNCE_MS = 300;

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function FavoriteWorksStep({
  stepIndex,
  totalSteps,
  selected,
  onToggle,
  onNext,
  saving,
  error,
  onSkip,
}: {
  stepIndex: number;
  totalSteps: number;
  selected: WorkCandidate[];
  onToggle: (work: WorkCandidate) => void;
  onNext: () => void;
  saving: boolean;
  error: string | null;
  onSkip: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const { data, isLoading } = useWorkCandidates(debouncedQuery);

  const selectedIds = new Set(selected.map((w) => w.annictWorkId));

  return (
    <OnboardingScaffold
      stepIndex={stepIndex}
      totalSteps={totalSteps}
      title={t("好きな作品を 3 つ選んでください")}
      subtitle={t("名刺に載せる「推し」作品です。あとから変更できます。")}
      onSkip={onSkip}
      footer={
        <View>
          <Text className="mb-2 text-center text-sm text-muted">
            {t("{{count}} / 3 作品選択中", { count: selected.length })}
          </Text>
          {error ? (
            <Text
              className="mb-2 text-center text-sm text-danger"
              testID="onboarding-favorites-error"
            >
              {error}
            </Text>
          ) : null}
          <Button
            label={t("次へ")}
            onPress={onNext}
            loading={saving}
            disabled={selected.length !== ONBOARDING_FAVORITE_COUNT}
            testID="onboarding-favorites-next"
          />
        </View>
      }
    >
      <Input
        className="mb-2 rounded-lg border border-slate-300 px-4 py-3 text-base dark:border-slate-600 text-foreground"
        placeholder={t("作品を検索")}
        value={query}
        onChangeText={setQuery}
        testID="onboarding-work-search"
      />
      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primaryText} />
        </View>
      ) : (
        <FlatList
          data={data?.works ?? []}
          keyExtractor={(item) => String(item.annictWorkId)}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const isSelected = selectedIds.has(item.annictWorkId);
            return (
              <Pressable
                onPress={() => onToggle(item)}
                className="flex-row items-center border-b border-slate-100 py-2 dark:border-slate-800"
                testID={`onboarding-work-${item.annictWorkId}`}
                accessibilityRole="button"
                accessibilityLabel={
                  item.titleEn && item.titleEn !== item.title
                    ? `${item.title} / ${item.titleEn}`
                    : item.title
                }
                accessibilityState={{ selected: isSelected }}
                {...selectionAccessibilityProps(isSelected)}
              >
                <WorkThumbnail uri={item.hostedImageUrl} title={item.title} />
                <View className="ml-3 flex-1">
                  <Text
                    className="text-base font-medium text-foreground"
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  {item.titleEn ? (
                    <Text className="text-xs text-muted" numberOfLines={1}>
                      {item.titleEn}
                    </Text>
                  ) : null}
                </View>
                <Ionicons
                  name={isSelected ? "checkmark-circle" : "ellipse-outline"}
                  size={24}
                  color={isSelected ? colors.primaryText : colors.textMuted}
                />
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View className="items-center py-10">
              <Text className="text-sm text-muted">
                {t("作品が見つかりませんでした")}
              </Text>
            </View>
          }
        />
      )}
    </OnboardingScaffold>
  );
}
