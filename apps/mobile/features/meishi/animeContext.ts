import type { CollageStateFilter } from "./types";

type WorkImageSource = { hostedImageUrl?: string | null };

export type MeishiAnimeContextSource = {
  favorites?: WorkImageSource[] | undefined;
  watchHistory?: (WorkImageSource & { state: string | null })[] | undefined;
};

export function buildMeishiAnimeContext(source: MeishiAnimeContextSource) {
  const favorites = source.favorites ?? [];
  const watchHistory = source.watchHistory ?? [];
  const watchHistoryImages = compactImageUrls(watchHistory);
  const favoriteImages = compactImageUrls(favorites);

  const byState: Partial<Record<Exclude<CollageStateFilter, "all">, string[]>> =
    {};
  for (const item of watchHistory) {
    const url = item.hostedImageUrl;
    if (!item.state || !url) continue;
    const key = item.state as Exclude<CollageStateFilter, "all">;
    (byState[key] ??= []).push(url);
  }

  return {
    animeCollageImages:
      watchHistoryImages.length > 0 ? watchHistoryImages : favoriteImages,
    animeLists: {
      watchHistory: watchHistoryImages,
      favorites: favoriteImages,
      byState,
    },
    favoritesCount: favorites.length,
    watchedCount: watchHistory.filter((item) => item.state === "WATCHED")
      .length,
  };
}

function compactImageUrls(items: WorkImageSource[]): string[] {
  return items.flatMap((item) =>
    item.hostedImageUrl ? [item.hostedImageUrl] : [],
  );
}
