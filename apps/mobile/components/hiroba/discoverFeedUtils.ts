import type { TFunction } from "i18next";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert } from "@mobile/lib/dialog";

export function resolveDiscoverTotalCount({
  isLoading,
  isError,
  itemCount,
  firstPageTotal,
  hasData,
}: {
  isLoading: boolean;
  isError: boolean;
  itemCount: number;
  firstPageTotal: number | undefined;
  hasData: boolean;
}): number | null {
  if (isLoading || (isError && itemCount === 0) || !hasData) return null;
  return firstPageTotal ?? itemCount;
}

export function showDiscoverLikeError(t: TFunction, error: unknown): void {
  alert(
    t("いいねできませんでした"),
    error instanceof ApiRequestError
      ? t(error.message, { defaultValue: error.message })
      : t("いいねの更新に失敗しました"),
    { okLabel: "OK" },
  );
}
