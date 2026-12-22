import { NextResponse } from "next/server";
import { emitirEntrega, getEntrega, getHistorialOficina } from "@/lib/db";
import { errorJson, eventoIdFromUrl, sinConexion, soloOficina } from "@/lib/api/admin";
import { validarEntrega } from "@/lib/entradas/oficina";

export const dynamic = "force-dynamic";

/** Todas las cajas y entregas de la fiesta (el calendario y los totales se arman en la pantalla). */
export async function GET(request: Request) {
  const mal = await soloOficina();
  if (mal) return mal;
  const eventoId = eventoIdFromUrl(request);
  if (!eventoId) return errorJson("Elegí la fiesta");
  try {
    return NextResponse.json(await getHistorialOficina(eventoId));
  } catch (e) {
    console.error("[OFICINA] historial:", e);
    return sinConexion();
  }
}

/** Genera una entrega o una venta. Body: { entregaId, cajaId, origen, nombre, lineas: [{ clave, cantidad, desde, precio }] } */
export async function POST(request: Request) {
  const mal = await soloOficina();
  if (mal) return mal;
  const datos = validarEntrega(await request.json().catch(() => ({})));
  if ("error" in datos) return errorJson(datos.error);
  try {
    const r = await emitirEntrega(datos.value);
    if ("error" in r) return NextResponse.json({ error: r.error, conflicto: r.conflicto }, { status: 409 });
    const creada = await getEntrega(datos.value.entregaId);
    if (!creada) throw new Error("La entrega no quedó guardada");
    // nueva = false: ya estaba guardada (doble clic o un reintento después de un corte).
    return NextResponse.json({ entrega: creada.entrega, nueva: r.nueva });
  } catch (e) {
    console.error("[OFICINA] generar:", e);
    return sinConexion();
  }
}
