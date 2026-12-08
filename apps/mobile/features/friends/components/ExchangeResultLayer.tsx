import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExchangeQueuedOverlay } from "@/features/friends/components/ExchangeQueuedOverlay";
import { ExchangeSuccessOverlay } from "@/features/friends/components/ExchangeSuccessOverlay";
import { FriendThanksSheet } from "@/features/friend-thanks/components/FriendThanksSheet";
import { PostExchangeRecordSheet } from "@/features/exchange-records/components/PostExchangeRecordSheet";
import { alert } from "@/lib/dialog";
import type { MiniMeishi } from "@/features/friends/qrParser";
import {
  useSendFriendThanks,
  type ThanksPresetKey,
} from "@/features/friend-thanks/useFriendThanks";

export type ExchangeResult =
  | {
      kind: "success";
      uid: string;
      meetingCount: number | null;
      recordId: number | null;
    }
  | {
      kind: "queued";
      uid: string;
      miniMeishi?: MiniMeishi | undefined;
    };

export function ExchangeResultLayer({
  result,
  onDone,
  onShowMyQr,
}: {
  result: ExchangeResult;
  onDone: () => void;
  onShowMyQr?: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<"overlay" | "record" | "thanks">("overlay");
  const sendThanks = useSendFriendThanks();

  if (result.kind === "queued") {
    return (
      <ExchangeQueuedOverlay
        uid={result.uid}
        miniMeishi={result.miniMeishi}
        onClose={onDone}
        onShowMyQr={onShowMyQr}
      />
    );
  }

  if (step === "record") {
    return (
      <PostExchangeRecordSheet
        uid={result.uid}
        recordId={result.recordId ?? undefined}
        onClose={onDone}
      />
    );
  }

  if (step === "thanks") {
    return (
      <FriendThanksSheet
        visible
        sending={sendThanks.isPending}
        onClose={onDone}
        onSubmit={(presetKey: ThanksPresetKey, body: string | null) => {
          sendThanks.mutate(
            { friendId: result.uid, presetKey, body },
            {
              onSuccess: onDone,
              onError: (e) =>
                alert(
                  t("お礼を送れませんでした"),
                  e instanceof Error
                    ? e.message
                    : t("お礼の送信に失敗しました"),
                  { okLabel: "OK" },
                ),
            },
          );
        }}
      />
    );
  }

  return (
    <ExchangeSuccessOverlay
      uid={result.uid}
      meetingCount={result.meetingCount ?? undefined}
      onClose={onDone}
      onShowMyQr={onShowMyQr}
      onRecordPress={() => setStep("record")}
      onSendThanks={() => setStep("thanks")}
    />
  );
}
