import {
  isMeishiCustomFontFamily,
  resolveMeishiFontWeight,
  type MeishiCustomFontFamily,
  type MeishiFontWeight,
  type MeishiFontWeightKey,
} from "@animeishi/shared";
import { analysisBadgeLines } from "@mobile/features/meishi/analysisBadge";
import type {
  MeishiDocument,
  MeishiRenderContext,
  TextElement,
} from "@mobile/features/meishi/types";
import type { MeishiFontRequest } from "./types";

export function fontWeightToRn(w: MeishiFontWeightKey): "400" | "700" | "900" {
  return w === "black" ? "900" : w === "bold" ? "700" : "400";
}

export function uniqueCharacters(text: string): string {
  return Array.from(new Set(text)).sort().join("");
}

function resolveElementText(
  el: TextElement,
  ctx?: MeishiRenderContext,
): string {
  const fallback = ctx?.hideUnsetFields ? "" : el.text;
  switch (el.source) {
    case "username":
      return ctx?.profile.username ?? fallback;
    case "bio":
      return ctx?.profile.bio ?? fallback;
    case "favoriteQuote":
      return ctx?.profile.favoriteQuote ?? fallback;
    case "custom":
    default:
      return el.text;
  }
}

/**
 * 名刺ドキュメント内で使われているカスタム書体・ウェイト・文字集合を収集する。
 * 同一 (family, weight) は 1 件に統合し、Web の unicode-range 読み込みや
 * サブセット CSS 埋め込みに必要な文字集合をまとめる。
 */
export function collectDocumentFontRequests(
  document: MeishiDocument,
  ctx?: MeishiRenderContext,
): MeishiFontRequest[] {
  const byKey = new Map<
    string,
    { family: MeishiCustomFontFamily; weight: MeishiFontWeight; chars: string }
  >();

  const add = (
    family: string,
    weightKey: MeishiFontWeightKey,
    sampleText: string,
  ) => {
    if (!isMeishiCustomFontFamily(family)) return;
    const weight = resolveMeishiFontWeight(family, weightKey);
    const key = `${family}:${weight}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.chars += sampleText;
    } else {
      byKey.set(key, { family, weight, chars: sampleText });
    }
  };

  for (const el of document.elements) {
    switch (el.type) {
      case "text":
        add(el.fontFamily, el.fontWeight, resolveElementText(el, ctx));
        break;
      case "animeCountBadge": {
        const count =
          el.metric === "watched"
            ? (ctx?.watchedCount ?? 0)
            : (ctx?.favoritesCount ?? 0);
        add(el.fontFamily, el.fontWeight, `${el.prefix}${count}${el.suffix}`);
        break;
      }
      case "achievementBadge":
        add(
          el.fontFamily,
          el.fontWeight,
          "視聴作品連続記録今期完走日未獲得0123456789（） ",
        );
        break;
      case "analysisBadge": {
        const lines = analysisBadgeLines(el.content, ctx?.analysis);
        const primary =
          lines.kind === "lines" ? lines.primary : "AI 視聴傾向（未分析）";
        add(el.fontFamily, el.fontWeight, primary);
        if (lines.kind === "lines" && lines.secondary) {
          add(el.fontFamily, "normal", lines.secondary);
        }
        break;
      }
      case "image":
      case "shape":
      case "qr":
      case "animeCollage":
        break;
    }
  }

  return [...byKey.values()].map(({ family, weight, chars }) => ({
    family,
    weight,
    text: uniqueCharacters(chars) || undefined,
  }));
}

export function documentFontRequestsKey(
  requests: readonly MeishiFontRequest[],
): string {
  return requests
    .map((r) => `${r.family}:${r.weight}:${r.text ?? ""}`)
    .sort()
    .join("|");
}
