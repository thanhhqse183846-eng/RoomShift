import { SharedSqliteDatabase } from "../src/lib/shared-database";

if (!process.env.TURSO_DATABASE_URL) throw new Error("Turso environment required");
const config = { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN };
const a = new SharedSqliteDatabase(config);
const b = new SharedSqliteDatabase(config);
try {
  const first = a.prepare("SELECT version FROM roomshift_schema_migrations").all();
  const second = b.prepare("SELECT version FROM roomshift_schema_migrations").all();
  if (JSON.stringify(first) !== JSON.stringify(second)) throw new Error("Shared schema mismatch");
  a.exec("BEGIN IMMEDIATE");
  const fk = a.prepare("PRAGMA foreign_keys").get();
  a.exec("ROLLBACK");
  if (fk?.foreign_keys !== 1) throw new Error("Foreign key enforcement is disabled");
  console.log(JSON.stringify({ independentConnections: 2, schema: first, foreignKeys: true, users: b.prepare("SELECT count(*) AS n FROM users").get()?.n }));
} finally { await a.dispose(); await b.dispose(); }
