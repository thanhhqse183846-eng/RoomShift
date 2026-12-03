import { createClient } from "@libsql/client";
import { createDb, seedDatabase } from "../src/lib/db";

if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) throw new Error("Turso environment is required");
const remote = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
const existing = await remote.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
if (existing.rows.length) {
  const version = await remote.execute("SELECT version FROM roomshift_schema_migrations WHERE version = 1");
  if (version.rows.length !== 1) throw new Error("Existing schema requires explicit migration; no data was overwritten");
  console.log("Shared schema v1 already initialized; existing data preserved");
} else {
  const local = createDb(":memory:");
  try {
    seedDatabase(local);
    const schema = local.prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, rowid").all() as Array<{type: string; name: string; sql: string}>;
    const statements: Array<{sql: string; args: Array<string | number | null>}> = schema.filter((s) => s.type === "table").map((s) => ({ sql: s.sql, args: [] }));
    const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
    for (const table of schema.filter((s) => s.type === "table")) {
      const rows = local.prepare(`SELECT * FROM ${quote(table.name)} ORDER BY rowid`).all();
      for (const row of rows) {
        const columns = Object.keys(row);
        statements.push({ sql: `INSERT INTO ${quote(table.name)} (${columns.map(quote).join(",")}) VALUES (${columns.map(() => "?").join(",")})`, args: columns.map((c) => row[c] as string | number | null) });
      }
    }
    statements.push(...schema.filter((s) => s.type !== "table").map((s) => ({ sql: s.sql, args: [] })));
    statements.push({ sql: "CREATE TABLE roomshift_schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)", args: [] });
    statements.push({ sql: "INSERT INTO roomshift_schema_migrations VALUES (1, ?)", args: [new Date().toISOString()] });
    await remote.batch(statements, "write");
    console.log(JSON.stringify({ schemaVersion: 1, seededTables: schema.filter((s) => s.type === "table").length, statements: statements.length }));
  } finally { local.close(); }
}
remote.close();
