import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/cookies";
import { changeOficinaPin, getAppPins } from "@/lib/auth/pins";

export const dynamic = "force-dynamic";

/** ¿Ya hay PIN de oficina? (nunca devuelve el PIN) */
export async function GET() {
  if (!(await requireAuth("admin"))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json({ creado: (await getAppPins()).oficinaPin !== "" });
}

/** Crea o cambia el PIN de oficina. El organizador y la puerta siguen adentro. */
export async function POST(request: Request) {
  if (!(await requireAuth("admin"))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const pinActual = String(body.pinActual ?? "");
  const pinOficinaNuevo = String(body.pinOficinaNuevo ?? "");
  if (!pinActual || !pinOficinaNuevo) {
    return NextResponse.json({ error: "Completá todos los campos" }, { status: 400 });
  }
  const result = await changeOficinaPin({ pinActual, pinOficinaNuevo });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
