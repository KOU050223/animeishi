import { and, eq, inArray, sql } from "drizzle-orm";
import type { DrizzleDb } from "@api/db/client";
import type { BatchItem } from "drizzle-orm/batch";
import type {
  AnnictCastCredit,
  AnnictStaffCredit,
} from "@api/lib/annict/client";
import {
  annictCreditSweeps,
  annictWorkCastCredits,
  annictWorkStaffCredits,
} from "./schema.db";

/** 入れ直す作品のクレジット。null の側は変わっていないので触らない */
export type CreditReplacement = {
  annictWorkId: number;
  staffs: AnnictStaffCredit[] | null;
  casts: AnnictCastCredit[] | null;
};

// D1 は 1 文のバインド変数が 100 個まで
function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export type CreditTarget =
  | { kind: "person"; annictId: number }
  | { kind: "organization"; annictId: number };

type CreditWorkRow = {
  annictWorkId: number;
  title: string;
  seasonName: string | null;
  seasonYear: number | null;
};

function creditWorkIds(target: CreditTarget) {
  const staff = sql`SELECT annict_work_id FROM annict_work_staff_credits
    WHERE resource_kind = ${target.kind} AND resource_annict_id = ${target.annictId}`;
  return target.kind === "person"
    ? sql`${staff} UNION SELECT annict_work_id FROM annict_work_cast_credits
        WHERE person_annict_id = ${target.annictId}`
    : staff;
}

export function creditsRepository(db: DrizzleDb) {
  return {
    async getCredits(workIds: number[]) {
      const [staffs, casts] = await Promise.all([
        db
          .select()
          .from(annictWorkStaffCredits)
          .where(inArray(annictWorkStaffCredits.annictWorkId, workIds)),
        db
          .select()
          .from(annictWorkCastCredits)
          .where(inArray(annictWorkCastCredits.annictWorkId, workIds)),
      ]);
      return { staffs, casts };
    },

    async replaceCredits(replacements: CreditReplacement[]): Promise<void> {
      const queries: BatchItem<"sqlite">[] = [];
      for (const { annictWorkId, staffs, casts } of replacements) {
        if (staffs) {
          queries.push(
            db
              .delete(annictWorkStaffCredits)
              .where(eq(annictWorkStaffCredits.annictWorkId, annictWorkId)),
          );
          for (const rows of chunk(staffs, 14)) {
            queries.push(
              db
                .insert(annictWorkStaffCredits)
                .values(rows.map((row) => ({ annictWorkId, ...row }))),
            );
          }
        }
        if (casts) {
          queries.push(
            db
              .delete(annictWorkCastCredits)
              .where(eq(annictWorkCastCredits.annictWorkId, annictWorkId)),
          );
          for (const rows of chunk(casts, 16)) {
            queries.push(
              db
                .insert(annictWorkCastCredits)
                .values(rows.map((row) => ({ annictWorkId, ...row }))),
            );
          }
        }
      }
      const [first, ...rest] = queries;
      if (first) await db.batch([first, ...rest]);
    },

    async getSweep(key: string) {
      return db.query.annictCreditSweeps.findFirst({
        where: eq(annictCreditSweeps.key, key),
      });
    },

    async saveSweep(
      key: string,
      next: {
        cursor: string | null;
        completedAt: Date | null;
        updatedAt: Date;
      },
    ): Promise<void> {
      await db
        .insert(annictCreditSweeps)
        .values({ key, ...next })
        .onConflictDoUpdate({ target: annictCreditSweeps.key, set: next });
    },

    /** 放送の新しい順（年 → 季節 → 作品 ID）。年が無い作品は最後。 */
    async listWorks(
      target: CreditTarget,
      offset: number,
      limit: number,
    ): Promise<CreditWorkRow[]> {
      return db.all<CreditWorkRow>(sql`
        SELECT w.annict_work_id AS annictWorkId, w.title AS title,
          w.season_name AS seasonName, w.season_year AS seasonYear
        FROM annict_works w
        WHERE w.annict_work_id IN (${creditWorkIds(target)})
        ORDER BY w.season_year IS NULL, w.season_year DESC,
          CASE
            WHEN w.season_name LIKE '%autumn' THEN 4
            WHEN w.season_name LIKE '%summer' THEN 3
            WHEN w.season_name LIKE '%spring' THEN 2
            WHEN w.season_name LIKE '%winter' THEN 1
            ELSE 0
          END DESC,
          w.annict_work_id DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
    },

    async staffRoles(target: CreditTarget, workIds: number[]) {
      if (workIds.length === 0) return [];
      return db
        .select({
          annictWorkId: annictWorkStaffCredits.annictWorkId,
          name: annictWorkStaffCredits.name,
          roleText: annictWorkStaffCredits.roleText,
        })
        .from(annictWorkStaffCredits)
        .where(
          and(
            eq(annictWorkStaffCredits.resourceKind, target.kind),
            eq(annictWorkStaffCredits.resourceAnnictId, target.annictId),
            inArray(annictWorkStaffCredits.annictWorkId, workIds),
          ),
        )
        .orderBy(annictWorkStaffCredits.sortNumber);
    },

    async castCharacters(personAnnictId: number, workIds: number[]) {
      if (workIds.length === 0) return [];
      return db
        .select({
          annictWorkId: annictWorkCastCredits.annictWorkId,
          personName: annictWorkCastCredits.personName,
          characterName: annictWorkCastCredits.characterName,
        })
        .from(annictWorkCastCredits)
        .where(
          and(
            eq(annictWorkCastCredits.personAnnictId, personAnnictId),
            inArray(annictWorkCastCredits.annictWorkId, workIds),
          ),
        )
        .orderBy(annictWorkCastCredits.sortNumber);
    },
  };
}
