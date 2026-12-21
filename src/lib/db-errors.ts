/** Turn a database failure into a short reason a site owner can act on (no secrets, no raw SQL). */
export function describeDbError(err: unknown): { code: string; hint: string } {
  if (!process.env.DATABASE_URL) {
    return { code: "database_not_configured", hint: "DATABASE_URL is not set on the server." };
  }
  const e = err as { code?: string; message?: string } | null;
  const msg = e?.message ?? "";
  if (e?.code === "P2021" || e?.code === "P2022" || /does not exist/i.test(msg)) {
    return { code: "database_not_migrated", hint: "The database tables are missing. Run `npx prisma migrate deploy` against it." };
  }
  if (/password authentication failed|authentication/i.test(msg)) {
    return { code: "database_auth_failed", hint: "The database rejected the username or password in DATABASE_URL." };
  }
  return { code: "database_unreachable", hint: "The server could not reach the database in DATABASE_URL." };
}
