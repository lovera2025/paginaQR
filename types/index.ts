export type OrdenEstado = "pendiente" | "aprobado" | "rechazado" | "reembolsado";

export type EventoEstado = "borrador" | "venta" | "pausado" | "finalizado";

export type ActivityTipo = "venta" | "ingreso" | "baja" | "reembolso" | "pago";

/** Cómo se cobró una compra: simulación local, credenciales de prueba o cobro real. */
export type ModoPago = "simulado" | "sandbox" | "produccion";

/** Situación de un tipo de entrada para el público. */
export type FaseTipo = "oculto" | "proximamente" | "venta" | "agotada" | "cerrada" | "pausada";

/** Diseño visual de la entrada (web, PDF, mail y scanner). */
export type EntradaEstilo = "anticipada" | "general" | "vip" | "custom";

export interface Evento {
  id: string;
  slug: string;
  nombre: string;
  /** Línea secundaria, ej. "Egresados Promo 2026". */
  subtitulo: string;
  dj: string;
  fecha: string;
  /** Legado: el precio vive en los tipos de entrada. */
  precio: number;
  /** Aforo total de la fiesta. */
  capacidad: number;
  activo: boolean;
  estado: EventoEstado;
  logoUrl: string;
  flyerUrl: string;
  colorPrimario: string;
  colorSecundario: string;
  descripcion: string;
  lugar: string;
  mapsUrl: string;
  contactoWhatsapp: string;
  contactoEmail: string;
  contactoInstagram: string;
  textoFooter: string;
  organizadorNombre: string;
  mensajePostergado: string;
  /** Texto que ve el público mientras la fiesta está en próximamente (vacío = texto estándar). */
  mensajeProximamente: string;
  /** La fiesta se muestra pero todavía no vende (sin precio ni selector). */
  proximamente: boolean;
  /** Cuándo abre la venta si está en próximamente (null = fecha a confirmar). */
  ventaAbre: string | null;
}

export interface TipoEntrada {
  id: string;
  eventoId: string;
  nombre: string;
  descripcion: string;
  beneficios: string[];
  precio: number;
  /** null = sin tope propio (solo el aforo de la fiesta). */
  cupo: number | null;
  /** null = desde ya. */
  ventaDesde: string | null;
  /** null = hasta el día de la fiesta. */
  ventaHasta: string | null;
  estilo: EntradaEstilo;
  /** Solo para estilo "custom" ('' = color de la fiesta). */
  colorAcento: string;
  activo: boolean;
  orden: number;
  /** Se muestra como "Próximamente" hasta `ventaDesde` (o hasta que el admin lo cambie si no hay fecha). */
  proximamente: boolean;
  /** En próximamente, mostrar igual el precio. */
  mostrarPrecioPrevio: boolean;
  createdAt: string;
}

export type TipoEntradaInput = Omit<TipoEntrada, "id" | "eventoId" | "createdAt">;

/** Tipo con disponibilidad calculada (lo que ve el comprador). */
export interface TipoEntradaDisponible extends TipoEntrada {
  vendidas: number;
  /** Lo que queda de este tipo (mínimo entre su cupo y el aforo restante). */
  disponibles: number;
  comprable: boolean;
  /** Motivo si no es comprable: "Agotada", "Cerró el 27/11", etc. */
  motivo: string | null;
  fase: FaseTipo;
  /** Fecha en que abre (solo en próximamente con fecha). */
  abreEl: string | null;
}

export interface EventoCatalogo {
  evento: Evento;
  precioDesde: number | null;
  disponibles: number;
  /** Fecha de cierre de la anticipada vigente, si hay. */
  anticipadaHasta: string | null;
  /** La fiesta entera está en próximamente ahora (no vende ningún tipo). */
  proximamente: boolean;
  /** Hay algún tipo en próximamente mientras otros se venden. */
  hayProximos: boolean;
  /** Cuándo abre la venta de la fiesta (si está en próximamente con fecha). */
  abreEl: string | null;
  tipos: TipoEntradaDisponible[];
}

export interface Branding {
  nombre: string;
  logoUrl: string;
  tagline: string;
  contactoWhatsapp: string;
  contactoInstagram: string;
  contactoEmail: string;
  textoFooter: string;
  colorPrimario: string;
  colorSecundario: string;
  /** Texto que ve el comprador sobre cómo anular una compra. */
  politicaAnulacion: string;
}

/** Pausa de toda la página pública. La web solo la lee: se cambia en la base (ver docs/CONTEXTO.md). */
export interface PausaPagina {
  activa: boolean;
  /** Texto debajo de "Página no disponible". Vacío = texto estándar. */
  mensaje: string;
  /** Con la página pausada, tampoco se entra al panel, la oficina ni el scanner (ni con PIN). */
  panelCerrado: boolean;
}

export type PaymentMethod = "mp" | "talo";

/** web = compra online; contrato = entrega de oficina a un alumno; mostrador = venta de oficina. */
export type OrigenOrden = "web" | "contrato" | "mostrador";

export type UsoCaja = "entregar" | "vender" | "ambas";

