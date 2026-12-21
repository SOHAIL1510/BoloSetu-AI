import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { describeDbError } from "@/lib/db-errors";

export const dynamic = "force-dynamic";

/** Setup check for site owners: says which pieces are missing, never their values. */
export async function GET() {
  let database: { ok: boolean; code?: string; hint?: string };
  try {
    await prisma.user.count();
    database = { ok: true };
  } catch (err) {
    database = { ok: false, ...describeDbError(err) };
  }
  const auth = {
    NEXTAUTH_SECRET: Boolean(process.env.NEXTAUTH_SECRET),
    NEXTAUTH_URL: Boolean(process.env.NEXTAUTH_URL),
  };
  const ok = database.ok && auth.NEXTAUTH_SECRET;
  return NextResponse.json({ ok, database, auth }, { status: ok ? 200 : 503 });
}
