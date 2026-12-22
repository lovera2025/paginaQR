import { NextResponse } from "next/server";
import { anularTickets, getOrden } from "@/lib/db";
import { esDeOficina } from "@/lib/entradas/oficina";
import { requireAuth } from "@/lib/auth/cookies";

/**
 * Anula entradas de una compra a mano (el comprador avisó por WhatsApp y el jefe devolvió la plata).
 * Body: { ticketIds: string[], motivo: string, devolverPlata: boolean }
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!(await requireAuth("admin"))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // Las de oficina se anulan en Oficina: la plata se resta de la caja que la devuelve.
  const orden = await getOrden(params.id);
  if (orden && esDeOficina(orden)) {
    return NextResponse.json({ error: "Es una entrega de oficina: anulala desde la pestaña Oficina" }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const ticketIds = Array.isArray(body.ticketIds) ? body.ticketIds.map(String) : [];
  const result = await anularTickets({
    ordenId: params.id,
    ticketIds,
    motivo: String(body.motivo ?? ""),
    devolverPlata: body.devolverPlata === true,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
