import { isSupabaseConfigured } from "@/lib/config";
import { armarEntregas, mensajeError, type HistorialOficina, type NuevaEntrega } from "@/lib/entradas/oficina";
import * as mock from "@/lib/mock/db";
import * as mockOficina from "@/lib/mock/oficina";
import * as supabaseOficina from "@/lib/supabase/oficina";
import * as supabase from "@/lib/supabase/queries";
import type {
  ActivityTipo,
  Branding,
  Evento,
  ModoPago,
  NuevoEventoInput,
  OrdenProblema,
  PausaPagina,
  PaymentMethod,
  TipoEntrada,
  TipoEntradaInput,
  UsoCaja,
} from "@/types";

function sb() {
  return isSupabaseConfigured();
}

export function getDbMode(): "supabase" | "mock" {
  return sb() ? "supabase" : "mock";
}

// ─── Eventos ─────────────────────────────────────────────────────────────

export async function getEventosPublicados() {
  return sb() ? supabase.getEventosPublicados() : mock.getEventosPublicados();
}

export async function getEventosAdmin() {
  return sb() ? supabase.getEventosAdmin() : mock.getEventosAdmin();
}

export async function getEventoById(eventoId: string) {
  return sb() ? supabase.getEventoById(eventoId) : mock.getEventoById(eventoId);
}

export async function getEventoBySlug(slug: string) {
  return sb() ? supabase.getEventoBySlug(slug) : mock.getEventoBySlug(slug);
}

export async function getCatalogo() {
  return sb() ? supabase.getCatalogo() : mock.getCatalogo();
}

export async function getEventoCatalogo(eventoId: string) {
  return sb() ? supabase.getEventoCatalogo(eventoId) : mock.getEventoCatalogo(eventoId);
}

export async function updateEvento(eventoId: string, data: Partial<Evento>) {
  return sb() ? supabase.updateEvento(eventoId, data) : mock.updateEvento(eventoId, data);
}

/** Fiesta pedida por el admin (?evento=) o la primera de la lista. */
export async function resolveEventoAdmin(eventoId?: string | null): Promise<Evento | null> {
  if (eventoId) return getEventoById(eventoId);
  const eventos = await getEventosAdmin();
  return eventos[0] ?? null;
}

// ─── Tipos de entrada ────────────────────────────────────────────────────

export async function getTiposByEvento(eventoId: string) {
  return sb() ? supabase.getTiposByEvento(eventoId) : mock.getTiposByEvento(eventoId);
}

export async function getTiposDisponibles(eventoId: string) {
  return sb() ? supabase.getTiposDisponibles(eventoId) : mock.getTiposDisponibles(eventoId);
}

export async function getTipoById(tipoId: string) {
  return sb() ? supabase.getTipoById(tipoId) : mock.getTipoById(tipoId);
}

export async function createTipo(eventoId: string, input: TipoEntradaInput) {
  return sb() ? supabase.createTipo(eventoId, input) : mock.createTipo(eventoId, input);
}

export async function updateTipo(tipoId: string, input: Partial<TipoEntradaInput>) {
  return sb() ? supabase.updateTipo(tipoId, input) : mock.updateTipo(tipoId, input);
}

export async function deleteTipo(tipoId: string) {
  return sb() ? supabase.deleteTipo(tipoId) : mock.deleteTipo(tipoId);
}

export async function reordenarTipos(eventoId: string, ids: string[]) {
  return sb() ? supabase.reordenarTipos(eventoId, ids) : mock.reordenarTipos(eventoId, ids);
}

// ─── Cambios en todas las fiestas ────────────────────────────────────────

/** Lo único que se repite en las demás fiestas: precio y apertura/cierre de la venta. */
const CAMPOS_EN_TODAS = ["precio", "proximamente", "mostrarPrecioPrevio", "ventaDesde", "ventaHasta"] as const;

/**
 * Repite un cambio de precio o de apertura/cierre en el tipo equivalente (mismo nombre y diseño)
 * de las demás fiestas sin finalizar. No toca cupos, textos ni diseño, ni las compras ya hechas.
 * `base` es el tipo tal como estaba antes del cambio.
 */
