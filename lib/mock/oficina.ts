/** Caja de oficina con la base en memoria (sandbox y tests). Mismas reglas que 2026_12_oficina.sql. */
import { v4 as uuidv4 } from "uuid";
import { getEventoById, getStore, logActivity } from "./db";
import { cajaPermite, diaAr, type ConflictoTalonario, type EstadoOficina, type NuevaEntrega } from "@/lib/entradas/oficina";
import type { Caja, Orden, Ticket, UsoCaja } from "@/types";

type Fallo = { error: string; conflicto?: ConflictoTalonario | null };

function vigentes(eventoId: string): Ticket[] {
  return getStore().tickets.filter((t) => t.eventoId === eventoId && t.talonario != null && !t.cancelado);
}

function siguiente(eventoId: string, tipo: string): number | null {
  const n = vigentes(eventoId)
    .filter((t) => t.tipoNombre === tipo)
    .map((t) => t.talonario as number);
  return n.length ? n.reduce((a, b) => Math.max(a, b), 0) + 1 : null;
}

function ocupado(
  eventoId: string,
  lineas: { tipo: string; desde: number; cantidad: number }[],
  excepto?: string
): ConflictoTalonario | null {
  const choques = vigentes(eventoId)
    .filter(
      (t) =>
        t.id !== excepto &&
        lineas.some((l) => l.tipo === t.tipoNombre && t.talonario! >= l.desde && t.talonario! < l.desde + l.cantidad)
    )
    .sort((a, b) => a.tipoNombre.localeCompare(b.tipoNombre) || a.talonario! - b.talonario!);
  const t = choques[0];
  if (!t) return null;
  return { tipo: t.tipoNombre, numero: t.talonario!, nombre: t.compradorNombre, siguiente: siguiente(eventoId, t.tipoNombre) };
}

export function abrirCaja(input: { eventoId: string; nombre: string; uso: UsoCaja }): { caja: Caja } | { error: string } {
  const evento = getEventoById(input.eventoId);
  if (!evento) return { error: "Fiesta no encontrada" };
  if (evento.estado === "finalizado") return { error: "Esta fiesta ya está cerrada" };
  const store = getStore();
  if (store.cajas.some((c) => c.eventoId === input.eventoId && !c.cerradaAt && c.nombre === input.nombre)) {
    return { error: `Ya hay una caja abierta con el nombre ${input.nombre}. Usá esa o poné otro nombre.` };
  }
  const caja: Caja = { id: uuidv4(), ...input, abiertaAt: new Date().toISOString(), cerradaAt: null };
  store.cajas.push(caja);
  return { caja: { ...caja } };
}

export function cerrarCaja(cajaId: string): { caja: Caja } | { error: string } {
  const caja = getStore().cajas.find((c) => c.id === cajaId);
  if (!caja) return { error: "Esa caja no existe" };
  if (!caja.cerradaAt) caja.cerradaAt = new Date().toISOString();
  return { caja: { ...caja } };
}

export function getCaja(cajaId: string): Caja | null {
  return getStore().cajas.find((c) => c.id === cajaId) ?? null;
}

export function getCajas(eventoId: string): Caja[] {
  return getStore().cajas.filter((c) => c.eventoId === eventoId);
}

export function getEstadoOficina(eventoId: string): EstadoOficina {
  const cajas = getCajas(eventoId);
  const siguientes: Record<string, number> = {};
  for (const t of vigentes(eventoId)) {
    siguientes[t.tipoNombre] = Math.max(siguientes[t.tipoNombre] ?? 0, t.talonario! + 1);
  }
  const version = [
    ...getStore()
      .tickets.filter((t) => t.eventoId === eventoId && t.talonario != null)
      .map((t) => `${t.id},${t.talonario},${t.cancelado},${t.usado}`)
      .sort(),
    ...cajas.map((c) => `${c.id},${c.cerradaAt}`),
  ].join(";");
  return { version, siguientes, cajas: cajas.filter((c) => !c.cerradaAt).map((c) => ({ ...c })) };
}

