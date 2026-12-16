import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { Redirect, Stack } from "expo-router";
import {
  Button,
  Card,
  Icon,
  Input,
  Text,
  TEXT_TONES,
  TEXT_VARIANTS,
} from "@mobile/components/ui";
import type { CardTone, TextTone, TextVariant } from "@mobile/components/ui";
import { radius, useThemeColors } from "@mobile/lib/theme";
import type { RadiusToken, ThemeColors } from "@mobile/lib/theme";

// トークンと部品の一覧。値を変えたら Fast Refresh でここに反映される。
// 開発者向けの画面なので文言は翻訳しない。

const CARD_TONES: CardTone[] = ["default", "muted", "primary"];

// Tailwind はソース中の完全なクラス名しか拾わないので、組み立てずに列挙する。
const RADIUS_CLASS: Record<RadiusToken, string> = {
  control: "rounded-control",
  card: "rounded-card",
  sheet: "rounded-sheet",
  media: "rounded-media",
  pill: "rounded-pill",
};

function Section({
  title,
  source,
  children,
}: {
  title: string;
  source: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3">
      <View>
        <Text variant="title">{title}</Text>
        <Text variant="caption" tone="muted">
          {source}
        </Text>
      </View>
      {children}
    </View>
  );
}

function ColorSwatch({ name, value }: { name: string; value: string }) {
  return (
    <View className="w-[30%] gap-1">
      <View
        className="h-12 rounded-control border border-border"
        style={{ backgroundColor: value }}
      />
      <Text variant="caption" numberOfLines={1}>
        {name}
      </Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function DesignSystemScreen() {
  const colors = useThemeColors();
  if (!__DEV__) return <Redirect href="/" />;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="w-full max-w-2xl self-center gap-10 p-4 pb-16"
    >
      <Stack.Screen options={{ title: "デザインシステム" }} />

      <Section title="色" source="packages/shared/src/themeColors.ts">
        <View className="flex-row flex-wrap gap-x-[5%] gap-y-3">
          {(Object.keys(colors) as (keyof ThemeColors)[]).map((key) => (
            <ColorSwatch key={key} name={key} value={colors[key]} />
          ))}
        </View>
      </Section>

      <Section title="文字" source="components/ui/Text.tsx の TEXT_VARIANTS">
        {(Object.keys(TEXT_VARIANTS) as TextVariant[]).map((variant) => (
          <View key={variant}>
            <Text variant={variant}>アニメ名刺 {variant}</Text>
            <Text variant="caption" tone="muted">
              {TEXT_VARIANTS[variant]}
            </Text>
          </View>
        ))}
      </Section>

      <Section title="文字の色" source="components/ui/Text.tsx の TEXT_TONES">
        <View className="flex-row flex-wrap gap-3">
          {(Object.keys(TEXT_TONES) as TextTone[]).map((tone) => (
            <View
              key={tone}
              className={
                tone === "onPrimary" ? "rounded-control bg-primary px-2" : ""
              }
            >
              <Text variant="headline" tone={tone}>
                {tone}
              </Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="角丸" source="lib/theme/radius.ts">
        <View className="flex-row flex-wrap gap-4">
          {(Object.keys(radius) as RadiusToken[]).map((name) => (
            <View key={name} className="items-center gap-1">
              <View
                className={`h-16 w-16 border-2 border-primary-border bg-primary-soft ${RADIUS_CLASS[name]}`}
              />
              <Text variant="caption">
                {RADIUS_CLASS[name]} ({radius[name]})
              </Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="ボタン" source="components/ui/Button.tsx">
        <Button label="primary" onPress={() => {}} />
        <Button label="secondary" variant="secondary" onPress={() => {}} />
        <Button label="destructive" variant="destructive" onPress={() => {}} />
        <Button label="icon 付き" icon="share-outline" onPress={() => {}} />
        <Button label="disabled" disabled onPress={() => {}} />
        <Button label="loading" loading onPress={() => {}} />
      </Section>

      <Section title="カード" source="components/ui/Card.tsx">
        {CARD_TONES.map((tone) => (
          <Card key={tone} tone={tone} className="gap-1">
            <Text variant="headline">tone=&quot;{tone}&quot;</Text>
            <Text variant="subhead" tone="secondary">
              カードの中の補足テキスト
            </Text>
          </Card>
        ))}
      </Section>

      <Section title="入力欄" source="components/ui/Input.tsx">
        <Input
          placeholder="プレースホルダー"
          className="rounded-control border border-border bg-surface px-3 py-3 text-base text-foreground"
        />
      </Section>

      <Section title="アイコン" source="components/ui/Icon.tsx">
        <View className="flex-row gap-4">
          <Icon name="id-card-outline" size={24} color={colors.primaryText} />
          <Icon name="qr-code-outline" size={24} color={colors.text} />
          <Icon
            name="chatbubble-ellipses-outline"
            size={24}
            color={colors.textMuted}
          />
        </View>
      </Section>
    </ScrollView>
  );
}
