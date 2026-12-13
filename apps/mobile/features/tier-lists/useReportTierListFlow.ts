import { useTranslation } from "react-i18next";
import { useAuth } from "@clerk/expo";
import { alert, confirm } from "@mobile/lib/dialog";
import { useBlockUser } from "@mobile/features/users/useModeration";
import { useReportTierList } from "./usePublicTierLists";

export function useReportTierListFlow() {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const reportTierList = useReportTierList();
  const blockUser = useBlockUser();

  const submit = (input: {
    id: number;
    ownerUserId: string;
    ownerUsername: string;
    reason: string;
  }) => {
    reportTierList.mutate(
      { id: input.id, reason: input.reason },
      {
        onSuccess: () => {
          if (input.ownerUserId !== userId) {
            confirm(
              t("通報を受け付けました"),
              t(
                "ご報告ありがとうございます。運営が内容を確認します。\n\nあわせて「{{username}}」をブロックしますか？",
                { username: input.ownerUsername },
              ),
              () => {
                blockUser.mutate(input.ownerUserId);
              },
              {
                confirmLabel: t("ブロックする"),
                cancelLabel: t("しない"),
                destructive: true,
              },
            );
          } else {
            alert(
              t("通報を受け付けました"),
              t("ご報告ありがとうございます。運営が内容を確認します。"),
              { okLabel: "OK" },
            );
          }
        },
        onError: (e) => {
          alert(
            t("通報できませんでした"),
            e instanceof Error
              ? t(e.message, { defaultValue: e.message })
              : t("通報に失敗しました"),
            { okLabel: "OK" },
          );
        },
      },
    );
  };

  return { submit, isPending: reportTierList.isPending };
}
