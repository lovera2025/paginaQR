import { NextResponse } from "next/server";
import { abrirCaja } from "@/lib/db";
import { errorJson, sinConexion, soloOficina } from "@/lib/api/admin";
import { validarCaja } from "@/lib/entradas/oficina";

/** Abre una caja. Body: { eventoId, nombre, uso } */
export async function POST(request: Request) {
  const mal = await soloOficina();
  if (mal) return mal;
  const body = await request.json().catch(() => ({}));
  const eventoId = String(body.eventoId ?? "").trim();
  if (!eventoId) return errorJson("Elegí la fiesta");
  const caja = validarCaja(body);
  if ("error" in caja) return errorJson(caja.error);
  try {
    const r = await abrirCaja({ eventoId, ...caja.value });
    return "error" in r ? errorJson(r.error, 409) : NextResponse.json(r);
  } catch (e) {
    console.error("[OFICINA] abrir caja:", e);
    return sinConexion();
  }
}
