import type { TextStyle } from "react-native";
import {
  MEISHI_CUSTOM_FONT_DEFINITIONS,
  getMeishiFontDefinition,
  googleFontsCssUrl,
  isMeishiCustomFontFamily,
  resolveMeishiFontWeight,
  type MeishiCustomFontFamily,
  type MeishiFontFamily,
  type MeishiFontWeight,
  type MeishiFontWeightKey,
} from "@animeishi/shared";
import { fontWeightToRn, uniqueCharacters } from "./documentFonts";
import type {
  MeishiFontPlatformLoader,
  MeishiFontRequest,
  MeishiResolvedTextFontStyle,
} from "./types";

const injectedStylesheets = new Map<MeishiCustomFontFamily, Promise<boolean>>();
const loadedFaces = new Set<string>();
const inFlightLoads = new Map<string, Promise<boolean>>();
const embedCssCache = new Map<string, string>();
const listeners = new Set<() => void>();
let snapshotVersion = 0;

function notify(): void {
  snapshotVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

function faceKey(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): string {
  return `${family}:${weight}`;
}

function ensureStylesheet(family: MeishiCustomFontFamily): Promise<boolean> {
  if (typeof document === "undefined" || !document.head) {
    return Promise.resolve(false);
  }
  const existingPromise = injectedStylesheets.get(family);
  if (existingPromise) return existingPromise;

  const existingLink = document.head.querySelector<HTMLLinkElement>(
    `link[data-meishi-font="${family}"]`,
  );
  if (existingLink) {
    const resolved = Promise.resolve(true);
    injectedStylesheets.set(family, resolved);
    return resolved;
  }

  const promise = new Promise<boolean>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.crossOrigin = "anonymous";
    link.href = googleFontsCssUrl(family, { display: "swap" });
    link.dataset.meishiFont = family;

    const cleanup = () => {
      link.removeEventListener("load", onLoad);
      link.removeEventListener("error", onError);
    };
    const onLoad = () => {
      cleanup();
      resolve(true);
    };
    const onError = () => {
      cleanup();
      link.remove();
      injectedStylesheets.delete(family);
      resolve(false);
    };
    link.addEventListener("load", onLoad);
    link.addEventListener("error", onError);
    document.head.appendChild(link);
  });

  injectedStylesheets.set(family, promise);
  return promise;
}

function loadFont(request: MeishiFontRequest): Promise<boolean> {
  const { family, weight } = request;
  const chars = request.text ? uniqueCharacters(request.text) : "";
  const dedupeKey = `${faceKey(family, weight)}:${chars}`;
  const pending = inFlightLoads.get(dedupeKey);
  if (pending) return pending;

  const task = (async (): Promise<boolean> => {
    try {
      const ok = await ensureStylesheet(family);
      if (!ok) return false;

      const def = getMeishiFontDefinition(family);
      if (typeof document !== "undefined" && document.fonts?.load) {
        const sample = chars || def.label;
        await document.fonts.load(
          `${weight} 16px "${def.googleFontFamily}"`,
          sample,
        );
      }
      loadedFaces.add(faceKey(family, weight));
      return true;
    } catch {
      return false;
    } finally {
      inFlightLoads.delete(dedupeKey);
      notify();
    }
  })();

  inFlightLoads.set(dedupeKey, task);
  notify();
  return task;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * html-to-image へ渡す @font-face CSS を、対象カードで使われている文字だけに
 * サブセットした Google Fonts CSS2 から生成して data URL 化する。
 * 日本語フォントの全 unicode-range（100+ チャンク）を丸ごと埋め込むのを避け、
 * 1 書体あたり数 KB で高速に書き出すため。
 */
async function buildSubsetEmbedCss(
  request: MeishiFontRequest,
): Promise<string> {
  const def = getMeishiFontDefinition(request.family);
  const chars = uniqueCharacters(request.text || def.label);
  const cacheKey = `${request.family}:${request.weight}:${chars}`;
  const cached = embedCssCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const cssUrl = googleFontsCssUrl(request.family, {
    weights: [request.weight],
    text: chars,
  });
  const cssRes = await fetch(cssUrl);
  if (!cssRes.ok) return "";
  let cssText = await cssRes.text();

  const urls = [...cssText.matchAll(/url\((["']?)(https:\/\/[^"')]+)\1\)/g)];
  for (const match of urls) {
    const fullMatch = match[0];
    const fontUrl = match[2];
    if (!fontUrl) continue;
    const fontRes = await fetch(fontUrl);
    if (!fontRes.ok) continue;
    const mime =
      fontRes.headers.get("content-type")?.split(";")[0]?.trim() ||
      "font/woff2";
    const bytes = new Uint8Array(await fontRes.arrayBuffer());
    const dataUrl = `data:${mime};base64,${bytesToBase64(bytes)}`;
    cssText = cssText.replace(fullMatch, `url(${dataUrl})`);
  }

  embedCssCache.set(cacheKey, cssText);
  return cssText;
}

export const meishiFontLoader: MeishiFontPlatformLoader = {
  isLoaded(family, weight) {
    return loadedFaces.has(faceKey(family, weight));
  },

  isLoading(family, weight) {
    const prefix = `${faceKey(family, weight)}:`;
    for (const key of inFlightLoads.keys()) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  },

  load(request) {
    return loadFont(request);
  },

  resolveStyle(
    family: MeishiFontFamily,
    weight: MeishiFontWeightKey,
  ): MeishiResolvedTextFontStyle {
    if (family === "system" || !isMeishiCustomFontFamily(family)) {
      return { fontFamily: undefined, fontWeight: fontWeightToRn(weight) };
    }
    const def = getMeishiFontDefinition(family);
    const resolvedWeight = resolveMeishiFontWeight(family, weight);
    return {
      fontFamily: `"${def.googleFontFamily}", ${def.fallbackGeneric}`,
      fontWeight: String(resolvedWeight) as TextStyle["fontWeight"],
    };
  },

  prefetchPickerFonts() {
    // Web は Google Fonts CSS2 の unicode-range により一覧ラベルの ASCII 部分だけ
    // （1 書体あたり数 KB）が取得されるため、一覧表示時に 14 書体すべてを読み込む。
    for (const def of MEISHI_CUSTOM_FONT_DEFINITIONS) {
      void ensureStylesheet(def.id);
    }
  },

  async prepareDocumentFontsForExport(requests) {
    if (requests.length === 0) return undefined;
    await Promise.all(requests.map((req) => loadFont(req)));
    const cssParts = await Promise.all(
      requests.map((req) => buildSubsetEmbedCss(req).catch(() => "")),
    );
    const combined = cssParts.filter(Boolean).join("\n");
    return combined || undefined;
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  getSnapshot() {
    return snapshotVersion;
  },

  resetForTest() {
    injectedStylesheets.clear();
    loadedFaces.clear();
    inFlightLoads.clear();
    embedCssCache.clear();
    listeners.clear();
    snapshotVersion = 0;
  },
};