export async function updateTipoEnOtrasFiestas(
  base: Pick<TipoEntrada, "eventoId" | "nombre" | "estilo">,
  input: Partial<TipoEntradaInput>
): Promise<{ actualizadas: number; omitidas: string[] }> {
  const cambio: Partial<TipoEntradaInput> = {};
  for (const campo of CAMPOS_EN_TODAS) {
    if (input[campo] !== undefined) Object.assign(cambio, { [campo]: input[campo] });
  }
  if (Object.keys(cambio).length === 0) return { actualizadas: 0, omitidas: [] };

  const nombre = base.nombre.trim().toLowerCase();
  let actualizadas = 0;
  const omitidas: string[] = [];
  for (const evento of await getEventosAdmin()) {
    if (evento.id === base.eventoId) continue;
    const hermanos = (await getTiposByEvento(evento.id)).filter(
      (t) => t.estilo === base.estilo && t.nombre.trim().toLowerCase() === nombre
    );
    for (const t of hermanos) {
      const desde = cambio.ventaDesde !== undefined ? cambio.ventaDesde : t.ventaDesde;
      const hasta = cambio.ventaHasta !== undefined ? cambio.ventaHasta : t.ventaHasta;
      if (desde && hasta && desde >= hasta) {
        omitidas.push(evento.nombre);
        continue;
      }
      const r = await updateTipo(t.id, cambio);
      if ("error" in r) omitidas.push(evento.nombre);
      else actualizadas += 1;
    }
  }
  return { actualizadas, omitidas };
}

/** Saca de "Próximamente" a las fiestas publicadas: empiezan a vender según sus tipos de entrada. */
export async function abrirVentaPublicadas(): Promise<{ abiertas: string[] }> {
  const abiertas: string[] = [];
  for (const evento of await getEventosAdmin()) {
    if (evento.estado !== "venta" || !evento.proximamente) continue;
    const r = await updateEvento(evento.id, { proximamente: false, ventaAbre: null });
    if (!("error" in r)) abiertas.push(evento.nombre);
  }
  return { abiertas };
}

// ─── Órdenes ─────────────────────────────────────────────────────────────

export async function createOrdenPendiente(input: {
  eventoId: string;
  tipoEntradaId: string;
  compradorNombre: string;
  compradorEmail: string;
  cantidad: number;
  compradorDni?: string | null;
  compradorNacimiento?: string | null;
}) {
  return sb() ? supabase.createOrdenPendiente(input) : mock.createOrdenPendiente(input);
}

/** Ya se devolvió el pago doble: se saca el aviso. */
export async function resolverPagoDoble(ordenId: string) {
  return sb() ? supabase.resolverPagoDoble(ordenId) : mock.resolverPagoDoble(ordenId);
}

/** Anota un intento de "Recuperar mis entradas" y devuelve cuántos hubo para ese DNI en la ventana. */
export async function contarIntentoRecuperar(dni: string, ventanaMs: number) {
  return sb() ? supabase.contarIntentoRecuperar(dni, ventanaMs) : mock.contarIntentoRecuperar(dni, ventanaMs);
}

/** Transferencia de menos: cuánto llegó (null para borrarlo). */
export async function setMontoRecibido(ordenId: string, monto: number | null) {
  return sb() ? supabase.setMontoRecibido(ordenId, monto) : mock.setMontoRecibido(ordenId, monto);
}

/** Compras con ese DNI (para "Recuperar mis entradas"). */
export async function getOrdenesPorDni(dni: string) {
  return sb() ? supabase.getOrdenesPorDni(dni) : mock.getOrdenesPorDni(dni);
}

/** Compras sin pagar de todas las fiestas creadas desde `desde` (ISO). */
export async function getOrdenesPendientesDesde(desde: string) {
  return sb() ? supabase.getOrdenesPendientesDesde(desde) : mock.getOrdenesPendientesDesde(desde);
}

