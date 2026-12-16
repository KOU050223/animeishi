import { useEffect, useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { useAuth, useUser } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import {
  buildOnboardingDocument,
  loadOnboardingStatus,
  saveOnboardingStatus,
  type OnboardingStatus,
} from "@mobile/features/onboarding";
import { usePostAuthFlowStore } from "@mobile/features/auth/postAuthFlow";
import { getTemplate } from "@mobile/features/meishi/templates";
import { addCard } from "@mobile/features/meishi/library";
import { updateMeishiLibrary } from "@mobile/features/meishi/storage";
import type { MeishiDocument } from "@mobile/features/meishi/types";
import { useAddFavorite } from "@mobile/features/favorites/useFavorites";
import { useUpdateProfile } from "@mobile/features/me/useProfile";
import { validateHandle } from "@animeishi/shared";
import type { WorkCandidate } from "@mobile/features/works/useWorkCandidates";
import { ApiRequestError } from "@mobile/lib/apiError";
import { trackEvent } from "@mobile/lib/events";
import {
  FavoriteWorksStep,
  ONBOARDING_FAVORITE_COUNT,
} from "@mobile/features/onboarding/components/FavoriteWorksStep";
import { TemplateStep } from "@mobile/features/onboarding/components/TemplateStep";
import { CompletionStep } from "@mobile/features/onboarding/components/CompletionStep";
import { AnnictStep } from "@mobile/features/onboarding/components/AnnictStep";
import { HandleStep } from "@mobile/features/onboarding/components/HandleStep";

const TOTAL_STEPS = 5;

export type OnboardingScreenParams = { fresh?: string };

export function OnboardingScreen({
  params,
}: {
  params: OnboardingScreenParams;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { userId } = useAuth();
  const { user } = useUser();
  const { fresh } = params;

  const [allowedOnMount] = useState(
    () =>
      usePostAuthFlowStore.getState().state === "onboarding" || fresh === "1",
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedWorks, setSelectedWorks] = useState<WorkCandidate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [document, setDocument] = useState<MeishiDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const addFavorite = useAddFavorite();
  const updateProfile = useUpdateProfile();
  const clerkHandle = user?.username?.trim().toLowerCase() ?? "";
  const initialHandle = validateHandle(clerkHandle).ok ? clerkHandle : "";

  useEffect(() => {
    usePostAuthFlowStore.getState().leave("onboarding");
  }, []);

  useEffect(() => {
    if (!allowedOnMount || !userId) return;
    void loadOnboardingStatus(userId).then((record) => {
      if (record) router.replace("/");
    });
  }, [allowedOnMount, userId, router]);

  const finish = async (status: OnboardingStatus) => {
    // 記録に失敗しても先へ進める。次回の起動でオンボーディングがもう一度出るだけ。
    if (userId) await saveOnboardingStatus(userId, status).catch(() => {});
    router.replace("/");
  };

  const handleSkip = () => {
    void finish("skipped");
  };

  const saveHandleAndContinue = async (handle: string) => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updateProfile.mutateAsync({ handle });
      setStepIndex(1);
    } catch (err) {
      setSaveError(
        err instanceof ApiRequestError
          ? t(err.message, { defaultValue: err.message })
          : t("予期しないエラーが発生しました"),
      );
    }
    setSaving(false);
  };

  const handleToggleWork = (work: WorkCandidate) => {
    setSelectedWorks((prev) =>
      prev.some((w) => w.annictWorkId === work.annictWorkId)
        ? prev.filter((w) => w.annictWorkId !== work.annictWorkId)
        : prev.length < ONBOARDING_FAVORITE_COUNT
          ? [...prev, work]
          : prev,
    );
  };

  const handleFavoritesNext = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await Promise.all(
        selectedWorks.map((w) => addFavorite.mutateAsync(w.annictWorkId)),
      );
      setStepIndex(2);
    } catch (err) {
      setSaveError(
        err instanceof ApiRequestError
          ? t("推し作品の登録に失敗しました。もう一度お試しください。")
          : t("予期しないエラーが発生しました"),
      );
    }
    setSaving(false);
  };

  const handleTemplateNext = async () => {
    const template = templateId ? getTemplate(templateId) : undefined;
    if (!template || saving) return;
    const doc = buildOnboardingDocument(template);
    setSaving(true);
    setSaveError(null);
    // try/catch 内に throw を置くと React Compiler が最適化を諦めるため、
    // 成否をフラグで返して分岐する。
    let saved = false;
    let isFirst = false;
    try {
      const { result } = await updateMeishiLibrary((library) => {
        const added = addCard(library, doc);
        return {
          library: added.library,
          result: { isFirst: library.cards.length === 0 },
        };
      });
      saved = true;
      isFirst = result.isFirst;
    } catch {
      saved = false;
    }
    if (saved) {
      if (isFirst) trackEvent("meishi_create");
      setDocument(doc);
      setStepIndex(3);
    } else {
      setSaveError(t("名刺の保存に失敗しました。もう一度お試しください。"));
    }
    setSaving(false);
  };

  if (!allowedOnMount) {
    return <Redirect href="/" />;
  }

  switch (stepIndex) {
    case 0:
      return (
        <HandleStep
          key={initialHandle || "empty"}
          stepIndex={0}
          totalSteps={TOTAL_STEPS}
          initialHandle={initialHandle}
          submitting={saving}
          submitError={saveError}
          onNext={(handle) => {
            void saveHandleAndContinue(handle);
          }}
        />
      );
    case 1:
      return (
        <FavoriteWorksStep
          stepIndex={1}
          totalSteps={TOTAL_STEPS}
          selected={selectedWorks}
          onToggle={handleToggleWork}
          onNext={() => {
            void handleFavoritesNext();
          }}
          saving={saving}
          error={saveError}
          onSkip={handleSkip}
        />
      );
    case 2:
      return (
        <TemplateStep
          stepIndex={2}
          totalSteps={TOTAL_STEPS}
          selectedTemplateId={templateId}
          onSelect={setTemplateId}
          onNext={() => {
            void handleTemplateNext();
          }}
          saving={saving}
          error={saveError}
          onSkip={handleSkip}
        />
      );
    case 3:
      return document ? (
        <CompletionStep
          stepIndex={3}
          totalSteps={TOTAL_STEPS}
          document={document}
          onNext={() => setStepIndex(4)}
          onSkip={handleSkip}
        />
      ) : null;
    default:
      return (
        <AnnictStep
          stepIndex={4}
          totalSteps={TOTAL_STEPS}
          onNext={() => {
            void finish("completed");
          }}
          onSkip={handleSkip}
        />
      );
  }
}
