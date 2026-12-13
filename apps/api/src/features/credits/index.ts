import type { Context } from "hono";
import type { AuthEnv, AuthVariables } from "@api/middleware/auth";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { workImageUrl } from "@api/lib/catalog/workImage";
import { creditsRepository, type CreditTarget } from "./repository";
import {
  CREDIT_WORKS_PAGE_LIMIT,
  organizationWorksRoute,
  personWorksRoute,
} from "./schema";

async function listCreditWorks(
  c: Context,
  target: CreditTarget,
  cursor: string | undefined,
) {
  const db = createDb((c.env as AuthEnv["Bindings"]).DB);
  const repo = creditsRepository(db);
  const offset = cursor ? Number(cursor) : 0;
  // 次のページの有無を知るため 1 件多く引く
  const rows = await repo.listWorks(
    target,
    offset,
    CREDIT_WORKS_PAGE_LIMIT + 1,
  );
  const page = rows.slice(0, CREDIT_WORKS_PAGE_LIMIT);
  const ids = page.map((r) => r.annictWorkId);
  const [roles, casts] = await Promise.all([
    repo.staffRoles(target, ids),
    target.kind === "person"
      ? repo.castCharacters(target.annictId, ids)
      : Promise.resolve([]),
  ]);
  const name = casts[0]?.personName ?? roles[0]?.name ?? null;
  return {
    name,
    items: page.map((row) => ({
      ...row,
      hostedImageUrl: workImageUrl(c.req.url, row.annictWorkId),
      roles: [
        ...new Set(
          roles
            .filter((r) => r.annictWorkId === row.annictWorkId)
            .map((r) => r.roleText),
        ),
      ],
      characters: [
        ...new Set(
          casts
            .filter((r) => r.annictWorkId === row.annictWorkId)
            .flatMap((r) => (r.characterName ? [r.characterName] : [])),
        ),
      ],
    })),
    nextCursor:
      rows.length > CREDIT_WORKS_PAGE_LIMIT
        ? String(offset + CREDIT_WORKS_PAGE_LIMIT)
        : null,
  };
}

const app = createOpenApiApp<AuthVariables>();

export const credits = app
  .openapi(personWorksRoute, async (c) => {
    const { annictId } = c.req.valid("param");
    const { cursor } = c.req.valid("query");
    return c.json(
      await listCreditWorks(c, { kind: "person", annictId }, cursor),
      200,
    );
  })
  .openapi(organizationWorksRoute, async (c) => {
    const { annictId } = c.req.valid("param");
    const { cursor } = c.req.valid("query");
    return c.json(
      await listCreditWorks(c, { kind: "organization", annictId }, cursor),
      200,
    );
  });
