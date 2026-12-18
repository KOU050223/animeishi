import { describe, expect, it } from "vitest";
import {
  applyServerCard,
  applyServerCardDeleted,
  mergeMeishiLibraries,
  type ServerMeishiCard,
} from "./syncLogic";
import type { MeishiCardData, MeishiDocument, MeishiLibrary } from "./types";

function doc(color: string): MeishiDocument {
  return {
    version: 1,
    canvas: {
      aspectRatio: 1.6,
      background: { kind: "solid", color },
    },
    elements: [],
  };
}

function localCard(partial: Partial<MeishiCardData> = {}): MeishiCardData {
  return {
    id: "card-1",
    name: "名刺 1",
    document: doc("#ffffff"),
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    ...partial,
  };
}

function serverCard(partial: Partial<ServerMeishiCard> = {}): ServerMeishiCard {
  return {
    id: "card-1",
    name: "名刺 1",
    document: doc("#ffffff"),
    revision: 1,
    createdAt: new Date(1_000).toISOString(),
    updatedAt: new Date(1_000).toISOString(),
    ...partial,
  };
}

describe("mergeMeishiLibraries", () => {
  it("サーバにだけある名刺を取り込み、updatedAt 降順に並べる", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [],
      defaultCardId: null,
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [
          serverCard({
            id: "old",
            updatedAt: new Date(1_000).toISOString(),
          }),
          serverCard({
            id: "new",
            updatedAt: new Date(5_000).toISOString(),
          }),
        ],
        defaultCardId: "old",
      },
      { generateId: () => "gen-1" },
    );

    expect(result.library.cards.map((c) => c.id)).toEqual(["new", "old"]);
    expect(result.library.defaultCardId).toBe("old");
    expect(result.cardsToUpload).toEqual([]);
    expect(result.shouldSyncDefault).toBe(false);
    expect(result.shouldRepublishPublicSnapshot).toBe(false);
  });

  it("サーバの revision が新しいとき、未送信編集が無ければサーバ版で更新する", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [localCard({ id: "c1", revision: 1, document: doc("#ffffff") })],
      defaultCardId: "c1",
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [
          serverCard({ id: "c1", revision: 2, document: doc("#111827") }),
        ],
        defaultCardId: "c1",
      },
      { generateId: () => "gen-1" },
    );

    expect(result.library.cards[0]?.revision).toBe(2);
    expect(result.library.cards[0]?.document).toEqual(doc("#111827"));
    expect(result.cardsToUpload).toEqual([]);
  });

  it("端末に revision の無い名刺はアップロード対象にし、サーバに既定が無ければ既定送信＋公開スナップショット撮り直しを指示する", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        localCard({ id: "pre-1", updatedAtMs: 1_000 }),
        localCard({ id: "pre-2", updatedAtMs: 2_000 }),
      ],
      defaultCardId: "pre-1",
    };
    const result = mergeMeishiLibraries(
      local,
      { cards: [], defaultCardId: null },
      { generateId: () => "gen-1" },
    );

    expect(result.library.cards.map((c) => c.id)).toEqual(["pre-2", "pre-1"]);
    // 既定の名刺がアップロード先頭に来る
    expect(result.cardsToUpload.map((c) => c.id)).toEqual(["pre-1", "pre-2"]);
    expect(result.library.defaultCardId).toBe("pre-1");
    expect(result.shouldSyncDefault).toBe(true);
    expect(result.shouldRepublishPublicSnapshot).toBe(true);
  });

  it("revision 付きでサーバに無い名刺は他端末で削除されたとみなし端末からも消す", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        localCard({ id: "kept", revision: 1 }),
        localCard({ id: "deleted-elsewhere", revision: 2 }),
      ],
      defaultCardId: "kept",
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [serverCard({ id: "kept", revision: 1 })],
        defaultCardId: "kept",
      },
      { generateId: () => "gen-1" },
    );

    expect(result.library.cards.map((c) => c.id)).toEqual(["kept"]);
    expect(result.cardsToUpload).toEqual([]);
  });

  it("同期前の複数端末で card-legacy の ID が衝突したとき、内容が違えば新 ID を振って両方残す", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        localCard({
          id: "card-legacy",
          name: "名刺 1",
          document: doc("#ef4444"),
          updatedAtMs: 2_000,
        }),
      ],
      defaultCardId: "card-legacy",
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [
          serverCard({
            id: "card-legacy",
            name: "名刺 1",
            document: doc("#111827"),
            revision: 1,
            updatedAt: new Date(1_000).toISOString(),
          }),
        ],
        defaultCardId: "card-legacy",
      },
      { generateId: () => "remapped-uuid" },
    );

    expect(result.library.cards.map((c) => c.id)).toEqual([
      "remapped-uuid",
      "card-legacy",
    ]);
    expect(result.cardsToUpload.map((c) => c.id)).toEqual(["remapped-uuid"]);
    // サーバに既定があるのでサーバの既定を優先し、スナップショット撮り直しは不要
    expect(result.library.defaultCardId).toBe("card-legacy");
    expect(result.shouldRepublishPublicSnapshot).toBe(false);
  });

  it("編集画面を開いている名刺は、サーバ側が更新・削除されていても裏で上書きしない", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        localCard({
          id: "editing-updated",
          revision: 1,
          document: doc("#ffffff"),
        }),
        localCard({
          id: "editing-deleted",
          revision: 1,
          document: doc("#111827"),
        }),
      ],
      defaultCardId: "editing-updated",
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [
          serverCard({
            id: "editing-updated",
            revision: 5,
            document: doc("#ef4444"),
          }),
        ],
        defaultCardId: "editing-updated",
      },
      {
        editingCardIds: new Set(["editing-updated", "editing-deleted"]),
        generateId: () => "gen-1",
      },
    );

    expect(
      result.library.cards.find((c) => c.id === "editing-updated")?.revision,
    ).toBe(1);
    expect(
      result.library.cards.find((c) => c.id === "editing-updated")?.document,
    ).toEqual(doc("#ffffff"));
    expect(
      result.library.cards.find((c) => c.id === "editing-deleted"),
    ).toBeDefined();
    expect(result.cardsToUpload).toEqual([]);
  });

  it("オフライン削除（pendingDeletes）がある名刺はサーバから返っても復活させない", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [localCard({ id: "c1", revision: 1 })],
      defaultCardId: "c1",
      pendingDeletes: ["c2"],
    };
    const result = mergeMeishiLibraries(
      local,
      {
        cards: [
          serverCard({ id: "c1", revision: 1 }),
          serverCard({ id: "c2", revision: 1 }),
        ],
        defaultCardId: "c1",
      },
      { generateId: () => "gen-1" },
    );

    expect(result.library.cards.map((c) => c.id)).toEqual(["c1"]);
  });

  it("applyServerCard と applyServerCardDeleted で競合解決後の状態を反映できる", () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        localCard({ id: "c1", revision: 1, pendingSync: true, updatedAtMs: 1 }),
        localCard({ id: "c2", revision: 1, updatedAtMs: 2 }),
      ],
      defaultCardId: "c1",
    };

    const replaced = applyServerCard(
      local,
      serverCard({
        id: "c1",
        revision: 3,
        document: doc("#ef4444"),
        updatedAt: new Date(10_000).toISOString(),
      }),
    );
    expect(replaced.cards[0]?.id).toBe("c1");
    expect(replaced.cards[0]?.revision).toBe(3);
    expect(replaced.cards[0]?.pendingSync).toBe(false);

    const deleted = applyServerCardDeleted(replaced, "c1");
    expect(deleted.cards.map((c) => c.id)).toEqual(["c2"]);
    expect(deleted.defaultCardId).toBe("c2");
  });
});
