import { clerkMiddleware, getAuth } from "@clerk/hono";
import { isClerkAPIResponseError } from "@clerk/backend/errors";
import { createMiddleware } from "hono/factory";
import type { Context } from "hono";
import type { Env } from "@api/db/client";
import { createDb } from "@api/db/client";
import {
  usersRepository,
  DeletedUserError,
} from "@api/features/users/repository";
import { captureServerEvent } from "@api/lib/posthog";

export type AuthVariables = {
  Variables: {
    clerkUserId: string;
  };
};

export type AuthEnv = AuthVariables & {
  Bindings: Env & {
    CLERK_SECRET_KEY: string;
    CLERK_PUBLISHABLE_KEY: string;
    CLERK_AUTHORIZED_PARTIES?: string;
  };
};

type OptionalAuthVariables = {
  Variables: {
    clerkUserId?: string;
  };
};

export type OptionalAuthEnv = OptionalAuthVariables & {
  Bindings: Env & {
    CLERK_SECRET_KEY?: string;
    CLERK_PUBLISHABLE_KEY?: string;
    CLERK_AUTHORIZED_PARTIES?: string;
  };
};

type ClerkBindings = {
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_AUTHORIZED_PARTIES?: string;
};

type VerifiedClerkSession = {
  userId: string;
  tokenIat: number | undefined;
};

function resolveAuthorizedParties(
  raw: string | undefined,
): string[] | undefined {
  const parties = (raw ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parties.length > 0 ? parties : undefined;
}

function isAuthorizedParty(
  azp: string | undefined,
  authorizedParties: string[] | undefined,
): boolean {
  return !azp || !authorizedParties || authorizedParties.includes(azp);
}

function unauthorizedResponse(c: Context): Response {
  return c.json({ error: "Unauthorized", code: "unauthorized" }, 401);
}

async function verifyClerkSession<E extends { Bindings: ClerkBindings }>(
  c: Context<E>,
): Promise<VerifiedClerkSession | null> {
  const authorizedParties = resolveAuthorizedParties(
    c.env.CLERK_AUTHORIZED_PARTIES,
  );
  const middleware = clerkMiddleware({
    ...(c.env.CLERK_SECRET_KEY !== undefined
      ? { secretKey: c.env.CLERK_SECRET_KEY }
      : {}),
    ...(c.env.CLERK_PUBLISHABLE_KEY !== undefined
      ? { publishableKey: c.env.CLERK_PUBLISHABLE_KEY }
      : {}),
    // Clerk 3.33 以降は authorizedParties を渡すと azp の無いトークンも
    // 拒否するため、azp の有無で分岐できるよう middleware には渡さない。
  });

  try {
    // handshake が必要なリクエスト（Accept: text/html のドキュメント取得など）
    // では clerkMiddleware が next を呼ばずリダイレクト応答を返す。
    // その場合 auth が未設定で getAuth が throw するため、API としては
    // handshake 応答をそのまま返さず未認証扱いにする（issue #154）。
    if (await middleware(c, async () => {})) {
      return null;
    }
    const auth = getAuth(c as unknown as Context);
    if (!auth?.userId) {
      return null;
    }
    if (!isAuthorizedParty(auth.sessionClaims?.azp, authorizedParties)) {
      return null;
    }
    return {
      userId: auth.userId,
      tokenIat: auth.sessionClaims?.iat,
    };
  } catch {
    return null;
  }
}

const SELF_HEAL_TOKEN_GRACE_MS = 5_000;

async function trySelfHealDeletedUser(
  c: Context<AuthEnv>,
  repo: ReturnType<typeof usersRepository>,
  userId: string,
  deletedAt: Date,
  tokenIat: number | undefined,
): Promise<boolean> {
  const issuedAtMs = typeof tokenIat === "number" ? tokenIat * 1000 : 0;
  if (issuedAtMs <= deletedAt.getTime() + SELF_HEAL_TOKEN_GRACE_MS) {
    return false;
  }
  try {
    await c.get("clerk").users.getUser(userId);
  } catch {
    return false;
  }
  await repo.clearMyDeletedAt();
  return true;
}

export const requireAuthAllowDeleted = createMiddleware<AuthEnv>(
  async (c, next) => {
    const session = await verifyClerkSession(c);
    if (!session) {
      return unauthorizedResponse(c);
    }
    c.set("clerkUserId", session.userId);
    await next();
  },
);

export const requireAuth = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await verifyClerkSession(c);
  if (!session) {
    return unauthorizedResponse(c);
  }
  const { userId, tokenIat } = session;

  c.set("clerkUserId", userId);

  const db = createDb(c.env.DB);
  const repo = usersRepository(db, userId);

  const { deletedAt, userExists } = await repo.getMyAuthState();
  if (deletedAt !== undefined) {
    const healed = await trySelfHealDeletedUser(
      c,
      repo,
      userId,
      deletedAt,
      tokenIat,
    );
    if (!healed) {
      return unauthorizedResponse(c);
    }
  }

  if (!userExists) {
    try {
      const created = await repo.ensureUserExists(async () => {
        const clerk = c.get("clerk");
        try {
          const user = await clerk.users.getUser(userId);
          const fullName = [user.firstName, user.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();
          return user.username ?? (fullName || null);
        } catch (err) {
          if (isClerkAPIResponseError(err) && err.status === 404) {
            throw new DeletedUserError(userId);
          }
          throw err;
        }
      });
      if (created) captureServerEvent(c, "sign_up_complete", userId);
    } catch (err) {
      if (err instanceof DeletedUserError) {
        return unauthorizedResponse(c);
      }
      throw err;
    }
  }

  await next();
});

export const optionalAuth = createMiddleware<OptionalAuthEnv>(
  async (c, next) => {
    if (c.get("clerkUserId")) {
      await next();
      return;
    }
    // Bearer トークンを持たないリクエスト（SNS クローラーやブラウザの
    // ドキュメント取得など）は Clerk を呼ばず匿名扱いにする。
    // 呼ぶと Accept: text/html なリクエストで Clerk が handshake 応答を返し、
    // auth 未設定のまま getAuth が throw して 500 になる（issue #154）。
    const authorization = c.req.header("Authorization") ?? "";
    const hasBearerToken = /^bearer\s+\S/i.test(authorization);
    if (!hasBearerToken) {
      await next();
      return;
    }
    const session = await verifyClerkSession(c);
    if (session) {
      c.set("clerkUserId", session.userId);
    }
    await next();
  },
);
