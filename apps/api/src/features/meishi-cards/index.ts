import type { Context } from "hono";
import { MEISHI_MAX_CARDS } from "@animeishi/shared";
import {
  requireAuth,
  type AuthEnv,
  type AuthVariables,
} from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import {
  deleteMyMeishiCard,
  listMyMeishiCards,
  saveMyMeishiCard,
  setMyDefaultMeishiCard,
} from "./repository";
import {
  deleteMeishiCardRoute,
  getMeishiCardsRoute,
  putMeishiCardRoute,
  putMeishiDefaultRoute,
} from "./schema";

function getBindings(
  c: Context,
): Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database } {
  return c.env as Omit<AuthEnv["Bindings"], "DB"> & { DB: D1Database };
}

const cardsApp = createOpenApiApp<AuthVariables>();
cardsApp.use("*", requireAuth);

const meishiCardsRoute = cardsApp
  .openapi(getMeishiCardsRoute, async (c) => {
    const db = createDb(getBindings(c).DB);
    const result = await listMyMeishiCards(db, c.var.clerkUserId);
    return c.json(result, 200);
  })
  .openapi(putMeishiCardRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { name, document, baseRevision } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const result = await saveMyMeishiCard(db, c.var.clerkUserId, {
      id,
      name,
      document,
      baseRevision,
    });

    switch (result.status) {
      case "created":
        return c.json({ card: result.card }, 201);
      case "updated":
        return c.json({ card: result.card }, 200);
      case "limit_exceeded":
        return c.json(
          {
            error: `Meishi card limit reached (${MEISHI_MAX_CARDS} per user)`,
            code: "meishi_card_limit",
          },
          400,
        );
      case "conflict":
        return c.json(
          {
            error: "Meishi card revision conflict",
            code: "meishi_card_conflict" as const,
            card: result.card,
          },
          409,
        );
    }
  })
  .openapi(deleteMeishiCardRoute, async (c) => {
    const { id } = c.req.valid("param");
    const db = createDb(getBindings(c).DB);
    const result = await deleteMyMeishiCard(db, c.var.clerkUserId, id);
    return c.json(result, 200);
  });

const defaultApp = createOpenApiApp<AuthVariables>();
defaultApp.use("*", requireAuth);

const meishiDefaultRoute = defaultApp.openapi(
  putMeishiDefaultRoute,
  async (c) => {
    const { cardId } = c.req.valid("json");
    const db = createDb(getBindings(c).DB);
    const result = await setMyDefaultMeishiCard(db, c.var.clerkUserId, cardId);
    if (!result.ok) {
      return c.json(
        { error: "Meishi card not found", code: "meishi_card_not_found" },
        404,
      );
    }
    return c.json({ defaultCardId: result.defaultCardId }, 200);
  },
);

export { meishiCardsRoute, meishiDefaultRoute };
