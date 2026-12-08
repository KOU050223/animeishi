import type {
  AnimeCollageElement,
  ImageElement,
  MeishiDocument,
  MeishiRenderContext,
} from "./types";

export type OnImageLoadEnd = () => void;

export function resolveImageUri(
  el: ImageElement,
  ctx: MeishiRenderContext,
): string | null {
  switch (el.source) {
    case "avatar":
      return ctx.profile.profileImageUrl ?? null;
    case "anime":
    case "upload":
    default:
      return el.uri || null;
  }
}

export function resolveCollageImages(
  el: AnimeCollageElement,
  ctx: MeishiRenderContext,
): string[] {
  const lists = ctx.animeLists;
  const legacy = ctx.animeCollageImages ?? [];
  if (!lists) return legacy;
  if (el.listSource === "favorites") return lists.favorites;
  const state = el.state;
  if (state && state !== "all") return lists.byState[state] ?? [];
  if (el.listSource === "watchHistory") return lists.watchHistory;
  return legacy;
}

export function countRenderableImages(
  document: MeishiDocument,
  ctx: MeishiRenderContext,
): number {
  let count = 0;
  for (const el of document.elements) {
    if (el.type === "image") {
      if (resolveImageUri(el, ctx)) count += 1;
    } else if (el.type === "animeCollage") {
      count += resolveCollageImages(el, ctx)
        .slice(0, el.cols * el.rows)
        .filter((uri) => !!uri).length;
    }
  }
  return count;
}
