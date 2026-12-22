import { NextResponse } from "next/server";
import { getDbMode, getEstadoOficina, getEventosAdmin } from "@/lib/db";
import { eventoIdFromUrl, sinConexion, soloOficina } from "@/lib/api/admin";

export const dynamic = "force-dynamic";

/**
 * Lo que cada caja consulta cada 3 s: cajas abiertas, siguiente número de cada talonario y una
 * `version` que cambia si hubo movimientos. Sin `?evento=` devuelve las fiestas para elegir.
 */
export async function GET(request: Request) {
  const mal = await soloOficina();
  if (mal) return mal;
  const eventoId = eventoIdFromUrl(request);
  try {
    if (!eventoId) {
      const eventos = await getEventosAdmin();
      return NextResponse.json({
        eventos: eventos.map(({ id, nombre, fecha, lugar }) => ({ id, nombre, fecha, lugar })),
        prueba: getDbMode() === "mock",
      });
    }
    return NextResponse.json(await getEstadoOficina(eventoId));
  } catch (e) {
    console.error("[OFICINA] estado:", e);
    return sinConexion();
  }
}

