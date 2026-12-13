import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  annictDisconnectRoute,
  annictExchangeNativeRoute,
  annictExchangeWebRoute,
  getAnnictConnectionRoute,
} from "./schema";
import { createOpenApiApp } from "@api/lib/openapi";
import { createDb } from "@api/db/client";
import { annictRepository } from "./repository";
import {
  AnnictApiError,
  exchangeAnnictCode,
  fetchAnnictTokenInfo,
  encryptToken,
  AnnictTokenDecryptError,
  decryptToken,
  assertEncryptionKey,
  ANNICT_TOKEN_HEADER,
} from "../../lib/annict";
import { reportApiFailure } from "../../observability";

type AnnictBindings = AuthEnv["Bindings"] & {
  ANNICT_CLIENT_ID: string;
  ANNICT_CLIENT_SECRET: string;
  ANNICT_ENCRYPTION_KEY?: string;
  DB: D1Database;
};

function getBindings(c: Context): AnnictBindings {
  return c.env as AnnictBindings;
}

const notConfigured = {
  error: "Annict integration is not configured",
  code: "annict_not_configured",
} as const;
const linkFailed = {
  error: "Annict account linking failed",
  code: "annict_link_failed",
} as const;

async function exchangeCode(
  c: Context,
  bindings: AnnictBindings,
  input: { code: string; redirectUri: string },
) {
  try {
    const token = await exchangeAnnictCode({
      ...input,
      clientId: bindings.ANNICT_CLIENT_ID,
      clientSecret: bindings.ANNICT_CLIENT_SECRET,
    });
    const info = await fetchAnnictTokenInfo(token.access_token);
    return { ok: true as const, token, annictUserId: info.resource_owner_id };
  } catch (err) {
    if (!(err instanceof AnnictApiError)) throw err;
    const status: 400 | 502 =
      err.status === 401 || err.status === 400 ? 400 : 502;
    if (status === 502) reportApiFailure(err, c, 502);
    return { ok: false as const, status };
  }
}

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const annict = app
  .openapi(annictExchangeWebRoute, async (c) => {
    const bindings = getBindings(c);
    const { ANNICT_CLIENT_ID, ANNICT_CLIENT_SECRET, ANNICT_ENCRYPTION_KEY } =
      bindings;
    if (!ANNICT_CLIENT_ID || !ANNICT_CLIENT_SECRET || !ANNICT_ENCRYPTION_KEY) {
      return c.json(notConfigured, 500);
    }
    const result = await exchangeCode(c, bindings, c.req.valid("json"));
    if (!result.ok) return c.json(linkFailed, result.status);

    const encrypted = await encryptToken(
      result.token.access_token,
      ANNICT_ENCRYPTION_KEY,
    );
    const db = createDb(bindings.DB);
    await annictRepository(db, c.var.clerkUserId).upsertAnnictToken({
      encryptedToken: encrypted,
      annictUserId: result.annictUserId,
      scope: result.token.scope,
    });
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        connected: true,
        scope: result.token.scope,
        annictUserId: result.annictUserId,
      },
      200,
    );
  })
  .openapi(annictExchangeNativeRoute, async (c) => {
    const bindings = getBindings(c);
    if (!bindings.ANNICT_CLIENT_ID || !bindings.ANNICT_CLIENT_SECRET) {
      return c.json(notConfigured, 500);
    }
    const result = await exchangeCode(c, bindings, c.req.valid("json"));
    if (!result.ok) return c.json(linkFailed, result.status);

    c.header("Cache-Control", "no-store");
    c.header("Pragma", "no-cache");
    return c.json(
      {
        accessToken: result.token.access_token,
        scope: result.token.scope,
        annictUserId: result.annictUserId,
      },
      200,
    );
  })
  .openapi(annictDisconnectRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    await annictRepository(db, c.var.clerkUserId).deleteAnnictToken();
    return c.json({ connected: false }, 200);
  })
  .openapi(getAnnictConnectionRoute, async (c) => {
    const header = c.req.header(ANNICT_TOKEN_HEADER)?.trim();

    let token = header ?? null;
    let tokenFromDb = false;
    if (!token) {
      const { DB, ANNICT_ENCRYPTION_KEY } = getBindings(c);
      if (ANNICT_ENCRYPTION_KEY) {
        const db = createDb(DB);
        const row = await annictRepository(
          db,
          c.var.clerkUserId,
        ).getAnnictTokenRow();
        if (row) {
          await assertEncryptionKey(ANNICT_ENCRYPTION_KEY);
          try {
            token = await decryptToken(
              row.encryptedToken,
              ANNICT_ENCRYPTION_KEY,
            );
            tokenFromDb = true;
          } catch (err) {
            if (!(err instanceof AnnictTokenDecryptError)) throw err;
            token = null;
          }
        }
      }
    }

    if (!token) {
      return c.json({ connected: false }, 200);
    }

    try {
      const info = await fetchAnnictTokenInfo(token);
      return c.json(
        {
          connected: true,
          annictUserId: info.resource_owner_id,
          scope: info.scope,
        },
        200,
      );
    } catch (err) {
      if (err instanceof AnnictApiError && err.status === 401) {
        if (tokenFromDb) {
          await annictRepository(
            createDb(getBindings(c).DB),
            c.var.clerkUserId,
          ).deleteAnnictToken();
        }
        return c.json({ connected: false }, 200);
      }
      throw err;
    }
  });

export { annict };
