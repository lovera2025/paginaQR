import { NextResponse } from "next/server";
import { getBranding, getEntrega, getEventoById } from "@/lib/db";
import { esUuid, nombreArchivoEntrega } from "@/lib/entradas/oficina";
import { buildTicketPdf } from "@/lib/pdf/ticket";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** PDF con todas las entradas vigentes de una entrega de oficina. `?ver=1` lo abre en pantalla. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!esUuid(params.id)) return NextResponse.json({ error: "No encontramos estas entradas" }, { status: 404 });
  try {
    const datos = await getEntrega(params.id.toLowerCase());
    if (!datos) return NextResponse.json({ error: "No encontramos estas entradas" }, { status: 404 });
    const vigentes = datos.tickets.filter((t) => !t.cancelado);
    if (vigentes.length === 0) return NextResponse.json({ error: "Estas entradas fueron anuladas" }, { status: 410 });
    const [evento, branding] = await Promise.all([getEventoById(datos.ordenes[0].eventoId), getBranding()]);
    if (!evento) return NextResponse.json({ error: "Fiesta no encontrada" }, { status: 404 });

    const url = new URL(request.url);
    const pdf = await buildTicketPdf({ evento, orden: datos.ordenes[0], tickets: vigentes, branding, origin: url.origin });
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${url.searchParams.get("ver") === "1" ? "inline" : "attachment"}; filename="${nombreArchivoEntrega(datos.entrega.nombre, vigentes)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("[ENTREGA] PDF:", e);
    return NextResponse.json({ error: "Sin conexión. Probá de nuevo." }, { status: 503 });
  }
}