/** Simulado si no hubo medio de pago; si no, según el ambiente configurado de ese medio. */
async function resolverModoPago(paymentMethod?: PaymentMethod): Promise<ModoPago> {
  if (!paymentMethod) return "simulado";
  const { getPaymentSettings } = await import("@/lib/payments/settings");
  const settings = await getPaymentSettings();
  const env = paymentMethod === "mp" ? settings.mp.environment : settings.talo.environment;
  return env === "sandbox" ? "sandbox" : "produccion";
}

/**
 * Aprueba la orden (pago confirmado) y emite los tickets.
 * Después intenta mandar el mail con los links de descarga (no bloquea si falla).
 * `modoPago` lo puede informar el medio de pago (ej. `live_mode` de Mercado Pago).
 */
export async function approveOrden(
  ordenId: string,
  paymentId?: string,
  paymentMethod?: PaymentMethod,
  modoPago?: ModoPago
) {
  const modo = modoPago ?? (await resolverModoPago(paymentMethod));
  // Sin mail de confirmación (decisión 9 nov): las entradas se entregan en pantalla + PDF, y el
  // comprador habla con el organizador por WhatsApp. Para volver a mandarlo hace falta un dominio
  // verificado en Resend y llamar acá a notifyOrdenAprobada (lib/email/notify.ts).
  return sb()
    ? await supabase.approveOrden(ordenId, paymentId, paymentMethod, modo)
    : await mock.approveOrden(ordenId, paymentId, paymentMethod, modo);
}

export async function getOrdenByPaymentId(paymentId: string) {
  return sb() ? supabase.getOrdenByPaymentId(paymentId) : mock.getOrdenByPaymentId(paymentId);
}

export async function setOrdenPaymentId(ordenId: string, paymentId: string, paymentMethod?: PaymentMethod) {
  return sb()
    ? supabase.setOrdenPaymentId(ordenId, paymentId, paymentMethod)
    : mock.setOrdenPaymentId(ordenId, paymentId, paymentMethod);
}

export async function marcarProblemaOrden(ordenId: string, problema: OrdenProblema) {
  return sb() ? supabase.marcarProblemaOrden(ordenId, problema) : mock.marcarProblemaOrden(ordenId, problema);
}

export async function reabrirOrden(ordenId: string) {
  return sb() ? supabase.reabrirOrden(ordenId) : mock.reabrirOrden(ordenId);
}

export async function cerrarPagoSinCupo(ordenId: string) {
  return sb() ? supabase.cerrarPagoSinCupo(ordenId) : mock.cerrarPagoSinCupo(ordenId);
}

export async function rejectOrden(ordenId: string) {
  return sb() ? supabase.rejectOrden(ordenId) : mock.rejectOrden(ordenId);
}

export async function getOrden(ordenId: string) {
  if (sb()) return (await supabase.getOrden(ordenId)) ?? undefined;
  return mock.getOrden(ordenId);
}

export async function getTicketsByOrden(ordenId: string) {
  return sb() ? supabase.getTicketsByOrden(ordenId) : mock.getTicketsByOrden(ordenId);
}

export async function getTicket(ticketId: string) {
  return sb() ? supabase.getTicket(ticketId) : mock.getTicket(ticketId);
}

export async function claimEmailSend(ordenId: string) {
  return sb() ? supabase.claimEmailSend(ordenId) : mock.claimEmailSend(ordenId);
}

export async function releaseEmailSend(ordenId: string) {
  return sb() ? supabase.releaseEmailSend(ordenId) : mock.releaseEmailSend(ordenId);
}

// ─── Puerta ──────────────────────────────────────────────────────────────

export async function verifyTicket(ticketId: string, eventoId?: string, opciones: { manual?: boolean } = {}) {
  return sb() ? supabase.verifyTicket(ticketId, eventoId, opciones) : mock.verifyTicket(ticketId, eventoId, opciones);
}

/** Puerta: entradas pagadas de esa fiesta por DNI o nombre (para cuando el QR no se puede leer). */
export async function buscarEntradasPuerta(eventoId: string, q: string) {
  return sb() ? supabase.buscarEntradasPuerta(eventoId, q) : mock.buscarEntradasPuerta(eventoId, q);
}

export async function cancelTicket(ticketId: string, motivo?: string) {
  return sb() ? supabase.cancelTicket(ticketId, motivo) : mock.cancelTicket(ticketId, motivo);
}

