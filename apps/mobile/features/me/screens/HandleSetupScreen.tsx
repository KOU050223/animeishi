import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { useUser } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { validateHandle } from "@animeishi/shared";
import { ApiRequestError } from "@mobile/lib/apiError";
import { HandleStep } from "@mobile/features/onboarding/components/HandleStep";
import { useProfile, useUpdateProfile } from "@mobile/features/me/useProfile";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { View } from "react-native";

export function HandleSetupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useUser();
  const { data: profile, isLoading } = useProfile();
  const updateProfile = useUpdateProfile();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const clerkHandle = user?.username?.trim().toLowerCase() ?? "";
  const initialHandle =
    profile?.handle ?? (validateHandle(clerkHandle).ok ? clerkHandle : "");

  if (!isLoading && profile?.handle) {
    return <Redirect href="/" />;
  }

  if (isLoading) {
    return (
      <View className="flex-1 bg-background px-6 pt-20">
        <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
      </View>
    );
  }

  return (
    <HandleStep
      key={initialHandle || "empty"}
      stepIndex={0}
      totalSteps={1}
      initialHandle={initialHandle}
      submitting={updateProfile.isPending}
      submitError={submitError}
      onNext={(handle) => {
        setSubmitError(null);
        updateProfile.mutate(
          { handle },
          {
            onSuccess: () => router.replace("/"),
            onError: (error) =>
              setSubmitError(
                error instanceof ApiRequestError
                  ? t(error.message, { defaultValue: error.message })
                  : t("予期しないエラーが発生しました"),
              ),
          },
        );
      }}
    />
  );
}
