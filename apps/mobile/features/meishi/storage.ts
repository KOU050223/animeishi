import AsyncStorage from "@react-native-async-storage/async-storage";
import { emptyLibrary, migrateLegacyDocument } from "./library";
import type { MeishiDocument, MeishiLibrary } from "./types";

const LIBRARY_KEY = "meishi-library:v1";
const LEGACY_KEY = "meishi-document:v1";

const LEGACY_MIGRATED_CARD_ID = "card-legacy";

type LibraryListener = (library: MeishiLibrary) => void;
const listeners = new Set<LibraryListener>();

function notifyListeners(library: MeishiLibrary): void {
  for (const listener of listeners) {
    listener(library);
  }
}

export function subscribeMeishiLibrary(listener: LibraryListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let meishiQueue: Promise<unknown> = Promise.resolve();

function enqueueMeishiJob<T>(job: () => Promise<T>): Promise<T> {
  const run = meishiQueue.then(job, job);
  meishiQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function loadMeishiDocument(): Promise<MeishiDocument | null> {
  try {
    const raw = await AsyncStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
      return null;
    }
    return parsed as MeishiDocument;
  } catch {
    return null;
  }
}

export function clearMeishiDocument(): Promise<void> {
  return enqueueMeishiJob(async () => {
    try {
      await AsyncStorage.multiRemove([LEGACY_KEY, LIBRARY_KEY]);
    } catch {}
    notifyListeners(emptyLibrary());
  });
}

export function loadMeishiLibrary(): Promise<MeishiLibrary | null> {
  return enqueueMeishiJob(loadMeishiLibraryUnlocked);
}

async function loadMeishiLibraryUnlocked(): Promise<MeishiLibrary | null> {
  try {
    const raw = await AsyncStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.version === 1) {
        return parsed as MeishiLibrary;
      }
      return null;
    }
  } catch {
    return null;
  }

  const legacy = await loadMeishiDocument();
  if (!legacy) return null;
  const migrated = migrateLegacyDocument(legacy, {
    id: LEGACY_MIGRATED_CARD_ID,
  });
  // 移行の書き込みに失敗しても旧形式が残るだけで、次回の読み込みでやり直せる。
  await saveMeishiLibraryUnlocked(migrated).catch(() => {});
  return migrated;
}

export function saveMeishiLibrary(library: MeishiLibrary): Promise<void> {
  return enqueueMeishiJob(() => saveMeishiLibraryUnlocked(library));
}

async function saveMeishiLibraryUnlocked(
  library: MeishiLibrary,
): Promise<void> {
  await AsyncStorage.multiSet([[LIBRARY_KEY, JSON.stringify(library)]]);
  await AsyncStorage.removeItem(LEGACY_KEY);
  notifyListeners(library);
}

export type MeishiLibraryUpdate<T> = {
  library: MeishiLibrary;
  result: T;
};

export function updateMeishiLibrary<T>(
  updater: (library: MeishiLibrary) => MeishiLibraryUpdate<T>,
): Promise<MeishiLibraryUpdate<T>> {
  return enqueueMeishiJob(async () => {
    const current = (await loadMeishiLibraryUnlocked()) ?? emptyLibrary();
    const out = updater(current);
    await saveMeishiLibraryUnlocked(out.library);
    return out;
  });
}
