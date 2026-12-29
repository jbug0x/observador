import { sql } from "drizzle-orm";
import { obterBd } from "@/db";

export const dynamic = "force-dynamic";

/** Usada pelo Docker para saber se o app e o banco respondem. */
export async function GET() {
  try {
    await obterBd().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
