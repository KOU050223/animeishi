import { and, eq, notExists, or, sql, type SQLWrapper } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { blocks } from "./schema.db";

/** viewerId と otherUser のどちらからもブロックしていない（ブロックは双方向に効く）。 */
export function notBlockedBetween(
  db: DrizzleDb,
  viewerId: SQLWrapper | string,
  otherUser: SQLWrapper | string,
) {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(blocks)
      .where(
        or(
          and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, otherUser)),
          and(eq(blocks.blockerId, otherUser), eq(blocks.blockedId, viewerId)),
        ),
      ),
  );
}
