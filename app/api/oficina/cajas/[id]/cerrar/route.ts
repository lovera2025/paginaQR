import { NextResponse } from "next/server";
import { cerrarCaja } from "@/lib/db";
import { errorJson, sinConexion, soloOficina } from "@/lib/api/admin";
import { esUuid } from "@/lib/entradas/oficina";

export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const mal = await soloOficina();
  if (mal) return mal;
  if (!esUuid(params.id)) return errorJson("Esa caja no existe", 404);
  try {
    const r = await cerrarCaja(params.id);
    return "error" in r ? errorJson(r.error, 404) : NextResponse.json(r);
  } catch (e) {
    console.error("[OFICINA] cerrar caja:", e);
    return sinConexion();
  }
}
