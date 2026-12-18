import AsyncStorage from "@react-native-async-storage/async-storage";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { loadMeishiLibrary, saveMeishiLibrary } from "./storage";
import {
  markCardEditing,
  pushCardToServer,
  resolveCardConflictWithOverwrite,
  resolveCardConflictWithServer,
  syncMeishiLibrary,
  unmarkCardEditing,
  type ServerMeishiCard,
} from "./sync";
import type { MeishiDocument, MeishiLibrary } from "./types";

function doc(color = "#ffffff"): MeishiDocument {
  return {
    version: 1,
    canvas: {
      aspectRatio: 1.6,
      background: { kind: "solid", color },
    },
    elements: [],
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

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function parseJsonBody(init?: RequestInit): Record<string, unknown> {
  if (typeof init?.body !== "string") {
    throw new Error("Expected string JSON body");
  }
  return JSON.parse(init.body) as Record<string, unknown>;
}

const mockFetch = jest.fn();
const originalFetch = global.fetch;

beforeEach(async () => {
  await AsyncStorage.clear();
  resetAuth();
  const auth = loggedInUser({ userId: "user_1" });
  auth.getToken = async () => "test-jwt";
  mockFetch.mockReset();
  global.fetch = mockFetch;
});

afterAll(() => {
  global.fetch = originalFetch;
});

describe("meishi sync", () => {
  it("初回同期: サーバに既定が無く端末の未送信名刺を送ったとき、既定を送り公開スナップショット再撮影フラグを立てる", async () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        {
          id: "card-local",
          name: "名刺 1",
          document: doc("#ef4444"),
          createdAtMs: 1_000,
          updatedAtMs: 1_000,
        },
      ],
      defaultCardId: "card-local",
    };
    await saveMeishiLibrary(local);

    const created = serverCard({
      id: "card-local",
      name: "名刺 1",
      document: doc("#ef4444"),
      revision: 1,
      updatedAt: new Date(5_000).toISOString(),
    });

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url.endsWith("/me/meishi-cards") && method === "GET") {
        return jsonResponse({ cards: [], defaultCardId: null }, 200);
      }
      if (url.endsWith("/me/meishi-cards/card-local") && method === "PUT") {
        const body = parseJsonBody(init);
        expect(body.baseRevision).toBeUndefined();
        return jsonResponse({ card: created }, 201);
      }
      if (url.endsWith("/me/meishi-default") && method === "PUT") {
        const body = parseJsonBody(init);
        expect(body).toEqual({ cardId: "card-local" });
        return jsonResponse({ defaultCardId: "card-local" }, 200);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    const result = await syncMeishiLibrary();
    expect(result.ok).toBe(true);

    const stored = await loadMeishiLibrary();
    expect(stored?.cards).toHaveLength(1);
    expect(stored?.cards[0]?.revision).toBe(1);
    expect(stored?.cards[0]?.pendingSync).toBe(false);
    expect(stored?.defaultCardId).toBe("card-local");
    expect(stored?.pendingDefaultSync).toBeUndefined();
    expect(stored?.pendingSnapshotRepublish).toBe(true);
  });

  it("初回同期で 20 枚上限に当たった名刺は未送信のまま端末に残り、limitExceededOnSync が立つ", async () => {
    const local: MeishiLibrary = {
      version: 1,
      cards: [
        {
          id: "local-extra-1",
          name: "名刺 A",
          document: doc("#ffffff"),
          createdAtMs: 2_000,
          updatedAtMs: 2_000,
        },
        {
          id: "local-extra-2",
          name: "名刺 B",
          document: doc("#111827"),
          createdAtMs: 1_000,
          updatedAtMs: 1_000,
        },
      ],
      defaultCardId: "local-extra-1",
    };
    await saveMeishiLibrary(local);

    const remoteCards = Array.from({ length: 20 }, (_, i) =>
      serverCard({
        id: `remote-${i + 1}`,
        name: `サーバ ${i + 1}`,
        updatedAt: new Date(10_000 + i).toISOString(),
      }),
    );

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url.endsWith("/me/meishi-cards") && method === "GET") {
        return jsonResponse(
          { cards: remoteCards, defaultCardId: "remote-1" },
          200,
        );
      }
      if (url.includes("/me/meishi-cards/local-extra") && method === "PUT") {
        return jsonResponse(
          { error: "Limit reached", code: "meishi_card_limit" },
          400,
        );
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    await syncMeishiLibrary();

    const stored = await loadMeishiLibrary();
    expect(stored?.cards).toHaveLength(22);
    expect(stored?.limitExceededOnSync).toBe(true);
    const unsynced = stored?.cards.filter((c) => c.revision === undefined);
    expect(unsynced?.map((c) => c.id).sort()).toEqual([
      "local-extra-1",
      "local-extra-2",
    ]);
    expect(unsynced?.every((c) => c.pendingSync === true)).toBe(true);
  });

  it("オフライン保存後にオンライン復帰すると未送信の名刺が再送される", async () => {
    await saveMeishiLibrary({
      version: 1,
      cards: [
        {
          id: "offline-1",
          name: "オフライン名刺",
          document: doc("#22c55e"),
          createdAtMs: 1_000,
          updatedAtMs: 1_000,
          revision: 1,
          pendingSync: true,
        },
      ],
      defaultCardId: "offline-1",
    });

    // 1 回目: オフライン失敗
    mockFetch.mockRejectedValueOnce(new Error("offline"));
    const first = await pushCardToServer("offline-1");
    expect(first.status).toBe("offline");
    expect((await loadMeishiLibrary())?.cards[0]?.pendingSync).toBe(true);

    // 2 回目: オンライン復帰後の同期で再送成功
    const serverV1 = serverCard({
      id: "offline-1",
      name: "オフライン名刺",
      document: doc("#ffffff"),
      revision: 1,
    });
    const serverV2 = serverCard({
      id: "offline-1",
      name: "オフライン名刺",
      document: doc("#22c55e"),
      revision: 2,
      updatedAt: new Date(9_000).toISOString(),
    });

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url.endsWith("/me/meishi-cards") && method === "GET") {
        return jsonResponse(
          { cards: [serverV1], defaultCardId: "offline-1" },
          200,
        );
      }
      if (url.endsWith("/me/meishi-cards/offline-1") && method === "PUT") {
        const body = parseJsonBody(init);
        expect(body.baseRevision).toBe(1);
        return jsonResponse({ card: serverV2 }, 200);
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    await syncMeishiLibrary();
    const stored = await loadMeishiLibrary();
    expect(stored?.cards[0]?.revision).toBe(2);
    expect(stored?.cards[0]?.pendingSync).toBe(false);
    expect(stored?.cards[0]?.document).toEqual(doc("#22c55e"));
  });

  it("409 競合時に「上書き」はサーバの revision で送り直し、「読み込み」はサーバ内容で置き換える", async () => {
    await saveMeishiLibrary({
      version: 1,
      cards: [
        {
          id: "c1",
          name: "ローカル",
          document: doc("#ef4444"),
          createdAtMs: 1_000,
          updatedAtMs: 2_000,
          revision: 1,
          pendingSync: true,
        },
      ],
      defaultCardId: "c1",
    });

    const latestServer = serverCard({
      id: "c1",
      name: "別端末",
      document: doc("#3b82f6"),
      revision: 3,
      updatedAt: new Date(3_000).toISOString(),
    });

    // 初回送信 -> 409
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        {
          error: "Conflict",
          code: "meishi_card_conflict",
          card: latestServer,
        },
        409,
      ),
    );
    const conflict = await pushCardToServer("c1");
    expect(conflict).toEqual({
      status: "conflict",
      serverCard: latestServer,
    });

    // 上書きを選択 -> baseRevision=3 で再送し revision=4 で保存される
    mockFetch.mockImplementationOnce(
      async (_url: string, init?: RequestInit) => {
        const body = parseJsonBody(init);
        expect(body.baseRevision).toBe(3);
        return jsonResponse(
          {
            card: {
              ...latestServer,
              name: "ローカル",
              document: doc("#ef4444"),
              revision: 4,
            },
          },
          200,
        );
      },
    );
    const overwritten = await resolveCardConflictWithOverwrite(
      "c1",
      latestServer,
    );
    expect(overwritten.status).toBe("ok");
    expect((await loadMeishiLibrary())?.cards[0]?.revision).toBe(4);
    expect((await loadMeishiLibrary())?.cards[0]?.document).toEqual(
      doc("#ef4444"),
    );

    // 読み込みを選択 -> サーバ内容で端末を置き換える
    await resolveCardConflictWithServer("c1", latestServer);
    const reloaded = await loadMeishiLibrary();
    expect(reloaded?.cards[0]?.revision).toBe(3);
    expect(reloaded?.cards[0]?.document).toEqual(doc("#3b82f6"));
    expect(reloaded?.cards[0]?.pendingSync).toBe(false);
  });

  it("編集中の名刺は裏で走った同期で上書きされない", async () => {
    await saveMeishiLibrary({
      version: 1,
      cards: [
        {
          id: "editing-1",
          name: "編集中",
          document: doc("#ffffff"),
          createdAtMs: 1_000,
          updatedAtMs: 1_000,
          revision: 1,
        },
      ],
      defaultCardId: "editing-1",
    });

    markCardEditing("editing-1");
    try {
      mockFetch.mockResolvedValueOnce(
        jsonResponse(
          {
            cards: [
              serverCard({
                id: "editing-1",
                name: "他端末の更新",
                document: doc("#111827"),
                revision: 5,
              }),
            ],
            defaultCardId: "editing-1",
          },
          200,
        ),
      );
      await syncMeishiLibrary();
      const stored = await loadMeishiLibrary();
      expect(stored?.cards[0]?.revision).toBe(1);
      expect(stored?.cards[0]?.document).toEqual(doc("#ffffff"));
    } finally {
      unmarkCardEditing("editing-1");
    }
  });

  it("オフライン削除（pendingDeletes）は同期時に GET より先に DELETE が送られる", async () => {
    await saveMeishiLibrary({
      version: 1,
      cards: [],
      defaultCardId: null,
      pendingDeletes: ["deleted-offline"],
    });

    const callOrder: string[] = [];
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      callOrder.push(`${method} ${url.split("/me/")[1]}`);
      if (
        url.endsWith("/me/meishi-cards/deleted-offline") &&
        method === "DELETE"
      ) {
        return jsonResponse({ defaultCardId: null }, 200);
      }
      if (url.endsWith("/me/meishi-cards") && method === "GET") {
        return jsonResponse({ cards: [], defaultCardId: null }, 200);
      }
      throw new Error(`Unexpected: ${method} ${url}`);
    });

    await syncMeishiLibrary();
    expect(callOrder).toEqual([
      "DELETE meishi-cards/deleted-offline",
      "GET meishi-cards",
    ]);
    expect((await loadMeishiLibrary())?.pendingDeletes).toBeUndefined();
  });
});
