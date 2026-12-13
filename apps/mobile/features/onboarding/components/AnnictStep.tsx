import { ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@mobile/components/ui";
import { AnnictConnectionCard } from "@mobile/features/annict/components/AnnictConnectionCard";
import { useAnnictConnection } from "@mobile/features/annict";
import { OnboardingScaffold } from "./OnboardingScaffold";

export function AnnictStep({
  stepIndex,
  totalSteps,
  onNext,
  onSkip,
}: {
  stepIndex: number;
  totalSteps: number;
  onNext: () => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation();
  const { isConnected } = useAnnictConnection();
  const footer = (
    <Button
      label={isConnected ? t("次へ") : t("あとで")}
      variant={isConnected ? "primary" : "secondary"}
      onPress={onNext}
      testID="onboarding-annict-later"
    />
  );

  return (
    <OnboardingScaffold
      stepIndex={stepIndex}
      totalSteps={totalSteps}
      title={t("Annict と連携しますか？")}
      onSkip={onSkip}
      footer={footer}
    >
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        <AnnictConnectionCard surface="onboarding" />
      </ScrollView>
    </OnboardingScaffold>
  );
}
