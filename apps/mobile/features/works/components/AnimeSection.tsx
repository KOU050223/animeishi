import { useTranslation } from "react-i18next";
import { AnimeListContent } from "@mobile/features/works/components";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert } from "@mobile/lib/dialog";

export function AnimeSection({
  initialQuery,
  initialSeason,
  listResetKey,
  externalQuery,
}: {
  initialQuery?: string | undefined;
  initialSeason?: string | undefined;
  listResetKey: string;
  externalQuery?: string | undefined;
}) {
  const { t } = useTranslation();
  const favoriteIds = useFavoriteIds();
  const { toggle, isPending: isToggling } = useToggleFavorite(favoriteIds, {
    onError: (e) =>
      alert(
        t("推しを更新できませんでした"),
        e instanceof ApiRequestError
          ? t(e.message, { defaultValue: e.message })
          : t("推しの更新に失敗しました"),
        { okLabel: "OK" },
      ),
  });

  return (
    <AnimeListContent
      key={listResetKey}
      initialQuery={initialQuery}
      initialSeason={initialSeason}
      externalQuery={externalQuery}
      favoriteIds={favoriteIds}
      toggleFavorite={toggle}
      isToggling={isToggling}
    />
  );
}
