import { NextResponse } from "next/server";
import { renovarSesion, requireAuth, sesionCon } from "@/lib/auth/cookies";
import { resolveEventoAdmin } from "@/lib/db";
import type { Evento } from "@/types";

export function noAutorizado() {
  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

/** Caja de oficina: PIN de oficina u organizador. Devuelve la respuesta de error si no alcanza (null = adelante). */
export async function soloOficina(): Promise<NextResponse | null> {
  try {
    const session = await sesionCon("oficina");
    if (!session) return noAutorizado();
    renovarSesion(session);
    return null;
  } catch {
    return sinConexion();
  }
}

/** Un corte de la base no es un error de quien atiende: la pantalla puede reintentar. */
export function sinConexion() {
  return NextResponse.json({ error: "Sin conexión con la base. Probá de nuevo." }, { status: 503 });
}

export function errorJson(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/** Lee `?evento=` de la URL. */
export function eventoIdFromUrl(request: Request): string | null {
  return new URL(request.url).searchParams.get("evento");
}

/**
 * Valida sesión admin y resuelve la fiesta (`?evento=` o la primera).
 * Devuelve una respuesta de error lista para retornar si algo falla.
 */
export async function adminConEvento(
  request: Request,
  eventoId?: string | null
): Promise<{ evento: Evento } | { response: NextResponse }> {
  if (!(await requireAuth("admin"))) return { response: noAutorizado() };
  const evento = await resolveEventoAdmin(eventoId ?? eventoIdFromUrl(request));
  if (!evento) return { response: errorJson("No hay fiestas cargadas", 404) };
  return { evento };
}
