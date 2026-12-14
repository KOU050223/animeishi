import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import type { MeishiElementType } from "@mobile/features/meishi/types";
import { useThemeColors } from "@mobile/lib/theme";
import { useTranslation } from "react-i18next";
import type { TranslationKey } from "@mobile/lib/i18n/keys";

type IconName = ComponentProps<typeof Ionicons>["name"];

export type AddElementSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** シートが閉じ切ってから呼ばれる。閉じたシートから次のモーダルを開くときに使う。 */
  onClosed?: () => void;
  onPick: (type: MeishiElementType) => void;
  onPickAvatarImage?: (() => void) | undefined;
  onPickAnimeImage?: (() => void) | undefined;
};

type Item = {
  type: MeishiElementType;
  label: TranslationKey;
  icon: IconName;
  sub?: TranslationKey;
};

const ITEMS: Item[] = [
  {
    type: "text",
    label: "テキスト",
    icon: "text-outline",
    sub: "自由文やプロフィール情報を表示します",
  },
  {
    type: "image",
    label: "画像",
    icon: "image-outline",
    sub: "端末からアップロード",
  },
  { type: "shape", label: "図形", icon: "square-outline", sub: "矩形・円" },
  {
    type: "qr",
    label: "QR",
    icon: "qr-code-outline",
    sub: "プロフィールのリンクを表示します",
  },
  {
    type: "animeCollage",
    label: "視聴コラージュ",
    icon: "film-outline",
    sub: "視聴した作品の画像を並べます",
  },
  {
    type: "animeCountBadge",
    label: "視聴数バッジ",
    icon: "pricetag-outline",
    sub: "視聴済み作品の数を表示します",
  },
  {
    type: "achievementBadge",
    label: "実績バッジ",
    icon: "medal-outline",
    sub: "獲得した実績を表示します",
  },
  {
    type: "analysisBadge",
    label: "傾向バッジ",
    icon: "sparkles-outline",
    sub: "AI 分析の称号とおすすめジャンル",
  },
];

export function AddElementSheetContent({
  onPick,
  onPickAvatarImage,
  onPickAnimeImage,
  onClose,
}: Pick<
  AddElementSheetProps,
  "onPick" | "onPickAvatarImage" | "onPickAnimeImage"
> & {
  onClose?: () => void;
}) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  return (
    <View
      style={{
        padding: 16,
        paddingBottom: 32,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontSize: 16,
            fontWeight: "bold",
            color: colors.text,
          }}
        >
          {t("要素を追加")}
        </Text>
        {onClose ? (
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("閉じる")}
          >
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {onPickAvatarImage ? (
          <PickButton
            icon="person-outline"
            label={t("アバター")}
            sub={t("プロフィール画像")}
            onPress={onPickAvatarImage}
          />
        ) : null}
        {onPickAnimeImage ? (
          <PickButton
            icon="images-outline"
            label={t("アニメ画像")}
            sub={t("Annict 検索/リスト")}
            onPress={onPickAnimeImage}
          />
        ) : null}
        {ITEMS.map((it) => (
          <PickButton
            key={it.type}
            icon={it.icon}
            label={t(it.label)}
            sub={it.sub ? t(it.sub) : undefined}
            onPress={() => onPick(it.type)}
          />
        ))}
      </View>
    </View>
  );
}

function PickButton({
  icon,
  label,
  sub,
  onPress,
}: {
  icon: IconName;
  label: string;
  sub?: string | undefined;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: "30%",
        minHeight: 112,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
      }}
      accessibilityRole="button"
      accessibilityLabel={t("{{name}}を追加", { name: label })}
    >
      <Ionicons name={icon} size={26} color={colors.text} />
      <Text
        style={{
          fontSize: 12,
          fontWeight: "600",
          marginTop: 4,
          color: colors.text,
        }}
      >
        {label}
      </Text>
      {sub ? (
        <Text style={{ fontSize: 10, color: colors.textMuted }}>{sub}</Text>
      ) : null}
    </Pressable>
  );
}
