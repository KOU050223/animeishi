import i18next from "i18next";
import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { ApiRequestError, readRetryAfterSeconds } from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { newId } from "./defaults";
import { loadMeishiLibrary, updateMeishiLibrary } from "./storage";
import {
  applyServerCard,
  applyServerCardDeleted,
  mergeMeishiLibraries,
  type RemoteMeishiLibrary,
  type ServerMeishiCard,
} from "./syncLogic";
import type { MeishiCardData } from "./types";

export type { ServerMeishiCard };

export type MeishiSyncConflict = {
  cardId: string;
  cardName: string;
  serverCard: ServerMeishiCard | null;
};

export type PushCardOutcome =
  | { status: "ok"; card: ServerMeishiCard }
  | { status: "conflict"; serverCard: ServerMeishiCard | null }
  | { status: "limit_exceeded" }
  | { status: "too_large" }
  | { status: "offline" };

export type SyncMeishiResult = {
  ok: boolean;
  conflicts: MeishiSyncConflict[];
};

class MeishiConflictError extends Error {
  constructor(readonly serverCard: ServerMeishiCard | null) {
    super("Meishi card conflict");
    this.name = "MeishiConflictError";
  }
}

const editingCardCounts = new Map<string, number>();

export function markCardEditing(cardId: string): void {
  editingCardCounts.set(cardId, (editingCardCounts.get(cardId) ?? 0) + 1);
}

export function unmarkCardEditing(cardId: string): void {
  const next = (editingCardCounts.get(cardId) ?? 0) - 1;
  if (next <= 0) editingCardCounts.delete(cardId);
  else editingCardCounts.set(cardId, next);
}

export function getEditingCardIds(): ReadonlySet<string> {
  return new Set(editingCardCounts.keys());
}

async function fetchServerMeishiCards(): Promise<RemoteMeishiLibrary> {
  const res = await apiClient.me["meishi-cards"].$get(undefined, {
    fetch: apiFetch({ errorMessage: "名刺の同期に失敗しました" }),
  });
  return await readOkJson(res);
}

async function putServerMeishiCard(
  card: MeishiCardData,
  baseRevision: number | undefined,
): Promise<PushCardOutcome> {
  try {
    const res = await apiClient.me["meishi-cards"][":id"].$put(
      {
        param: { id: card.id },
        json: {
          name: card.name,
          document: card.document,
          ...(baseRevision !== undefined ? { baseRevision } : {}),
        },
      },
      {
        fetch: apiFetch({
          onHttpError: async (response) => {
            const raw = (await response.json().catch(() => null)) as {
              code?: string;
              card?: ServerMeishiCard | null;
            } | null;
            if (
              response.status === 409 &&
              raw?.code === "meishi_card_conflict"
            ) {
              return new MeishiConflictError(raw.card ?? null);
            }
            return new ApiRequestError(
              response.status,
              apiErrorMessage(raw?.code) ??
                i18next.t("名刺の同期に失敗しました"),
              raw?.code,
              readRetryAfterSeconds(response),
            );
          },
        }),
      },
    );
    const body = await readOkJson(res);
    return { status: "ok", card: body.card };
  } catch (error) {
    if (error instanceof MeishiConflictError) {
      return { status: "conflict", serverCard: error.serverCard };
    }
    if (error instanceof ApiRequestError) {
      if (error.code === "meishi_card_limit") {
        return { status: "limit_exceeded" };
      }
      if (error.code === "meishi_document_too_large") {
        return { status: "too_large" };
      }
    }
    return { status: "offline" };
  }
}

async function deleteServerMeishiCard(
  cardId: string,
): Promise<{ defaultCardId: string | null }> {
  const res = await apiClient.me["meishi-cards"][":id"].$delete(
    { param: { id: cardId } },
    { fetch: apiFetch({ errorMessage: "名刺の削除に失敗しました" }) },
  );
  return await readOkJson(res);
}

async function putServerMeishiDefault(
  cardId: string | null,
): Promise<{ defaultCardId: string | null }> {
  const res = await apiClient.me["meishi-default"].$put(
    { json: { cardId } },
    { fetch: apiFetch({ errorMessage: "既定の名刺の更新に失敗しました" }) },
  );
  return await readOkJson(res);
}

export async function pushCardToServer(
  cardId: string,
  options?: { overrideBaseRevision?: number | null },
): Promise<PushCardOutcome> {
  const library = await loadMeishiLibrary();
  const card = library?.cards.find((c) => c.id === cardId);
  if (!card) return { status: "offline" };

  const baseRevision =
    options?.overrideBaseRevision !== undefined
      ? (options.overrideBaseRevision ?? undefined)
      : card.revision;

  const outcome = await putServerMeishiCard(card, baseRevision);

  if (outcome.status === "ok") {
    const { library: updated } = await updateMeishiLibrary((lib) => ({
      library: applyServerCard(lib, outcome.card),
      result: undefined,
    }));
    if (updated.pendingDefaultSync && updated.defaultCardId === cardId) {
      await pushDefaultToServer(cardId);
    }
  } else if (outcome.status === "limit_exceeded") {
    await updateMeishiLibrary((lib) => ({
      library: { ...lib, limitExceededOnSync: true },
      result: undefined,
    }));
  }

  return outcome;
}

export function resolveCardConflictWithOverwrite(
  cardId: string,
  serverCard: ServerMeishiCard | null,
): Promise<PushCardOutcome> {
  return pushCardToServer(cardId, {
    overrideBaseRevision: serverCard ? serverCard.revision : null,
  });
}

