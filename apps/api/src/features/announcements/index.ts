import { and, asc, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { createDb } from "@api/db/client";
import { createOpenApiApp } from "@api/lib/openapi";
import { announcements as announcementsTable } from "./schema.db";
import { listAnnouncementsRoute } from "./schema";
import { isVersionInRange } from "./version";

export const announcements = createOpenApiApp<{
  Bindings: { DB: D1Database };
}>().openapi(listAnnouncementsRoute, async (c) => {
  const { platform, appVersion } = c.req.valid("query");
  const now = new Date();
  const platforms: ("all" | "ios" | "web")[] =
    platform === "android" ? ["all"] : ["all", platform];
  const rows = await createDb(c.env.DB)
    .select()
    .from(announcementsTable)
    .where(
      and(
        lte(announcementsTable.startsAt, now),
        or(
          isNull(announcementsTable.endsAt),
          gt(announcementsTable.endsAt, now),
        ),
        inArray(announcementsTable.platforms, platforms),
      ),
    )
    .orderBy(asc(announcementsTable.startsAt), asc(announcementsTable.id));

  return c.json(
    {
      announcements: rows
        .filter((r) =>
          isVersionInRange(appVersion, r.minAppVersion, r.maxAppVersion),
        )
        .map((r) => ({
          id: r.id,
          titleJa: r.titleJa,
          bodyJa: r.bodyJa,
          titleEn: r.titleEn,
          bodyEn: r.bodyEn,
          linkUrl: r.linkUrl,
          startsAt: r.startsAt.toISOString(),
        })),
    },
    200,
  );
});
