import { useTranslation } from "react-i18next";
import { AnimeListContent } from "@/features/works/components";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@/features/favorites/useFavorites";
import { ApiRequestError } from "@/lib/apiError";
import { alert } from "@/lib/dialog";

export function AnimeSection({
  initialQuery,
  initialSeason,
  navNonce,
}: {
  initialQuery?: string | undefined;
  initialSeason?: string | undefined;
  navNonce?: string | undefined;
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
      key={`${initialQuery ?? ""}|${initialSeason ?? ""}|${navNonce ?? ""}`}
      initialQuery={initialQuery}
      initialSeason={initialSeason}
      favoriteIds={favoriteIds}
      toggleFavorite={toggle}
      isToggling={isToggling}
    />
  );
}
