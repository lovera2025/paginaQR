import { NextResponse } from "next/server";
import { corregirTalonario } from "@/lib/db";
import { errorJson, sinConexion, soloOficina } from "@/lib/api/admin";
import { esUuid, MAX_TALONARIO } from "@/lib/entradas/oficina";

/** Corrige el número de talonario de una entrada (el QR no cambia). Body: { numero } */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const mal = await soloOficina();
  if (mal) return mal;
  if (!esUuid(params.id)) return errorJson("No encontramos esa entrada", 404);
  const body = await request.json().catch(() => ({}));
  const numero = Number(body.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > MAX_TALONARIO) return errorJson("Escribí un número válido");
  try {
    const r = await corregirTalonario(params.id, numero);
    if ("error" in r) return NextResponse.json({ error: r.error, conflicto: r.conflicto }, { status: 409 });
    return NextResponse.json({ ok: true, anterior: r.anterior, numero });
  } catch (e) {
    console.error("[OFICINA] corregir número:", e);
    return sinConexion();
  }
}
