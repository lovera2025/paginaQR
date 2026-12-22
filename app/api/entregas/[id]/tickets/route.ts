import { NextResponse } from "next/server";
import { getBranding, getEntrega, getEventoById } from "@/lib/db";
import { esUuid } from "@/lib/entradas/oficina";

export const dynamic = "force-dynamic";

/** Entradas de una entrega de oficina, para quien escaneó el QR (el id no se puede adivinar). */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!esUuid(params.id)) return NextResponse.json({ error: "No encontramos estas entradas" }, { status: 404 });
  try {
    const datos = await getEntrega(params.id.toLowerCase());
    if (!datos) return NextResponse.json({ error: "No encontramos estas entradas" }, { status: 404 });
    const [evento, branding] = await Promise.all([getEventoById(datos.ordenes[0].eventoId), getBranding()]);
    if (!evento) return NextResponse.json({ error: "Fiesta no encontrada" }, { status: 404 });
    return NextResponse.json({
      nombre: datos.entrega.nombre,
      // Sin datos internos de la oficina (qué caja la anuló).
      tickets: datos.tickets.map((t) => ({ ...t, anuladaCajaId: undefined })),
      evento,
      branding,
    });
  } catch (e) {
    console.error("[ENTREGA] entradas:", e);
    return NextResponse.json({ error: "Sin conexión. Probá de nuevo." }, { status: 503 });
  }
}
