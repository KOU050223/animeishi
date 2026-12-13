import { eq } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import { annictTokens } from "@api/db/schema";
import type { AnnictToken } from "@api/db/schema";

export function annictRepository(db: DrizzleDb, currentUserId: string) {
  return {
    async getAnnictTokenRow(): Promise<AnnictToken | undefined> {
      return db.query.annictTokens.findFirst({
        where: eq(annictTokens.userId, currentUserId),
      });
    },

    async upsertAnnictToken(data: {
      encryptedToken: string;
      annictUserId: number | null;
      scope: string | null;
    }): Promise<void> {
      const now = new Date();
      await db
        .insert(annictTokens)
        .values({
          userId: currentUserId,
          encryptedToken: data.encryptedToken,
          annictUserId: data.annictUserId,
          scope: data.scope,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: annictTokens.userId,
          set: {
            encryptedToken: data.encryptedToken,
            annictUserId: data.annictUserId,
            scope: data.scope,
            updatedAt: now,
          },
        });
    },

    async deleteAnnictToken(): Promise<void> {
      await db
        .delete(annictTokens)
        .where(eq(annictTokens.userId, currentUserId));
    },
  };
}
