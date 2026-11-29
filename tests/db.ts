import path from "node:path";
import { pglite, migrate, type Db } from "../lib/db";
import { seed } from "../lib/seed";

// Fresh in-memory Postgres per test file, migrated and seeded from the real workbook.
export async function seededDb(): Promise<Db> {
  const db = await pglite();
  await migrate(db);
  await seed(db, path.join(process.cwd(), "data", "Attendee Dataset.xlsx"));
  return db;
}

export const one = async <T = Record<string, unknown>>(db: Db, sql: string, params?: unknown[]) =>
  (await db.query<T>(sql, params))[0];
