import { Directory, File, Paths } from "expo-file-system";
import * as Font from "expo-font";
import {
  MEISHI_CUSTOM_FONT_DEFINITIONS,
  isMeishiCustomFontFamily,
  meishiFontApiPath,
  meishiFontFileName,
  meishiFontNativeName,
  resolveMeishiFontWeight,
  type MeishiCustomFontFamily,
  type MeishiFontFamily,
  type MeishiFontWeight,
  type MeishiFontWeightKey,
} from "@animeishi/shared";
import { apiUrl } from "@mobile/lib/apiUrl";
import { fontWeightToRn } from "./documentFonts";
import type {
  MeishiFontPlatformLoader,
  MeishiFontRequest,
  MeishiResolvedTextFontStyle,
} from "./types";

const CACHE_DIR_NAME = "meishi-fonts";

const loadedNames = new Set<string>();
const inFlight = new Map<string, Promise<boolean>>();
const listeners = new Set<() => void>();
let snapshotVersion = 0;

function notify(): void {
  snapshotVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

function getCacheDir(): Directory {
  return new Directory(Paths.cache, CACHE_DIR_NAME);
}

function isFontLoadedInRuntime(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): boolean {
  const name = meishiFontNativeName(family, weight);
  if (loadedNames.has(name)) return true;
  if (Font.isLoaded(name)) {
    loadedNames.add(name);
    return true;
  }
  return false;
}

async function ensureCachedFile(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): Promise<File> {
  const cacheDir = getCacheDir();
  if (!cacheDir.exists) {
    cacheDir.create({ intermediates: true, idempotent: true });
  }
  const fileName = meishiFontFileName(family, weight);
  const cachedFile = new File(cacheDir, fileName);
  if (cachedFile.exists && cachedFile.size > 0) {
    return cachedFile;
  }

  const url = `${apiUrl.replace(/\/+$/, "")}${meishiFontApiPath(family, weight)}`;
  const tempFile = new File(
    cacheDir,
    `${fileName}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`,
  );
  try {
    await File.downloadFileAsync(url, tempFile, { idempotent: true });
    if (!tempFile.exists || tempFile.size === 0) {
      throw new Error(`Downloaded font file is empty: ${fileName}`);
    }
    if (cachedFile.exists) {
      cachedFile.delete();
    }
    await tempFile.move(cachedFile);
    return cachedFile;
  } catch (err) {
    try {
      if (tempFile.exists) tempFile.delete();
    } catch {}
    throw err;
  }
}

function loadFont({ family, weight }: MeishiFontRequest): Promise<boolean> {
  const name = meishiFontNativeName(family, weight);
  if (isFontLoadedInRuntime(family, weight)) {
    return Promise.resolve(true);
  }
  const pending = inFlight.get(name);
  if (pending) return pending;

  const task = (async (): Promise<boolean> => {
    let cachedFile: File | null = null;
    try {
      cachedFile = await ensureCachedFile(family, weight);
      await Font.loadAsync({ [name]: { uri: cachedFile.uri } });
      loadedNames.add(name);
      return true;
    } catch {
      // 壊れたキャッシュファイルで Font.loadAsync が失敗した場合に備え削除して次回再取得できるようにする。
      if (cachedFile) {
        try {
          if (cachedFile.exists) cachedFile.delete();
        } catch {}
      }
      return false;
    } finally {
      inFlight.delete(name);
      notify();
    }
  })();

  inFlight.set(name, task);
  notify();
  return task;
}

export const meishiFontLoader: MeishiFontPlatformLoader = {
  isLoaded(family, weight) {
    return isFontLoadedInRuntime(family, weight);
  },

  isLoading(family, weight) {
    return inFlight.has(meishiFontNativeName(family, weight));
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
    const resolvedWeight = resolveMeishiFontWeight(family, weight);
    if (isFontLoadedInRuntime(family, resolvedWeight)) {
      // 単一ウェイトの TTF を個別名で登録しているため fontWeight は渡さない。
      // Android での擬似太字や iOS CoreText のウェイト不一致によるシステムフォントへのフォールバックを防ぐ。
      return {
        fontFamily: meishiFontNativeName(family, resolvedWeight),
        fontWeight: undefined,
      };
    }
    return { fontFamily: undefined, fontWeight: fontWeightToRn(weight) };
  },

  prefetchPickerFonts() {
    // ネイティブで全 14 書体を一斉ダウンロードすると標準ウェイトだけで約 61MB になるため、
    // 一覧表示時には通信せず、すでに端末キャッシュにある書体だけを登録して実書体でプレビューする。
    try {
      const cacheDir = getCacheDir();
      if (!cacheDir.exists) return;
      for (const def of MEISHI_CUSTOM_FONT_DEFINITIONS) {
        if (isFontLoadedInRuntime(def.id, 400)) continue;
        const cachedFile = new File(cacheDir, meishiFontFileName(def.id, 400));
        if (cachedFile.exists && cachedFile.size > 0) {
          void loadFont({ family: def.id, weight: 400 });
        }
      }
    } catch {}
  },

  async prepareDocumentFontsForExport(requests) {
    if (requests.length === 0) return undefined;
    await Promise.all(requests.map((req) => loadFont(req)));
    return undefined;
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
    loadedNames.clear();
    inFlight.clear();
    listeners.clear();
    snapshotVersion = 0;
  },
};
