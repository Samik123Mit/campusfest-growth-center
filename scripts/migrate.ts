// Usage: npm run migrate   (applies db/migrations to DATABASE_URL, or local PGlite). Safe to re-run.
import { connect, migrate } from "../lib/db";

connect().then(migrate).then(() => { console.log("migrations applied"); process.exit(0); }, (e) => { console.error(e); process.exit(1); });
