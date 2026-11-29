import fs from "node:fs";
import path from "node:path";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  // Runs one SELECT inside a READ ONLY transaction with a time limit, then rolls back.
  // The database itself refuses any write, whatever the SQL text says.
  readOnly<T = Record<string, unknown>>(sql: string, timeoutMs?: number): Promise<T[]>;
}

// Postgres (Supabase) when DATABASE_URL is set, otherwise a file-backed PGlite for local dev.
export async function connect(url = process.env.DATABASE_URL): Promise<Db> {
  if (url) {
    const { Pool } = await import("pg");
    // Supabase signs its database certificate with its own CA. Supplying that CA (Supabase → Database →
    // SSL Configuration → Download certificate) keeps full certificate verification on.
    const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n").trim();
    const pool = ca
      ? new Pool({ connectionString: url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, ""), max: 3, ssl: { ca, rejectUnauthorized: true } })
      : new Pool({ connectionString: url, max: 3 });
    return {
      query: async (sql, params) => (await pool.query(sql, params as unknown[])).rows,
      exec: async (sql) => { await pool.query(sql); },
      readOnly: async (sql, timeoutMs = 3000) => {
        const client = await pool.connect();
        try {
          await client.query("begin transaction read only");
          await client.query(`set local statement_timeout = ${Math.floor(timeoutMs)}`);
          return (await client.query(sql)).rows;
        } finally {
          await client.query("rollback").catch(() => {});
          client.release();
        }
      },
    };
  }
  // Local dev: the PGlite file is single-process, so the app applies (idempotent) migrations itself.
  const db = await pglite(process.env.PGLITE_DIR ?? path.join(process.cwd(), ".pglite"));
  await migrate(db);
  return db;
}

// dataDir undefined = in-memory (tests).
export async function pglite(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(dataDir);
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await pg.query<T>(sql, params as unknown[])).rows,
    exec: async (sql) => { await pg.exec(sql); },
    readOnly: <T>(sql: string, timeoutMs = 3000) => pg.transaction(async (tx) => {
      await tx.exec(`set transaction read only; set local statement_timeout = ${Math.floor(timeoutMs)};`);
      try { return (await tx.query<T>(sql)).rows; } finally { await tx.rollback(); }
    }),
  };
}

export async function migrate(db: Db) {
  const dir = path.join(process.cwd(), "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  }
}

// One connection per server process. Kept on globalThis because Next.js loads this module separately
// for pages and API routes; two PGlite instances on one folder would not see each other's writes.
const g = globalThis as unknown as { __campusfestDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  return (g.__campusfestDb ??= connect());
}
