import { NextResponse } from "next/server";
import { buscarEntradasPuerta } from "@/lib/db";
import { renovarSesion, sesionCon } from "@/lib/auth/cookies";
import { criterioBusqueda } from "@/lib/puerta";

export const dynamic = "force-dynamic";

/**
 * Puerta: buscar las entradas pagadas de una fiesta por DNI o nombre (PIN de puerta o de organizador).
 * Devuelve solo lo que hace falta para dejar pasar: nombre, DNI, tipo, número y si ya entró. Nada de montos.
 */
export async function GET(request: Request) {
  let session;
  try {
    session = await sesionCon("scanner");
  } catch {
    return NextResponse.json({ error: "Sin conexión con la base" }, { status: 503 });
  }
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  renovarSesion(session);

  const url = new URL(request.url);
  const eventoId = url.searchParams.get("eventoId")?.trim() ?? "";
  const q = (url.searchParams.get("q") ?? "").slice(0, 80);
  if (!eventoId) return NextResponse.json({ error: "Elegí la fiesta" }, { status: 400 });
  if (!criterioBusqueda(q)) {
    return NextResponse.json({ error: "Escribí el DNI (6 números o más) o al menos 3 letras del nombre" }, { status: 400 });
  }
  try {
    return NextResponse.json({ entradas: await buscarEntradasPuerta(eventoId, q), ahora: new Date().toISOString() });
  } catch (e) {
    console.error("puerta/buscar:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Sin conexión con la base" }, { status: 503 });
  }
}
