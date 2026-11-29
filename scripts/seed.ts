// Usage: npm run seed   (uses DATABASE_URL if set, otherwise local PGlite in .pglite/)
import path from "node:path";
import { connect, migrate } from "../lib/db";
import { seed } from "../lib/seed";

async function main() {
  const db = await connect();
  await migrate(db);
  console.table(await seed(db, path.join(process.cwd(), "data", "Attendee Dataset.xlsx")));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
