import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import { newId } from "./defaults";
import type { MeishiCardData, MeishiDocument, MeishiLibrary } from "./types";

type AddOptions = { id?: string; name?: string; now?: number };

export function emptyLibrary(): MeishiLibrary {
  return { version: 1, cards: [], defaultCardId: null };
}

export function sortCardsByUpdatedAt(
  cards: readonly MeishiCardData[],
): MeishiCardData[] {
  return [...cards].sort(
    (a, b) =>
      b.updatedAtMs - a.updatedAtMs || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0),
  );
}

export function findCard(
  library: MeishiLibrary,
  id: string,
): MeishiCardData | null {
  return library.cards.find((c) => c.id === id) ?? null;
}

export function defaultCard(library: MeishiLibrary): MeishiCardData | null {
  if (!library.defaultCardId) return null;
  return findCard(library, library.defaultCardId);
}

const AUTO_NAME_PATTERN = /^名刺 (\d+)$/;

export function nextCardName(cards: MeishiCardData[]): string {
  const max = cards.reduce((acc, c) => {
    const m = AUTO_NAME_PATTERN.exec(c.name);
    return m ? Math.max(acc, Number(m[1])) : acc;
  }, 0);
  return `名刺 ${max + 1}`;
}

export function addCard(
  library: MeishiLibrary,
  document: MeishiDocument,
  options: AddOptions = {},
): { library: MeishiLibrary; card: MeishiCardData } {
  const now = options.now ?? Date.now();
  const card: MeishiCardData = {
    id: options.id ?? newId(),
    name: options.name ?? nextCardName(library.cards),
    document,
    createdAtMs: now,
    updatedAtMs: now,
    pendingSync: true,
  };
  const becameDefault = library.defaultCardId === null;
  return {
    card,
    library: {
      ...library,
      cards: sortCardsByUpdatedAt([...library.cards, card]),
      defaultCardId: library.defaultCardId ?? card.id,
      ...(becameDefault ? { pendingDefaultSync: true } : {}),
    },
  };
}

export function duplicateCard(
  library: MeishiLibrary,
  id: string,
  options: { id?: string; now?: number } = {},
): { library: MeishiLibrary; card: MeishiCardData } | null {
  if (library.cards.length >= MEISHI_MAX_CARDS) return null;
  const source = findCard(library, id);
  if (!source) return null;
  const now = options.now ?? Date.now();
  const card: MeishiCardData = {
    id: options.id ?? newId(),
    name: `${source.name} のコピー`,
    document: source.document,
    createdAtMs: now,
    updatedAtMs: now,
    pendingSync: true,
  };
  return {
    card,
    library: {
      ...library,
      cards: sortCardsByUpdatedAt([...library.cards, card]),
    },
  };
}

export function removeCard(library: MeishiLibrary, id: string): MeishiLibrary {
  const target = findCard(library, id);
  if (!target) return library;
  const cards = library.cards.filter((c) => c.id !== id);
  let defaultCardId = library.defaultCardId;
  let defaultChanged = false;
  if (defaultCardId === id) {
    const oldest = cards.reduce<MeishiCardData | null>(
      (acc, c) => (acc === null || c.createdAtMs < acc.createdAtMs ? c : acc),
      null,
    );
    defaultCardId = oldest?.id ?? null;
    defaultChanged = true;
  }
  const pendingDeletes =
    target.revision !== undefined
      ? Array.from(new Set([...(library.pendingDeletes ?? []), id]))
      : library.pendingDeletes;
  return {
    ...library,
    cards,
    defaultCardId,
    ...(pendingDeletes && pendingDeletes.length > 0 ? { pendingDeletes } : {}),
    ...(defaultChanged ? { pendingDefaultSync: true } : {}),
  };
}

export function setDefaultCard(
  library: MeishiLibrary,
  id: string,
): MeishiLibrary {
  if (!findCard(library, id)) return library;
  return { ...library, defaultCardId: id, pendingDefaultSync: true };
}

export function updateCardDocument(
  library: MeishiLibrary,
  id: string,
  document: MeishiDocument,
  options: { now?: number } = {},
): MeishiLibrary {
  const now = options.now ?? Date.now();
  return {
    ...library,
    cards: sortCardsByUpdatedAt(
      library.cards.map((c) =>
        c.id === id
          ? { ...c, document, updatedAtMs: now, pendingSync: true }
          : c,
      ),
    ),
  };
}

export function migrateLegacyDocument(
  document: MeishiDocument,
  options: AddOptions = {},
): MeishiLibrary {
  return addCard(emptyLibrary(), document, options).library;
}
