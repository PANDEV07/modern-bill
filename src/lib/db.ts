import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return Boolean(
    url &&
      (url.startsWith("postgres://") || url.startsWith("postgresql://")) &&
      !url.includes("user:password@ep-example")
  );
}

let cachedSql: NeonQueryFunction<false, false> | null = null;

/**
 * Lazy-initialized Neon SQL client (safe during Next.js build time when DATABASE_URL is unset).
 */
export function getSql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL belum diisi di .env.local. Ambil connection string dari Neon Console atau Vercel Marketplace."
    );
  }
  if (!cachedSql) {
    cachedSql = neon(url);
  }
  return cachedSql;
}