export async function resolveCardConflictWithServer(
  cardId: string,
  serverCard: ServerMeishiCard | null,
): Promise<void> {
  await updateMeishiLibrary((lib) => ({
    library: serverCard
      ? applyServerCard(lib, serverCard)
      : applyServerCardDeleted(lib, cardId),
    result: undefined,
  }));
}

export async function pushDeleteToServer(cardId: string): Promise<boolean> {
  try {
    const res = await deleteServerMeishiCard(cardId);
    await updateMeishiLibrary((lib) => {
      const pendingDeletes = (lib.pendingDeletes ?? []).filter(
        (id) => id !== cardId,
      );
      const pendingDefaultSync =
        lib.pendingDefaultSync && lib.defaultCardId !== res.defaultCardId
          ? true
          : undefined;
      return {
        library: {
          ...lib,
          pendingDeletes:
            pendingDeletes.length > 0 ? pendingDeletes : undefined,
          pendingDefaultSync,
        },
        result: undefined,
      };
    });
    return true;
  } catch {
    return false;
  }
}

export async function pushDefaultToServer(
  cardId: string | null,
): Promise<boolean> {
  if (cardId !== null) {
    const library = await loadMeishiLibrary();
    const card = library?.cards.find((c) => c.id === cardId);
    if (card && card.revision === undefined) {
      const uploaded = await pushCardToServer(cardId);
      if (uploaded.status !== "ok") return false;
    }
  }

  try {
    await putServerMeishiDefault(cardId);
    await updateMeishiLibrary((lib) => ({
      library: { ...lib, pendingDefaultSync: undefined },
      result: undefined,
    }));
    return true;
  } catch {
    return false;
  }
}

export async function clearPendingSnapshotRepublish(): Promise<void> {
  await updateMeishiLibrary((lib) => ({
    library: { ...lib, pendingSnapshotRepublish: undefined },
    result: undefined,
  }));
}

let syncInFlight: Promise<SyncMeishiResult> | null = null;

export function syncMeishiLibrary(options?: {
  onConflict?: (conflict: MeishiSyncConflict) => void;
}): Promise<SyncMeishiResult> {
  if (syncInFlight) return syncInFlight;

  const run = (async (): Promise<SyncMeishiResult> => {
    // 1. オフラインで削除された名刺を先にサーバへ反映し、GET で復活しないようにする。
    const before = await loadMeishiLibrary();
    for (const deleteId of before?.pendingDeletes ?? []) {
      await pushDeleteToServer(deleteId);
    }

    // 2. サーバ側の最新状態を取得する。オフラインや未認証なら端末内データを維持して終える。
    let remote: RemoteMeishiLibrary;
    try {
      remote = await fetchServerMeishiCards();
    } catch {
      return { ok: false, conflicts: [] };
    }

    // 3. 端末とサーバをマージして保存する（編集中の名刺は保護する）。
    const { result: merge } = await updateMeishiLibrary((current) => {
      const merged = mergeMeishiLibraries(current, remote, {
        editingCardIds: getEditingCardIds(),
        generateId: newId,
      });
      return { library: merged.library, result: merged };
    });

    // 4. 未送信の名刺をアップロードする（20 枚上限に当たったら残りは未送信のまま残す）。
    let hitLimit = false;
    const conflicts: MeishiSyncConflict[] = [];
    for (const card of merge.cardsToUpload) {
      if (hitLimit && card.revision === undefined) continue;
      const outcome = await pushCardToServer(card.id);
      if (outcome.status === "limit_exceeded") {
        hitLimit = true;
      } else if (outcome.status === "conflict") {
        const conflict: MeishiSyncConflict = {
          cardId: card.id,
          cardName: card.name,
          serverCard: outcome.serverCard,
        };
        conflicts.push(conflict);
        options?.onConflict?.(conflict);
      }
    }

    // 5. 既定の名刺をサーバへ送る。初回同期でサーバに既定が無かった場合は公開スナップショットも撮り直す。
    let pushedInitialDefault = false;
    if (merge.shouldSyncDefault) {
      const afterUploads = await loadMeishiLibrary();
      const targetDefaultId = afterUploads?.defaultCardId ?? null;
      const defaultSyncedOnServer =
        targetDefaultId === null ||
        afterUploads?.cards.some(
          (c) => c.id === targetDefaultId && c.revision !== undefined,
        );
      if (defaultSyncedOnServer) {
        const defaultOk = await pushDefaultToServer(targetDefaultId);
        if (
          defaultOk &&
          merge.shouldRepublishPublicSnapshot &&
          targetDefaultId !== null
        ) {
          pushedInitialDefault = true;
        }
      }
    }

    // 6. 上限超過フラグと公開スナップショット再撮影フラグを整える。
    await updateMeishiLibrary((lib) => {
      const hasUnsyncedNew = lib.cards.some((c) => c.revision === undefined);
      const limitExceededOnSync = hitLimit
        ? true
        : hasUnsyncedNew && lib.cards.length > MEISHI_MAX_CARDS
          ? true
          : undefined;
      const pendingSnapshotRepublish =
        pushedInitialDefault || lib.pendingSnapshotRepublish ? true : undefined;
      return {
        library: {
          ...lib,
          limitExceededOnSync,
          pendingSnapshotRepublish,
        },
        result: undefined,
      };
    });

    return { ok: true, conflicts };
  })();

  syncInFlight = run;
  return run.finally(() => {
    if (syncInFlight === run) syncInFlight = null;
  });
}
