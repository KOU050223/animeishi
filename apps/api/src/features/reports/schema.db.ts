import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  index,
  check,
} from "drizzle-orm/sqlite-core";
import { tierLists } from "@api/features/tier-lists/schema.db";
import { users } from "@api/features/users/schema.db";
import { workLists } from "@api/features/work-lists/schema.db";

const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;

export const reports = sqliteTable(
  "reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reportedUserId: text("reported_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    reportedWorkListId: integer("reported_work_list_id").references(
      () => workLists.id,
      { onDelete: "set null" },
    ),
    reportedTierListId: integer("reported_tier_list_id").references(
      () => tierLists.id,
      { onDelete: "set null" },
    ),
    reportedTierListKind: text("reported_tier_list_kind"),
    status: text("status", { enum: REPORT_STATUSES }).notNull().default("open"),
    resolutionNote: text("resolution_note"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("reports_reporter_idx").on(t.reporterId),
    index("reports_reported_user_idx").on(t.reportedUserId),
    index("reports_reported_work_list_idx").on(t.reportedWorkListId),
    index("reports_reported_tier_list_idx").on(t.reportedTierListId),
    index("reports_status_idx").on(t.status),
    check(
      "reports_status_check",
      sql`${t.status} IN ('open', 'resolved', 'dismissed')`,
    ),
  ],
);

export type Report = typeof reports.$inferSelect;
