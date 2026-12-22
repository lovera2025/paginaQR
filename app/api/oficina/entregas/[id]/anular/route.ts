import { NextResponse } from "next/server";
import { anularEntrega, getCaja } from "@/lib/db";
import { errorJson, sinConexion, soloOficina } from "@/lib/api/admin";
import { diaAr, esUuid } from "@/lib/entradas/oficina";

/**
 * Anula entradas de una entrega de oficina (nunca de la web). Si se devolvió plata, se resta de la
 * caja que la devuelve. Body: { ticketIds: string[], motivo, devolverPlata, cajaId }
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const mal = await soloOficina();
  if (mal) return mal;
  if (!esUuid(params.id)) return errorJson("Entrega no encontrada", 404);
  const body = await request.json().catch(() => ({}));
  const ticketIds = Array.isArray(body.ticketIds) ? body.ticketIds.map(String) : [];
  const devolverPlata = body.devolverPlata === true;
  try {
    let cajaId: string | undefined;
    if (devolverPlata) {
      const caja = esUuid(body.cajaId) ? await getCaja(body.cajaId) : null;
      if (!caja || caja.cerradaAt || diaAr(caja.abiertaAt) !== diaAr(new Date())) {
        return errorJson("Abrí una caja para devolver plata: se resta de esa caja");
      }
      cajaId = caja.id;
    }
    const r = await anularEntrega({
      entregaId: params.id,
      ticketIds,
      motivo: String(body.motivo ?? "").trim() || "Anulada en oficina",
      devolverPlata,
      cajaId,
    });
    return "error" in r ? errorJson(r.error) : NextResponse.json(r);
  } catch (e) {
    console.error("[OFICINA] anular:", e);
    return sinConexion();
  }
}