export function emitirEntrega(e: NuevaEntrega): { nueva: boolean } | Fallo {
  const store = getStore();
  if (store.ordenes.some((o) => o.entregaId === e.entregaId)) return { nueva: false };
  const caja = getCaja(e.cajaId);
  if (!caja) return { error: "caja_no_existe" };
  if (caja.cerradaAt) return { error: "caja_cerrada" };
  if (diaAr(caja.abiertaAt) !== diaAr(new Date())) return { error: "caja_de_otro_dia" };
  if (!cajaPermite(caja.uso, e.origen)) return { error: "caja_uso" };
  const evento = getEventoById(caja.eventoId);
  if (!evento || evento.estado === "finalizado") return { error: "fiesta_finalizada" };
  if (e.lineas.length === 0) return { error: "sin_entradas" };
  const conflicto = ocupado(caja.eventoId, e.lineas);
  if (conflicto) return { error: "numero_repetido", conflicto };

  const now = new Date().toISOString();
  for (const l of e.lineas) {
    const orden: Orden = {
      id: uuidv4(),
      eventoId: caja.eventoId,
      tipoEntradaId: null,
      tipoNombre: l.tipo,
      precioUnitario: l.precio,
      paymentId: null,
      paymentMethod: null,
      compradorNombre: e.nombre,
      compradorEmail: "",
      cantidad: l.cantidad,
      montoTotal: l.precio * l.cantidad,
      estado: "aprobado",
      createdAt: now,
      emailSentAt: null,
      // En memoria es siempre de prueba: el scanner muestra "ENTRADA DE PRUEBA".
      modoPago: "simulado",
      montoReembolsado: 0,
      problema: null,
      compradorDni: null,
      compradorNacimiento: null,
      pagosTalo: [],
      montoRecibido: null,
      origen: e.origen,
      entregaId: e.entregaId,
      cajaId: caja.id,
    };
    store.ordenes.unshift(orden);
    for (let i = 0; i < l.cantidad; i++) {
      store.tickets.unshift({
        id: uuidv4(),
        ordenId: orden.id,
        eventoId: caja.eventoId,
        tipoEntradaId: null,
        tipoNombre: l.tipo,
        estilo: l.estilo,
        compradorNombre: e.nombre,
        compradorEmail: "",
        numeroEntrada: i + 1,
        totalEntradas: l.cantidad,
        usado: false,
        cancelado: false,
        usadoAt: null,
        canceladoAt: null,
        motivoCancelacion: null,
        reembolsado: false,
        createdAt: now,
        talonario: l.desde + i,
        anuladaCajaId: null,
      });
    }
  }
  const total = e.lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
  logActivity(
    "venta",
    `Oficina ${evento.slug} · caja ${caja.nombre} · ${e.origen === "contrato" ? "entrega" : "venta"}: ${e.nombre}, ${e.lineas
      .map((l) => `${l.cantidad} × ${l.tipo} (N° ${l.desde} a ${l.desde + l.cantidad - 1})`)
      .join(" + ")}, $${total.toLocaleString("es-AR")}`
  );
  return { nueva: true };
}

export function corregirTalonario(ticketId: string, numero: number): { anterior: number } | Fallo {
  const t = getStore().tickets.find((x) => x.id === ticketId);
  if (!t || t.talonario == null) return { error: "no_existe" };
  if (t.cancelado) return { error: "anulada" };
  const anterior = t.talonario;
  if (anterior === numero) return { anterior };
  const conflicto = ocupado(t.eventoId, [{ tipo: t.tipoNombre, desde: numero, cantidad: 1 }], t.id);
  if (conflicto) return { error: "numero_repetido", conflicto };
  t.talonario = numero;
  logActivity(
    "venta",
    `Talonario corregido ${getEventoById(t.eventoId)?.slug ?? ""}: ${t.compradorNombre} · ${t.tipoNombre} N° ${anterior} → N° ${numero}`
  );
  return { anterior };
}

export function getOrdenesDeEntrega(entregaId: string): Orden[] {
  return getStore().ordenes.filter((o) => o.entregaId === entregaId);
}

export function getMovimientosOficina(eventoId: string): { ordenes: Orden[]; tickets: Ticket[] } {
  const store = getStore();
  return {
    ordenes: store.ordenes.filter((o) => o.eventoId === eventoId && o.entregaId),
    tickets: store.tickets.filter((t) => t.eventoId === eventoId && t.talonario != null),
  };
}
