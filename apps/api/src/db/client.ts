import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

export type Env = {
  DB: unknown;
};

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

export type DrizzleDb = ReturnType<typeof createDb>;
