import ExcelJS from "exceljs";
import type { Db } from "./db";

// Sheet name in the workbook -> raw table. "Read me" and "Field guide" are documentation only.
export const SHEETS: Record<string, string> = {
  Event: "event",
  Targets: "targets",
  Campaigns: "campaigns",
  "Daily Marketing": "daily_marketing",
  People: "people",
  "Interest and Engagement": "interactions",
  Registrations: "registrations",
  "Registration History": "registration_history",
  "Check-ins": "checkins",
};

const pad = (n: number) => String(n).padStart(2, "0");

// ExcelJS returns naive Excel datetimes as UTC Dates holding the wall-clock value; the dataset is in Asia/Kolkata.
function toIst(d: Date) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`;
}

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return toIst(v);
  if (typeof v === "object") {
    if ("result" in v) return cellValue(v.result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return v.text;
  }
  return v;
}

export async function readWorkbook(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const out: Record<string, { columns: string[]; rows: unknown[][] }> = {};
  for (const [sheet, table] of Object.entries(SHEETS)) {
    const ws = wb.getWorksheet(sheet);
    if (!ws) throw new Error(`Sheet "${sheet}" missing from ${file}`);
    const header = (ws.getRow(1).values as ExcelJS.CellValue[]).slice(1).map((h) => String(h).trim());
    const rows: unknown[][] = [];
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const vals = header.map((_, c) => cellValue(row.getCell(c + 1).value));
      if (vals.some((v) => v !== null)) rows.push(vals);
    });
    out[table] = { columns: header, rows };
  }
  return out;
}

// Replaces all raw data with the workbook's contents, then snapshots it to orig.* for "Reset to original data".
export async function seed(db: Db, file: string) {
  const data = await readWorkbook(file);
  for (const table of Object.values(SHEETS)) await db.exec(`truncate ${table}`);
  for (const [table, { columns, rows }] of Object.entries(data)) {
    const cols = columns.map((c) => `"${c}"`).join(",");
    const chunk = Math.floor(5000 / columns.length);
    for (let i = 0; i < rows.length; i += chunk) {
      const part = rows.slice(i, i + chunk);
      const values = part
        .map((_, r) => `(${columns.map((_, c) => `$${r * columns.length + c + 1}`).join(",")})`)
        .join(",");
      await db.query(`insert into ${table} (${cols}) values ${values}`, part.flat());
    }
  }
  await db.query("select snapshot_orig()");
  return Object.fromEntries(Object.entries(data).map(([t, d]) => [t, d.rows.length]));
}
