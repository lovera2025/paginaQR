import { NextResponse } from "next/server";
import { getEventosAdmin } from "@/lib/db";
import { noAutorizado } from "@/lib/api/admin";
import { renovarSesion, sesionCon } from "@/lib/auth/cookies";

export const dynamic = "force-dynamic";

/** Fiestas no finalizadas (borrador, venta, pausado) para el selector del admin y del scanner. */
export async function GET() {
  try {
    const session = await sesionCon("scanner");
    if (!session) return noAutorizado();
    renovarSesion(session);
    return NextResponse.json({ eventos: await getEventosAdmin() });
  } catch {
    return NextResponse.json({ error: "Sin conexión con la base" }, { status: 503 });
  }
}
