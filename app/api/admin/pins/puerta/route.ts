import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/cookies";
import { changeScannerPin } from "@/lib/auth/pins";

/** Cambia solo el PIN de puerta. El organizador sigue adentro; los celulares de la puerta piden el nuevo. */
export async function POST(request: Request) {
  if (!(await requireAuth("admin"))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const pinActual = String(body.pinActual ?? "");
  const pinScannerNuevo = String(body.pinScannerNuevo ?? "");
  if (!pinActual || !pinScannerNuevo) {
    return NextResponse.json({ error: "Completá todos los campos" }, { status: 400 });
  }
  const result = await changeScannerPin({ pinActual, pinScannerNuevo });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
