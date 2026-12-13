import type { Context } from "hono";
import { requireAuth } from "@api/middleware/auth";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import {
  annictDisconnectRoute,
  annictExchangeRoute,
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

const app = createOpenApiApp<AuthVariables>();
app.use("*", requireAuth);
const annict = app
  .openapi(annictExchangeRoute, async (c) => {
    const { code, redirectUri, mode } = c.req.valid("json");
    const { ANNICT_CLIENT_ID, ANNICT_CLIENT_SECRET, ANNICT_ENCRYPTION_KEY } =
      getBindings(c);

    if (!ANNICT_CLIENT_ID || !ANNICT_CLIENT_SECRET) {
      return c.json(
        {
          error: "Annict integration is not configured",
          code: "annict_not_configured",
        },
        500,
      );
    }
    if (mode === "web" && !ANNICT_ENCRYPTION_KEY) {
      return c.json(
        {
          error: "Annict integration is not configured",
          code: "annict_not_configured",
        },
        500,
      );
    }

    try {
      const token = await exchangeAnnictCode({
        code,
        redirectUri,
        clientId: ANNICT_CLIENT_ID,
        clientSecret: ANNICT_CLIENT_SECRET,
      });

      const info = await fetchAnnictTokenInfo(token.access_token);

      if (mode === "web") {
        const encrypted = await encryptToken(
          token.access_token,
          ANNICT_ENCRYPTION_KEY as string,
        );
        const db = createDb(getBindings(c).DB);
        await annictRepository(db, c.var.clerkUserId).upsertAnnictToken({
          encryptedToken: encrypted,
          annictUserId: info.resource_owner_id,
          scope: token.scope,
        });
        c.header("Cache-Control", "no-store");
        return c.json(
          {
            connected: true,
            scope: token.scope,
            annictUserId: info.resource_owner_id,
          },
          200,
        );
      }

      c.header("Cache-Control", "no-store");
      c.header("Pragma", "no-cache");
      return c.json(
        {
          accessToken: token.access_token,
          scope: token.scope,
          annictUserId: info.resource_owner_id,
        },
        200,
      );
    } catch (err) {
      if (err instanceof AnnictApiError) {
        const status = err.status === 401 || err.status === 400 ? 400 : 502;
        if (status === 502) {
          reportApiFailure(err, c, 502);
        }
        return c.json(
          {
            error: "Annict account linking failed",
            code: "annict_link_failed",
          },
          status,
        );
      }
      throw err;
    }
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
