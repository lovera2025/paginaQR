import { NextResponse } from "next/server";
import { verifyTicket } from "@/lib/db";
import { renovarSesion, sesionCon } from "@/lib/auth/cookies";

export const dynamic = "force-dynamic";

const SIN_CONEXION = { error: "Sin conexión con la base. La entrada no se marcó." };

export async function POST(request: Request, { params }: { params: { id: string } }) {
  let session;
  try {
    session = await sesionCon("scanner");
  } catch {
    // Corte de la base: no es una sesión vencida, que el scanner muestre "Sin señal".
    return NextResponse.json(SIN_CONEXION, { status: 503 });
  }
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  renovarSesion(session);

  const body = await request.json().catch(() => ({}));
  const eventoId = typeof body.eventoId === "string" && body.eventoId ? body.eventoId : undefined;
  const manual = body.manual === true;
  let ticketId = params.id;
  try {
    ticketId = decodeURIComponent(params.id);
  } catch {
    /* ya venía decodificado */
  }
  try {
    return NextResponse.json(await verifyTicket(ticketId.trim(), eventoId, { manual }));
  } catch (e) {
    console.error("verificar:", e instanceof Error ? e.message : e);
    return NextResponse.json(SIN_CONEXION, { status: 503 });
  }
}
