import { useTranslation } from "react-i18next";
import { type Href, Link, Stack, useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { BackButton, Button } from "@mobile/components/ui";

export type LegalSection = {
  heading: string;
  paragraphs?: string[] | undefined;
  bullets?: string[] | undefined;
  action?: { label: string; href: Href; testID?: string } | undefined;
};

type Props = {
  title: string;
  effectiveDate: string;
  sections: LegalSection[];
};

export function LegalDocument({ title, effectiveDate, sections }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/");
  };

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <Stack.Screen
        options={{
          title,
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="legal-back-button"
            />
          ),
        }}
      />
      <ScrollView className="flex-1">
        <View className="w-full max-w-2xl self-center px-6 pb-16 pt-4">
          <Text className="mt-2 text-xs text-muted">{effectiveDate}</Text>

          {sections.map(({ action, ...section }) => (
            <View key={section.heading} className="mt-8">
              <Text className="text-base font-semibold text-foreground">
                {section.heading}
              </Text>
              {section.paragraphs?.map((paragraph) => (
                <Text
                  key={paragraph}
                  className="mt-2 text-sm leading-6 text-secondary"
                >
                  {paragraph}
                </Text>
              ))}
              {section.bullets ? (
                <View className="mt-2 gap-1">
                  {section.bullets.map((bullet) => (
                    <Text
                      key={bullet}
                      className="text-sm leading-6 text-secondary"
                    >
                      ・{bullet}
                    </Text>
                  ))}
                </View>
              ) : null}
              {action ? (
                <View className="mt-4">
                  <Button
                    label={action.label}
                    variant="secondary"
                    onPress={() => router.push(action.href)}
                    accessibilityLabel={action.label}
                    testID={action.testID}
                  />
                </View>
              ) : null}
            </View>
          ))}

          <View className="mt-12 flex-row justify-center gap-6 border-t border-slate-100 dark:border-slate-800 pt-6">
            <Link href="/privacy" testID="legal-privacy-link">
              <Text className="text-sm text-primary-text">
                {t("プライバシーポリシー")}
              </Text>
            </Link>
            <Link href="/terms" testID="legal-terms-link">
              <Text className="text-sm text-primary-text">{t("利用規約")}</Text>
            </Link>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
