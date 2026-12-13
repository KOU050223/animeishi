import { useTranslation } from "react-i18next";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { MenuPicker } from "@mobile/components/ui/menu-picker";
import { selectionAccessibilityProps } from "@mobile/lib/accessibility";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import { haptics } from "@mobile/lib/haptics";
import { useAnimeListStyles } from "./animeListStyles";
import {
  SEASON_FILTER_ALL,
  SEASON_KEYS,
  SEASONS,
  seasonPickerYears,
  selectableSeasonKeys,
  type SeasonFilterKey,
  type SeasonKey,
} from "@mobile/components/anime-list/animeListUtils";

const SEASON_CHIP_KEYS = [SEASON_FILTER_ALL, ...SEASON_KEYS] as const;

const SEASON_CHIP_LABELS: Record<SeasonFilterKey, TranslationKey> = {
  [SEASON_FILTER_ALL]: "通年",
  winter: SEASONS.winter!,
  spring: SEASONS.spring!,
  summer: SEASONS.summer!,
  autumn: SEASONS.autumn!,
};

type SeasonFilterProps = { year: number } & (
  | {
      allowAllYear?: false;
      season: SeasonKey;
      onChange: (year: number, season: SeasonKey) => void;
    }
  | {
      allowAllYear: true;
      season: SeasonFilterKey;
      onChange: (year: number, season: SeasonFilterKey) => void;
    }
);

export function SeasonFilter(props: SeasonFilterProps) {
  const { t } = useTranslation();
  const { year, season } = props;
  const styles = useAnimeListStyles();
  const years = seasonPickerYears();
  const selectable = selectableSeasonKeys(year);
  const selectableSet = new Set(selectable);
  const seasonChips: readonly SeasonFilterKey[] = props.allowAllYear
    ? SEASON_CHIP_KEYS
    : SEASON_KEYS;

  const selectYear = (nextYear: number) => {
    if (nextYear !== year) haptics.selection();
    if (season === SEASON_FILTER_ALL) {
      if (props.allowAllYear) props.onChange(nextYear, SEASON_FILTER_ALL);
      return;
    }
    const keys = selectableSeasonKeys(nextYear);
    const nextSeason = keys.includes(season)
      ? season
      : (keys[keys.length - 1] ?? season);
    props.onChange(nextYear, nextSeason);
  };

  const selectSeason = (key: SeasonFilterKey) => {
    if (key !== season) haptics.selection();
    if (key === SEASON_FILTER_ALL) {
      if (props.allowAllYear) props.onChange(year, key);
      return;
    }
    props.onChange(year, key);
  };

  return (
    <View style={styles.filterBar}>
      <View style={styles.filterRow}>
        <MenuPicker
          testID="season-filter-year"
          accessibilityLabel={t("年を選択")}
          title={t("年を選択")}
          closeAccessibilityLabel={t("年の選択を閉じる")}
          selectedValue={year}
          options={years.map((y) => ({
            label: t("{{year}}年", { year: y }),
            value: y,
            accessibilityLabel: t("{{year}}年で絞り込む", { year: y }),
          }))}
          onValueChange={selectYear}
        />
      </View>

      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          {/* react-doctor-disable-next-line react-doctor/rn-no-scrollview-mapped-list -- 季節チップは数件の固定値 */}
          {seasonChips.map((key) => {
            const active = key === season;
            const disabled =
              key === SEASON_FILTER_ALL
                ? selectable.length === 0
                : !selectableSet.has(key);
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.filterChip,
                  active && styles.filterChipActive,
                  disabled && styles.filterChipDisabled,
                ]}
                onPress={() => selectSeason(key)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled }}
                {...selectionAccessibilityProps(active)}
                accessibilityLabel={t("{{label}}で絞り込む", {
                  label: t(SEASON_CHIP_LABELS[key]),
                })}
                testID={`season-filter-season-${key}`}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                    disabled && styles.filterChipTextDisabled,
                  ]}
                >
                  {t(SEASON_CHIP_LABELS[key])}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
