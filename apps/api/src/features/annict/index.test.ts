import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { setupTestDb } from "../../test-utils/setup-db";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { requestUrl } from "../../test-utils/fetch";
import { annict } from "@api/features/annict";
import { users, annictTokens } from "@api/db/schema";
import { eq } from "drizzle-orm";
import {
  ANNICT_TOKEN_ENDPOINT,
  ANNICT_TOKEN_INFO_ENDPOINT,
} from "@api/lib/annict/client";

vi.mock("@clerk/hono", () => ({
  clerkMiddleware: () => async (_c: unknown, next: () => Promise<void>) => {
    await next();
  },
  getAuth: vi.fn(),
}));

import { getAuth } from "@clerk/hono";

const USER_ID = "user_annict001";
// 32byte base64 の暗号鍵をテスト実行時に生成する（固定値の埋め込みはシークレット
// スキャンの誤検知を招くため）。
const ENC_KEY = btoa(
  String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
);

const TEST_BINDINGS = {
  DB: env.DB,
  CLERK_SECRET_KEY: "test_secret",
  CLERK_PUBLISHABLE_KEY: "test_pub",
  ANNICT_CLIENT_ID: "test_client_id",
  ANNICT_CLIENT_SECRET: "test_client_secret",
  ANNICT_ENCRYPTION_KEY: ENC_KEY,
};

type TestEnv = {
  Bindings: typeof TEST_BINDINGS;
  Variables: { clerkUserId: string };
};

function buildApp() {
  const app = applyApiErrorHandling(new Hono<TestEnv>());
  app.route("/me/annict", annict);
  return app;
}

function mockAnnictFetch(opts: {
  accessToken?: string;
  scope?: string;
  ownerId?: number;
  tokenInfoStatus?: number;
}) {
  const {
    accessToken = "annict_tok_web",
    scope = "read write",
    ownerId = 42,
    tokenInfoStatus = 200,
  } = opts;
  return vi.fn(async (input: string | URL | Request) => {
    const url = requestUrl(input);
    if (url === ANNICT_TOKEN_ENDPOINT) {
      return new Response(
        JSON.stringify({
          access_token: accessToken,
          token_type: "bearer",
          scope,
          created_at: 1700000000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url === ANNICT_TOKEN_INFO_ENDPOINT) {
      if (tokenInfoStatus !== 200) {
        return new Response("unauthorized", { status: tokenInfoStatus });
      }
      return new Response(
        JSON.stringify({
          resource_owner_id: ownerId,
          scope: scope.split(" "),
          expires_in: null,
          created_at: 1700000000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

describe("Annict ルート (Web 連携)", () => {
  let db: Awaited<ReturnType<typeof setupTestDb>>;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    db = await setupTestDb(env.DB);
    vi.mocked(getAuth).mockReset();
    vi.mocked(getAuth).mockReturnValue({
      userId: USER_ID,
    } as unknown as ReturnType<typeof getAuth>);

    const now = new Date();
    await db.insert(users).values({
      id: USER_ID,
      username: "テストユーザー",
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("POST /exchange/web: トークンを D1 に暗号化保存し、ボディにトークンを含めない", async () => {
    globalThis.fetch = mockAnnictFetch({
      accessToken: "annict_tok_secret",
    });

    const app = buildApp();
    const res = await app.request(
      "/me/annict/exchange/web",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "https://animeishi.uomi.dev/annict",
        }),
      },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(200);
    const body = await res.json<Record<string, unknown>>();
    expect(body).toEqual({
      connected: true,
      scope: "read write",
      annictUserId: 42,
    });
    expect(JSON.stringify(body)).not.toContain("annict_tok_secret");

    const row = await db.query.annictTokens.findFirst({
      where: eq(annictTokens.userId, USER_ID),
    });
    expect(row).toBeTruthy();
    expect(row!.encryptedToken).not.toContain("annict_tok_secret");
    expect(row!.annictUserId).toBe(42);
  });

  it("POST /exchange/web の後に GET / が connected:true を返す", async () => {
    globalThis.fetch = mockAnnictFetch({});
    const app = buildApp();

    await app.request(
      "/me/annict/exchange/web",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "https://animeishi.uomi.dev/annict",
        }),
      },
      TEST_BINDINGS,
    );

    const res = await app.request("/me/annict", {}, TEST_BINDINGS);
    expect(res.status).toBe(200);
    const body = await res.json<Record<string, unknown>>();
    expect(body.connected).toBe(true);
    expect(body.annictUserId).toBe(42);
  });

  it("POST /exchange/native: トークンをボディで返し、D1 には保存しない", async () => {
    globalThis.fetch = mockAnnictFetch({
      accessToken: "native_tok",
    });
    const app = buildApp();

    const res = await app.request(
      "/me/annict/exchange/native",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "animeishi://annict",
        }),
      },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(200);
    const body = await res.json<Record<string, unknown>>();
    expect(body.accessToken).toBe("native_tok");
    const row = await db.query.annictTokens.findFirst({
      where: eq(annictTokens.userId, USER_ID),
    });
    expect(row).toBeUndefined();
  });

  it("POST /exchange/native: Web の redirect_uri は 400 で拒否し、トークンを返さない", async () => {
    globalThis.fetch = mockAnnictFetch({ accessToken: "leaked" });
    const app = buildApp();

    const res = await app.request(
      "/me/annict/exchange/native",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "https://animeishi.uomi.dev/annict",
        }),
      },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("leaked");
  });

  it("POST /disconnect: D1 のトークンを削除し connected:false を返す", async () => {
    globalThis.fetch = mockAnnictFetch({});
    const app = buildApp();
    await app.request(
      "/me/annict/exchange/web",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "https://animeishi.uomi.dev/annict",
        }),
      },
      TEST_BINDINGS,
    );

    const res = await app.request(
      "/me/annict/disconnect",
      { method: "POST" },
      TEST_BINDINGS,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ connected: false });

    const row = await db.query.annictTokens.findFirst({
      where: eq(annictTokens.userId, USER_ID),
    });
    expect(row).toBeUndefined();
  });

  it("POST /exchange/web で暗号鍵が未設定なら 500 を返す", async () => {
    globalThis.fetch = mockAnnictFetch({});
    const app = buildApp();
    const noKeyBindings = {
      ...TEST_BINDINGS,
      ANNICT_ENCRYPTION_KEY: undefined,
    };

    const res = await app.request(
      "/me/annict/exchange/web",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "auth_code",
          redirectUri: "https://animeishi.uomi.dev/annict",
        }),
      },
      noKeyBindings,
    );
    expect(res.status).toBe(500);
  });

  it("GET /: 未連携（ヘッダも D1 も無し）は connected:false", async () => {
    const app = buildApp();
    const res = await app.request("/me/annict", {}, TEST_BINDINGS);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ connected: false });
  });
});
