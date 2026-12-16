import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { HANDLE_MAX_LENGTH, validateHandle } from "@animeishi/shared";
import { Button, Input } from "@mobile/components/ui";
import { apiErrorMessageKey } from "@mobile/lib/apiErrorMessages";
import { useHandleAvailability } from "@mobile/features/me/useProfile";
import { OnboardingScaffold } from "./OnboardingScaffold";

type HandleStepProps = {
  stepIndex: number;
  totalSteps: number;
  initialHandle: string;
  submitting: boolean;
  submitError: string | null;
  onNext: (handle: string) => void;
};

function availabilityResultOf(
  data: unknown,
): { available: boolean; reason: string | null } | undefined {
  return typeof data === "object" && data !== null && "available" in data
    ? (data as { available: boolean; reason: string | null })
    : undefined;
}

export function HandleStep(props: HandleStepProps) {
  const { t } = useTranslation();
  const initialValidation = validateHandle(props.initialHandle);
  const initialAvailability = useHandleAvailability(
    initialValidation.ok ? props.initialHandle : "",
  );
  const initialResult = availabilityResultOf(initialAvailability.data);

  if (
    props.initialHandle &&
    initialValidation.ok &&
    initialAvailability.isPending
  ) {
    return (
      <OnboardingScaffold
        stepIndex={props.stepIndex}
        totalSteps={props.totalSteps}
        title={t("公開プロフィールのハンドルを決めましょう")}
      >
        <Text className="text-sm text-muted">
          {t("ハンドルを確認しています")}
        </Text>
      </OnboardingScaffold>
    );
  }

  const availableInitialHandle =
    initialValidation.ok && initialResult?.available === true
      ? props.initialHandle
      : "";
  return (
    <HandleStepForm
      key={availableInitialHandle || "empty"}
      {...props}
      initialHandle={availableInitialHandle}
    />
  );
}

function useHandleForm(initialHandle: string, submitting: boolean) {
  const { t } = useTranslation();
  const [handle, setHandle] = useState(initialHandle);
  const [touched, setTouched] = useState(false);
  const [debouncedHandle, setDebouncedHandle] = useState(initialHandle);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedHandle(handle), 300);
    return () => clearTimeout(timer);
  }, [handle]);

  const validation = validateHandle(handle);
  const availability = useHandleAvailability(
    validation.ok && debouncedHandle === handle ? handle : "",
  );
  const availabilityResult = availabilityResultOf(availability.data);
  const validationKey =
    touched && !validation.ok ? apiErrorMessageKey(validation.code) : undefined;
  const availabilityKey = availabilityResult?.available
    ? undefined
    : apiErrorMessageKey(availabilityResult?.reason ?? undefined);

  return {
    handle,
    validation,
    availability,
    changeHandle: (value: string) => {
      setTouched(true);
      setHandle(value.trim().toLowerCase());
    },
    validationError: validationKey ? t(validationKey) : undefined,
    availabilityError: availabilityKey ? t(availabilityKey) : undefined,
    canSubmit:
      validation.ok &&
      availabilityResult?.available === true &&
      debouncedHandle === handle &&
      !submitting,
  };
}

function HandleStepForm({
  stepIndex,
  totalSteps,
  initialHandle,
  submitting,
  submitError,
  onNext,
}: HandleStepProps) {
  const { t } = useTranslation();
  const form = useHandleForm(initialHandle, submitting);
  const errorMessage =
    form.validationError || form.availabilityError || submitError;
  const footer = (
    <Button
      label={t("次へ")}
      onPress={() => onNext(form.handle)}
      disabled={!form.canSubmit}
      loading={submitting}
      testID="onboarding-handle-next"
    />
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1"
    >
      <OnboardingScaffold
        stepIndex={stepIndex}
        totalSteps={totalSteps}
        title={t("公開プロフィールのハンドルを決めましょう")}
        subtitle={t(
          "ハンドルは公開プロフィールの短い URL に使われます。英小文字・数字・アンダースコアで 3〜20 文字です。",
        )}
        footer={footer}
      >
        <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
          <View>
            <Text className="mb-1 text-sm font-medium text-secondary">
              {t("ハンドル")}
            </Text>
            <Input
              value={form.handle}
              onChangeText={form.changeHandle}
              placeholder="uomi"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={HANDLE_MAX_LENGTH}
              className="rounded-lg border border-border bg-background px-3 py-2.5 text-foreground"
              accessibilityLabel={t("ハンドル入力")}
              testID="onboarding-handle-input"
            />
            <Text className="mt-2 text-xs text-muted">
              {t("公開 URL: animeishi.uomi.dev/{{handle}}", {
                handle: form.handle || "...",
              })}
            </Text>
            {form.availability.isLoading && form.validation.ok ? (
              <Text className="mt-2 text-xs text-muted">
                {t("ハンドルを確認しています")}
              </Text>
            ) : null}
            {errorMessage ? (
              <Text
                className="mt-2 text-sm text-danger"
                testID="onboarding-handle-error"
              >
                {errorMessage}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      </OnboardingScaffold>
    </KeyboardAvoidingView>
  );
}
