import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { useTranslation } from "react-i18next";
import { alert, confirm } from "@mobile/lib/dialog";
import {
  getReportErrorMessage,
  useBlockUser,
  useReportUser,
} from "@mobile/features/users/useModeration";
import { PUBLIC_USERS_KEY } from "@mobile/features/users/usePublicUsers";

export function useReportUserFlow() {
  const { t } = useTranslation();
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const reportUser = useReportUser();
  const blockUser = useBlockUser();

  const submit = (input: {
    userId: string;
    username: string;
    reason: string;
  }) => {
    reportUser.mutate(
      { userId: input.userId, reason: input.reason },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: PUBLIC_USERS_KEY });
          if (input.userId !== userId) {
            confirm(
              t("通報を受け付けました"),
              t(
                "ご報告ありがとうございます。運営が内容を確認します。\n\nあわせて「{{username}}」をブロックしますか？",
                {
                  username: input.username,
                },
              ),
              () => {
                blockUser.mutate(input.userId);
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
        onError: (error) => {
          alert(t("通報できませんでした"), t(getReportErrorMessage(error)), {
            okLabel: "OK",
          });
        },
      },
    );
  };

  return { submit, isPending: reportUser.isPending };
}
