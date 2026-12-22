/** Caja de oficina con la base real. Las reglas viven en la base: supabase/migrations/2026_12_oficina.sql. */
import { createServerClient } from "./server";
import { mapCaja, mapOrden, mapTicket } from "./mappers";
import { traerTodo } from "./paginar";
import type { CajaRow, OrdenRow, TicketRow } from "./types";
import type { ConflictoTalonario, EstadoOficina, NuevaEntrega } from "@/lib/entradas/oficina";
import type { Caja, Orden, Ticket, UsoCaja } from "@/types";

type Fallo = { error: string; conflicto?: ConflictoTalonario | null };

const REPETIDO = "23505";

function db() {
  const client = createServerClient();
  if (!client) throw new Error("Supabase no configurado");
  return client;
}

export async function abrirCaja(input: {
  eventoId: string;
  nombre: string;
  uso: UsoCaja;
}): Promise<{ caja: Caja } | { error: string }> {
  const { data: evento, error: errorEvento } = await db().from("eventos").select("estado").eq("id", input.eventoId).maybeSingle();
  if (errorEvento) throw new Error(`No se pudo leer la fiesta: ${errorEvento.message}`);
  if (!evento) return { error: "Fiesta no encontrada" };
  if (evento.estado === "finalizado") return { error: "Esta fiesta ya está cerrada" };

  const { data, error } = await db()
    .from("cajas")
    .insert({ evento_id: input.eventoId, nombre: input.nombre, uso: input.uso })
    .select()
    .single();
  if (error?.code === REPETIDO) {
    return { error: `Ya hay una caja abierta con el nombre ${input.nombre}. Usá esa o poné otro nombre.` };
  }
  if (error) throw new Error(`No se pudo abrir la caja: ${error.message}`);
  return { caja: mapCaja(data as CajaRow) };
}

export async function cerrarCaja(cajaId: string): Promise<{ caja: Caja } | { error: string }> {
  const { error } = await db()
    .from("cajas")
    .update({ cerrada_at: new Date().toISOString() })
    .eq("id", cajaId)
    .is("cerrada_at", null);
  if (error) throw new Error(`No se pudo cerrar la caja: ${error.message}`);
  // Si ya estaba cerrada (doble clic, otra pantalla) queda con su hora original.
  const caja = await getCaja(cajaId);
  return caja ? { caja } : { error: "Esa caja no existe" };
}

export async function getCaja(cajaId: string): Promise<Caja | null> {
  const { data, error } = await db().from("cajas").select("*").eq("id", cajaId).maybeSingle();
  if (error) throw new Error(`No se pudo leer la caja: ${error.message}`);
  return data ? mapCaja(data as CajaRow) : null;
}

export async function getCajas(eventoId: string): Promise<Caja[]> {
  const rows = await traerTodo<CajaRow>((desde, hasta) =>
    db().from("cajas").select("*").eq("evento_id", eventoId).order("abierta_at").order("id").range(desde, hasta)
  );
  return rows.map(mapCaja);
}

export async function getEstadoOficina(eventoId: string): Promise<EstadoOficina> {
  const { data, error } = await db().rpc("estado_oficina", { p_evento: eventoId });
  if (error) throw new Error(`No se pudo leer la oficina: ${error.message}`);
  const r = data as { version: string; siguientes: Record<string, number>; cajas: CajaRow[] };
  return { version: r.version, siguientes: r.siguientes ?? {}, cajas: (r.cajas ?? []).map(mapCaja) };
}

export async function emitirEntrega(e: NuevaEntrega): Promise<{ nueva: boolean } | Fallo> {
  const { data, error } = await db().rpc("emitir_entrega_oficina", {
    p_entrega: e.entregaId,
    p_caja: e.cajaId,
    p_origen: e.origen,
    p_nombre: e.nombre,
    p_lineas: e.lineas,
  });
  if (error) throw new Error(`No se pudo generar la entrega: ${error.message}`);
  const r = data as { ok?: boolean; nueva?: boolean; error?: string; conflicto?: ConflictoTalonario | null };
  if (r?.ok) return { nueva: Boolean(r.nueva) };
  return { error: r?.error ?? "desconocido", conflicto: r?.conflicto ?? null };
}

export async function corregirTalonario(ticketId: string, numero: number): Promise<{ anterior: number } | Fallo> {
  const { data, error } = await db().rpc("corregir_talonario", { p_ticket: ticketId, p_numero: numero });
  if (error) throw new Error(`No se pudo corregir el número: ${error.message}`);
  const r = data as { ok?: boolean; anterior?: number; error?: string; conflicto?: ConflictoTalonario | null };
  if (r?.ok) return { anterior: Number(r.anterior) };
  return { error: r?.error ?? "desconocido", conflicto: r?.conflicto ?? null };
}

export async function getOrdenesDeEntrega(entregaId: string): Promise<Orden[]> {
  const { data, error } = await db().from("ordenes").select("*").eq("entrega_id", entregaId);
  if (error) throw new Error(`No se pudo leer la entrega: ${error.message}`);
  return ((data ?? []) as OrdenRow[]).map(mapOrden);
}

export async function getMovimientosOficina(eventoId: string): Promise<{ ordenes: Orden[]; tickets: Ticket[] }> {
  const [ordenes, tickets] = await Promise.all([
    traerTodo<OrdenRow>((desde, hasta) =>
      db()
        .from("ordenes")
        .select("*")
        .eq("evento_id", eventoId)
        .neq("origen", "web")
        .order("id")
        .range(desde, hasta)
    ),
    traerTodo<TicketRow>((desde, hasta) =>
      db()
        .from("tickets")
        .select("*")
        .eq("evento_id", eventoId)
        .not("talonario", "is", null)
        .order("id")
        .range(desde, hasta)
    ),
  ]);
  return { ordenes: ordenes.map(mapOrden), tickets: tickets.map(mapTicket) };
}