export async function anularTickets(input: {
  ordenId: string;
  ticketIds: string[];
  motivo: string;
  devolverPlata: boolean;
  cajaId?: string;
}) {
  return sb() ? supabase.anularTickets(input) : mock.anularTickets(input);
}

/** Deja constancia en Actividad del panel (pagos, webhooks, etc.). No falla nunca. */
export async function registrarActividad(tipo: ActivityTipo, mensaje: string) {
  try {
    if (sb()) await supabase.logActivity(tipo, mensaje);
    else mock.logActivity(tipo, mensaje);
  } catch (error) {
    console.error("[ACTIVIDAD] no se pudo registrar:", error);
  }
}

// ─── Caja de oficina ─────────────────────────────────────────────────────

function oficina() {
  return sb() ? supabaseOficina : mockOficina;
}

export async function abrirCaja(input: { eventoId: string; nombre: string; uso: UsoCaja }) {
  return oficina().abrirCaja(input);
}

export async function cerrarCaja(cajaId: string) {
  return oficina().cerrarCaja(cajaId);
}

export async function getCaja(cajaId: string) {
  return oficina().getCaja(cajaId);
}

export async function getEstadoOficina(eventoId: string) {
  return oficina().getEstadoOficina(eventoId);
}

/** Genera la entrega (todo o nada). Repetir el mismo `entregaId` no duplica. */
export async function emitirEntrega(e: NuevaEntrega) {
  const r = await oficina().emitirEntrega(e);
  if ("error" in r) return { error: mensajeError(r.error, r.conflicto), conflicto: r.conflicto ?? null };
  return r;
}

export async function corregirTalonario(ticketId: string, numero: number) {
  const r = await oficina().corregirTalonario(ticketId, numero);
  if ("error" in r) return { error: mensajeError(r.error, r.conflicto), conflicto: r.conflicto ?? null };
  return r;
}

/** Todas las cajas y entregas de oficina de una fiesta. */
export async function getHistorialOficina(eventoId: string): Promise<HistorialOficina> {
  const [cajas, { ordenes, tickets }] = await Promise.all([
    oficina().getCajas(eventoId),
    oficina().getMovimientosOficina(eventoId),
  ]);
  return { cajas, entregas: armarEntregas(ordenes, tickets) };
}

/** Compras y entradas de una entrega, por tipo y número (null si no existe). */
export async function getEntrega(entregaId: string) {
  const ordenes = await oficina().getOrdenesDeEntrega(entregaId);
  if (ordenes.length === 0) return null;
  const tickets = (await Promise.all(ordenes.map((o) => getTicketsByOrden(o.id)))).flat();
  // Si falta alguna es un corte al leer, no una entrega incompleta: nunca se arma un PDF con menos QR.
  if (tickets.length !== ordenes.reduce((s, o) => s + o.cantidad, 0)) throw new Error("No se pudieron leer todas las entradas");
  const [entrega] = armarEntregas(ordenes, tickets);
  if (!entrega) return null;
  const porId = new Map(tickets.map((t) => [t.id, t]));
  return { entrega, ordenes, tickets: entrega.grupos.flatMap((g) => g.tickets.map((t) => porId.get(t.id)!)) };
}

/**
 * Anula entradas de una entrega (pueden ser de varios tipos). La plata devuelta se resta de `cajaId`.
 */
