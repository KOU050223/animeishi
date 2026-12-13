import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { AnnictFunnelSurface } from "@animeishi/observability";
import { alert, confirm } from "@mobile/lib/dialog";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import { isAnnictTokenError } from "./apiErrorCodes";
import { annictErrorKey } from "./errorMessages";
import { useAnnictFunnel } from "./funnel";
import { useAnnictConnect } from "./useAnnictConnect";
import { workQueries } from "@mobile/lib/queries/works";

export function useAnnictTokenErrorPrompt(surface: AnnictFunnelSurface) {
  const { t } = useTranslation();
  const { connect } = useAnnictConnect();
  const track = useAnnictFunnel(surface);
  const queryClient = useQueryClient();

  return (error: unknown): boolean => {
    if (!isAnnictTokenError(error)) return false;
    track("prompt_view");
    confirm(
      t("Annict 連携が必要です"),
      t("Annict と連携すると視聴記録を残せます"),
      () => {
        track("cta_tap");
        void connect({ surface }).then((result) => {
          if (result.status === "error") {
            alert(
              t("Annict 連携に失敗しました"),
              t(annictErrorKey(result.reason)),
              { okLabel: "OK" },
            );
            return;
          }
          if (result.status === "success") {
            void queryClient.invalidateQueries({
              queryKey: workQueries.detail.all,
            });
            void queryClient.invalidateQueries({
              queryKey: WATCH_HISTORY_QUERY_KEY,
            });
          }
        });
      },
      { confirmLabel: t("連携する"), cancelLabel: t("あとで") },
    );
    return true;
  };
}
