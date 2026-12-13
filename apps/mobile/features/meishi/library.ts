import { newId } from "./defaults";
import type { MeishiCardData, MeishiDocument, MeishiLibrary } from "./types";

type AddOptions = { id?: string; name?: string; now?: number };

export function emptyLibrary(): MeishiLibrary {
  return { version: 1, cards: [], defaultCardId: null };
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
  };
  return {
    card,
    library: {
      ...library,
      cards: [...library.cards, card],
      defaultCardId: library.defaultCardId ?? card.id,
    },
  };
}

export function duplicateCard(
  library: MeishiLibrary,
  id: string,
  options: { id?: string; now?: number } = {},
): { library: MeishiLibrary; card: MeishiCardData } | null {
  const source = findCard(library, id);
  if (!source) return null;
  const now = options.now ?? Date.now();
  const card: MeishiCardData = {
    id: options.id ?? newId(),
    name: `${source.name} のコピー`,
    document: source.document,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const sourceIndex = library.cards.findIndex((c) => c.id === id);
  const cards = [...library.cards];
  cards.splice(sourceIndex + 1, 0, card);
  return { card, library: { ...library, cards } };
}

export function removeCard(library: MeishiLibrary, id: string): MeishiLibrary {
  const cards = library.cards.filter((c) => c.id !== id);
  if (cards.length === library.cards.length) return library;
  let defaultCardId = library.defaultCardId;
  if (defaultCardId === id) {
    const oldest = cards.reduce<MeishiCardData | null>(
      (acc, c) => (acc === null || c.createdAtMs < acc.createdAtMs ? c : acc),
      null,
    );
    defaultCardId = oldest?.id ?? null;
  }
  return { ...library, cards, defaultCardId };
}

export function setDefaultCard(
  library: MeishiLibrary,
  id: string,
): MeishiLibrary {
  if (!findCard(library, id)) return library;
  return { ...library, defaultCardId: id };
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
    cards: library.cards.map((c) =>
      c.id === id ? { ...c, document, updatedAtMs: now } : c,
    ),
  };
}

export function migrateLegacyDocument(
  document: MeishiDocument,
  options: AddOptions = {},
): MeishiLibrary {
  return addCard(emptyLibrary(), document, options).library;
}
