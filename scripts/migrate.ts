import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvLocal();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      "❌ DATABASE_URL belum ditemukan. Isi DATABASE_URL di .env.local terlebih dahulu."
    );
    process.exit(1);
  }

  const sqlPath = path.join(
    process.cwd(),
    "db",
    "migrations",
    "001_initial_schema.sql"
  );
  const rawSql = fs.readFileSync(sqlPath, "utf-8");

  // Strip full-line comments and split statements by semicolon
  const statements = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  const sql = neon(databaseUrl);
  console.log(`Menjalankan ${statements.length} perintah SQL migrasi ke Neon Postgres...`);

  for (const stmt of statements) {
    await sql.query(stmt);
  }

  console.log("✅ Migrasi 6 tabel Neon Postgres berhasil dijalankan!");
}

main().catch((err) => {
  console.error("❌ Migrasi gagal:", err);
  process.exit(1);
});
