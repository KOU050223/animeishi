import { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { episodeLabel } from "@mobile/features/works/episodeLabel";
import type { NowWatching } from "@mobile/features/user/publicProfile";
import { useThemeColors } from "@mobile/lib/theme";
import { useWorkEpisodes } from "@mobile/features/works/useWorkEpisodes";

const TAIL_WIDTH = 7;
const TAIL_HEIGHT = 7;

export const NOW_WATCHING_TTL_MS = 24 * 60 * 60 * 1000;

function triangle(borderTopColor: string) {
  return {
    width: 0,
    height: 0,
    borderLeftWidth: TAIL_WIDTH,
    borderRightWidth: TAIL_WIDTH,
    borderTopWidth: TAIL_HEIGHT,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor,
  };
}

export function NowWatchingBubble({
  nowWatching,
  onPress,
  testID,
}: {
  nowWatching: NowWatching;
  onPress: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { data } = useWorkEpisodes(nowWatching.annictWorkId);
  const expiresAt = Date.parse(nowWatching.recordedAt) + NOW_WATCHING_TTL_MS;
  const [expired, setExpired] = useState(false);
  const [prevExpiresAt, setPrevExpiresAt] = useState(expiresAt);
  if (!Object.is(prevExpiresAt, expiresAt)) {
    setPrevExpiresAt(expiresAt);
    setExpired(false);
  }
  useEffect(() => {
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const episode = data?.episodes.find(
    (e) => e.annictEpisodeId === nowWatching.annictEpisodeId,
  );
  const label = episode
    ? `${nowWatching.title} ${episodeLabel(episode, t)}`
    : nowWatching.title;

  if (expired) return null;

  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("いま見ている作品 {{title}} の詳細を開く", {
        title: label,
      })}
      testID={testID}
      style={styles.container}
    >
      <View
        className="flex-row items-center rounded-full border px-3 py-1.5"
        style={{
          backgroundColor: colors.primarySoft,
          borderColor: colors.primaryBorder,
        }}
      >
        <Ionicons name="play" size={11} color={colors.primaryText} />
        <Text
          numberOfLines={1}
          className="ml-1 text-xs font-semibold"
          style={[styles.label, { color: colors.primaryText }]}
        >
          {label}
        </Text>
      </View>
      <View style={styles.tail}>
        <View style={triangle(colors.primaryBorder)} />
        <View style={[triangle(colors.primarySoft), styles.tailInner]} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  label: {
    maxWidth: 220,
  },
  tail: {
    marginTop: -1,
    height: TAIL_HEIGHT,
    alignItems: "center",
  },
  tailInner: {
    position: "absolute",
    top: -1,
  },
});
