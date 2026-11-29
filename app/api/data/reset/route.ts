import { getDb } from "@/lib/db";

// Restores the source tables and decision rules from the untouched copy loaded at seed time.
export async function POST() {
  await (await getDb()).query("select reset_data()");
  return Response.json({ ok: true });
}