/** Caja de oficina: la abre cada persona que atiende. */
export interface Caja {
  id: string;
  eventoId: string;
  nombre: string;
  uso: UsoCaja;
  abiertaAt: string;
  cerradaAt: string | null;
}

export interface Orden {
  id: string;
  eventoId: string;
  tipoEntradaId: string | null;
  tipoNombre: string;
  precioUnitario: number;
  paymentId: string | null;
  paymentMethod: PaymentMethod | null;
  compradorNombre: string;
  compradorEmail: string;
  cantidad: number;
  montoTotal: number;
  estado: OrdenEstado;
  createdAt: string;
  emailSentAt: string | null;
  /** Se fija al aprobar. null = compra anterior a esta marca. */
  modoPago: ModoPago | null;
  /** Plata devuelta a mano por anulaciones. */
  montoReembolsado: number;
  /**
   * Algo salió mal con el pago y hay que resolverlo a mano.
   * `pago_sin_cupo` = el pago entró pero ya no quedaban entradas (hay que devolver la plata).
   */
  problema?: OrdenProblema | null;
  /** DNI (solo números). Se pide desde el 18 nov 2026; las compras anteriores no lo tienen. */
  compradorDni?: string | null;
  /** Fecha de nacimiento AAAA-MM-DD. Solo sirve para "Recuperar mis entradas": no se muestra. */
  compradorNacimiento?: string | null;
  /** Todos los pagos de Talo generados para esta compra (el último también está en paymentId). */
  pagosTalo?: string[];
  /** Plata que llegó cuando la transferencia fue de menos. null = no aplica. */
  montoRecibido?: number | null;
  /** Sin dato = web. */
  origen?: OrigenOrden;
  /** Entrega de oficina a la que pertenece (junta una compra por tipo de entrada). */
  entregaId?: string | null;
  cajaId?: string | null;
}

/**
 * `pago_sin_cupo` = el pago entró pero ya no quedaban entradas (hay que devolver la plata).
 * `pago_doble` = la compra ya estaba paga y llegó otro pago (hay que devolver uno).
 */
export type OrdenProblema = "pago_sin_cupo" | "pago_doble";

export interface Ticket {
  id: string;
  ordenId: string;
  eventoId: string;
  tipoEntradaId: string | null;
  tipoNombre: string;
  estilo: EntradaEstilo;
  compradorNombre: string;
  compradorEmail: string;
  numeroEntrada: number;
  totalEntradas: number;
  usado: boolean;
  cancelado: boolean;
  usadoAt: string | null;
  canceladoAt: string | null;
  motivoCancelacion: string | null;
  /** Cancelada con devolución de plata (anulación). */
  reembolsado: boolean;
  createdAt: string;
  /** Número de talonario: solo las entradas de oficina. */
  talonario?: number | null;
  /** Caja de oficina que devolvió la plata al anularla. */
  anuladaCajaId?: string | null;
}

export interface ActivityLog {
  id: string;
  tipo: ActivityTipo;
  mensaje: string;
  createdAt: string;
}

export interface StatsPorTipo {
  tipoEntradaId: string | null;
  nombre: string;
  estilo: EntradaEstilo;
  vendidas: number;
  cupo: number | null;
  recaudado: number;
}

export interface AdminStats {
  vendidasActivas: number;
  recaudado: number;
  sinUsar: number;
  ingresaron: number;
  canceladas: number;
  reembolsado: number;
  capacidad: number;
  disponibles: number;
  totalOrdenes: number;
  porTipo: StatsPorTipo[];
  /** Entradas de oficina: van aparte (no ocupan el cupo online ni suman a lo recaudado en la web). */
  oficina: { entradas: number; sinCargo: number; recaudado: number; ingresaron: number };
}

export type VerifyStatus = "valido" | "usada" | "cancelada" | "otro_evento" | "invalido";

export interface VerifyResult {
  status: VerifyStatus;
  ticket?: Ticket;
  /** Nombre de la fiesta del ticket (útil en "otro_evento"). */
  eventoNombre?: string;
  eventoFecha?: string;
  /** Predio de la fiesta del ticket (para distinguir dos fiestas del mismo día). */
  eventoLugar?: string;
  message: string;
  /** La entrada viene de una compra de prueba o simulada. */
  prueba?: boolean;
  /** Hora del servidor al verificar: con ella el scanner calcula "hace X min" sin depender del reloj del celular. */
  ahora?: string;
}

/** Una entrada en la búsqueda por DNI o nombre de la puerta. */
export interface EntradaPuerta {
  id: string;
  compradorNombre: string;
  compradorDni: string | null;
  tipoNombre: string;
  estilo: EntradaEstilo;
  numeroEntrada: number;
  totalEntradas: number;
  usado: boolean;
  usadoAt: string | null;
  cancelado: boolean;
  talonario?: number | null;
}

export interface NuevoEventoInput {
  nombre: string;
  fecha: string;
  /** Precio del tipo "General" inicial. */
  precio: number;
  capacidad: number;
  copiarBranding: boolean;
}

export interface HistorialItem {
  evento: Evento;
  stats: AdminStats;
}