export async function anularEntrega(input: {
  entregaId: string;
  ticketIds: string[];
  motivo: string;
  devolverPlata: boolean;
  cajaId?: string;
}): Promise<{ anuladas: number; monto: number } | { error: string }> {
  const datos = await getEntrega(input.entregaId);
  if (!datos) return { error: "Entrega no encontrada" };
  const pedidos = new Set(input.ticketIds);
  const elegidos = datos.tickets.filter((t) => pedidos.has(t.id));
  if (elegidos.length === 0 || elegidos.length !== pedidos.size) return { error: "Elegí al menos una entrada de esta entrega" };
  const yaNo = elegidos.find((t) => t.cancelado || t.usado);
  if (yaNo) {
    return { error: `La N° ${yaNo.talonario} ${yaNo.cancelado ? "ya está anulada" : "ya ingresó a la fiesta: no se puede anular"}` };
  }
  let anuladas = 0;
  let monto = 0;
  for (const orden of datos.ordenes) {
    const suyas = elegidos.filter((t) => t.ordenId === orden.id).map((t) => t.id);
    if (suyas.length === 0) continue;
    const r = await anularTickets({
      ordenId: orden.id,
      ticketIds: suyas,
      motivo: input.motivo,
      // Sin cargo no hay nada que devolver.
      devolverPlata: input.devolverPlata && orden.precioUnitario > 0,
      cajaId: input.cajaId,
    });
    if ("error" in r) {
      return { error: anuladas > 0 ? `Se anularon ${anuladas}, pero falló el resto: ${r.error}` : r.error };
    }
    anuladas += r.tickets.length;
    monto += r.monto;
  }
  return { anuladas, monto };
}

// ─── Admin ───────────────────────────────────────────────────────────────

export async function getOrdenes(eventoId: string) {
  return sb() ? supabase.getOrdenes(eventoId) : mock.getOrdenes(eventoId);
}

export async function getTickets(eventoId: string) {
  return sb() ? supabase.getTickets(eventoId) : mock.getTickets(eventoId);
}

export async function getActivity() {
  return sb() ? supabase.getActivity() : mock.getActivity();
}

export async function getAdminStats(eventoId: string) {
  return sb() ? supabase.getAdminStats(eventoId) : mock.getAdminStats(eventoId);
}

export async function resetVentas(eventoId: string) {
  return sb() ? supabase.resetVentas(eventoId) : mock.resetVentas(eventoId);
}

export async function abrirVenta(eventoId: string) {
  return sb() ? supabase.abrirVenta(eventoId) : mock.abrirVenta(eventoId);
}

export async function pausarVentas(eventoId: string) {
  return sb() ? supabase.pausarVentas(eventoId) : mock.pausarVentas(eventoId);
}

export async function reanudarVentas(eventoId: string) {
  return sb() ? supabase.reanudarVentas(eventoId) : mock.reanudarVentas(eventoId);
}

export async function cerrarEvento(eventoId: string) {
  return sb() ? supabase.cerrarEvento(eventoId) : mock.cerrarEvento(eventoId);
}

export async function getEventosFinalizados() {
  return sb() ? supabase.getEventosFinalizados() : mock.getEventosFinalizados();
}

export async function getOrdenesByEvento(eventoId: string) {
  return sb() ? supabase.getOrdenesByEvento(eventoId) : mock.getOrdenesByEvento(eventoId);
}

export async function getTicketsByEvento(eventoId: string) {
  return sb() ? supabase.getTicketsByEvento(eventoId) : mock.getTicketsByEvento(eventoId);
}

export async function getHistorialItems() {
  return sb() ? supabase.getHistorialItems() : mock.getHistorialItems();
}

/** Ventas de todas las fiestas (activas y finalizadas) para el resumen general del admin. */
export async function getResumenGeneral() {
  const [activos, finalizados] = await Promise.all([getEventosAdmin(), getEventosFinalizados()]);
  const eventos = [...activos, ...finalizados];
  return Promise.all(eventos.map(async (evento) => ({ evento, stats: await getAdminStats(evento.id) })));
}

export async function crearNuevoEvento(input: NuevoEventoInput) {
  return sb() ? supabase.crearNuevoEvento(input) : mock.crearNuevoEvento(input);
}

// ─── Pausa de toda la página ─────────────────────────────────────────────

/** Solo se lee. Se prende y se apaga en la base: app_branding.pagina_pausada (ver docs/CONTEXTO.md). */
export async function getPausa(): Promise<PausaPagina> {
  return sb() ? supabase.getPausa() : mock.getPausa();
}

// ─── Marca ───────────────────────────────────────────────────────────────

export async function getBranding() {
  return sb() ? supabase.getBranding() : mock.getBranding();
}

export async function updateBranding(data: Partial<Branding>) {
  return sb() ? supabase.updateBranding(data) : mock.updateBranding(data);
}
