import { sortCardsByUpdatedAt } from "./library";
import type { MeishiCardData, MeishiDocument, MeishiLibrary } from "./types";

export type ServerMeishiCard = {
  id: string;
  name: string;
  document: MeishiDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type RemoteMeishiLibrary = {
  cards: ServerMeishiCard[];
  defaultCardId: string | null;
};

export type MergeOptions = {
  editingCardIds?: ReadonlySet<string>;
  generateId: () => string;
};

export type MergeResult = {
  library: MeishiLibrary;
  cardsToUpload: MeishiCardData[];
  shouldSyncDefault: boolean;
  shouldRepublishPublicSnapshot: boolean;
};

function parseTimestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function fromServerCard(card: ServerMeishiCard): MeishiCardData {
  return {
    id: card.id,
    name: card.name,
    document: card.document,
    createdAtMs: parseTimestampMs(card.createdAt),
    updatedAtMs: parseTimestampMs(card.updatedAt),
    revision: card.revision,
    pendingSync: false,
  };
}

function isSameCardContent(
  local: MeishiCardData,
  remote: ServerMeishiCard,
): boolean {
  return (
    local.name === remote.name &&
    JSON.stringify(local.document) === JSON.stringify(remote.document)
  );
}

export function mergeMeishiLibraries(
  local: MeishiLibrary,
  remote: RemoteMeishiLibrary,
  options: MergeOptions,
): MergeResult {
  const editingCardIds = options.editingCardIds ?? new Set<string>();
  const pendingDeletes = local.pendingDeletes ?? [];
  const pendingDeleteSet = new Set(pendingDeletes);
  const localById = new Map(local.cards.map((card) => [card.id, card]));
  const remoteById = new Map(remote.cards.map((card) => [card.id, card]));

  const mergedCards: MeishiCardData[] = [];
  const cardsToUpload: MeishiCardData[] = [];
  const idRemaps = new Map<string, string>();

  for (const remoteCard of remote.cards) {
    if (pendingDeleteSet.has(remoteCard.id)) continue;

    const localCard = localById.get(remoteCard.id);
    if (!localCard) {
      mergedCards.push(fromServerCard(remoteCard));
      continue;
    }

    if (editingCardIds.has(remoteCard.id)) {
      // 編集画面を開いている名刺は裏で上書きしない（保存時に 409 で解決する）。
      mergedCards.push(localCard);
      continue;
    }

    if (localCard.revision === undefined) {
      // 同期前から複数端末にあった同名刺 ID（主に card-legacy）の衝突。
      // 中身が同じならサーバ版に統合し、違えば新 ID を振って両方残す。
      mergedCards.push(fromServerCard(remoteCard));
      if (!isSameCardContent(localCard, remoteCard)) {
        const remapped: MeishiCardData = {
          ...localCard,
          id: options.generateId(),
          revision: undefined,
          pendingSync: true,
        };
        idRemaps.set(localCard.id, remapped.id);
        mergedCards.push(remapped);
        cardsToUpload.push(remapped);
      }
      continue;
    }

    if (remoteCard.revision > localCard.revision) {
      if (localCard.pendingSync) {
        mergedCards.push(localCard);
        cardsToUpload.push(localCard);
      } else {
        mergedCards.push(fromServerCard(remoteCard));
      }
      continue;
    }

    if (localCard.pendingSync) {
      mergedCards.push(localCard);
      cardsToUpload.push(localCard);
    } else {
      mergedCards.push(fromServerCard(remoteCard));
    }
  }

  for (const localCard of local.cards) {
    if (remoteById.has(localCard.id)) continue;

    if (editingCardIds.has(localCard.id)) {
      mergedCards.push(localCard);
      continue;
    }

    if (localCard.revision === undefined) {
      const pendingCard: MeishiCardData = { ...localCard, pendingSync: true };
      mergedCards.push(pendingCard);
      cardsToUpload.push(pendingCard);
      continue;
    }

    // revision 付きでサーバに無い名刺: 未送信のローカル編集があれば競合解決のため残し、
    // そうでなければ他端末で削除されたとみなして消す。
    if (localCard.pendingSync) {
      mergedCards.push(localCard);
      cardsToUpload.push(localCard);
    }
  }

  const sortedCards = sortCardsByUpdatedAt(mergedCards);
  const mergedIds = new Set(sortedCards.map((card) => card.id));

  const mappedLocalDefaultId = local.defaultCardId
    ? (idRemaps.get(local.defaultCardId) ?? local.defaultCardId)
    : null;
  const localDefaultIfPresent =
    mappedLocalDefaultId && mergedIds.has(mappedLocalDefaultId)
      ? mappedLocalDefaultId
      : null;

  let defaultCardId: string | null;
  let shouldSyncDefault = false;
  let shouldRepublishPublicSnapshot = false;

  if (local.pendingDefaultSync) {
    defaultCardId =
      localDefaultIfPresent ??
      (remote.defaultCardId && mergedIds.has(remote.defaultCardId)
        ? remote.defaultCardId
        : pickFallbackDefaultId(sortedCards));
    shouldSyncDefault = true;
  } else if (remote.defaultCardId && mergedIds.has(remote.defaultCardId)) {
    defaultCardId = remote.defaultCardId;
  } else if (remote.defaultCardId === null) {
    if (localDefaultIfPresent) {
      defaultCardId = localDefaultIfPresent;
      shouldSyncDefault = true;
      shouldRepublishPublicSnapshot = true;
    } else {
      defaultCardId = pickFallbackDefaultId(sortedCards);
      shouldSyncDefault = defaultCardId !== null;
    }
  } else {
    defaultCardId = pickFallbackDefaultId(sortedCards);
    shouldSyncDefault = true;
  }

  // 既定の名刺を優先してアップロードする（20 枚上限に当たる場合でも既定を残しやすくする）。
  const orderedUploads = sortCardsByUpdatedAt(cardsToUpload);
  if (defaultCardId) {
    const idx = orderedUploads.findIndex((c) => c.id === defaultCardId);
    if (idx > 0) {
      const [def] = orderedUploads.splice(idx, 1);
      if (def) orderedUploads.unshift(def);
    }
  }

  const library: MeishiLibrary = {
    version: 1,
    cards: sortedCards,
    defaultCardId,
    ...(pendingDeletes.length > 0 ? { pendingDeletes } : {}),
    ...(shouldSyncDefault ? { pendingDefaultSync: true } : {}),
    ...(local.limitExceededOnSync ? { limitExceededOnSync: true } : {}),
    ...(local.pendingSnapshotRepublish
      ? { pendingSnapshotRepublish: true }
      : {}),
  };

  return {
    library,
    cardsToUpload: orderedUploads,
    shouldSyncDefault,
    shouldRepublishPublicSnapshot,
  };
}

function pickFallbackDefaultId(
  cards: readonly MeishiCardData[],
): string | null {
  const oldest = cards.reduce<MeishiCardData | null>(
    (acc, c) => (acc === null || c.createdAtMs < acc.createdAtMs ? c : acc),
    null,
  );
  return oldest?.id ?? null;
}

export function applyServerCard(
  library: MeishiLibrary,
  serverCard: ServerMeishiCard,
): MeishiLibrary {
  const nextCard = fromServerCard(serverCard);
  const exists = library.cards.some((c) => c.id === serverCard.id);
  const nextCards = exists
    ? library.cards.map((c) => (c.id === serverCard.id ? nextCard : c))
    : [...library.cards, nextCard];
  return {
    ...library,
    cards: sortCardsByUpdatedAt(nextCards),
  };
}

export function applyServerCardDeleted(
  library: MeishiLibrary,
  cardId: string,
): MeishiLibrary {
  const cards = library.cards.filter((c) => c.id !== cardId);
  const pendingDeletes = (library.pendingDeletes ?? []).filter(
    (id) => id !== cardId,
  );
  let defaultCardId = library.defaultCardId;
  if (defaultCardId === cardId) {
    defaultCardId = pickFallbackDefaultId(cards);
  }
  return {
    ...library,
    cards,
    defaultCardId,
    ...(pendingDeletes.length > 0
      ? { pendingDeletes }
      : { pendingDeletes: undefined }),
  };
}
