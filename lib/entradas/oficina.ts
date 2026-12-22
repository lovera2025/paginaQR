/**
 * Reglas de la caja de oficina que no dependen de la pantalla ni de la base
 * (se prueban en tests/oficina.test.ts).
 */
import type { Caja, EntradaEstilo, Orden, Ticket, UsoCaja } from "@/types";

export type ClaveOficina = "vip" | "acompanante" | "egresado" | "bonificada" | "anticipada";
/** contrato = entrega a un alumno; mostrador = venta suelta de anticipadas. */
export type OrigenOficina = "contrato" | "mostrador";

export interface TipoOficina {
  clave: ClaveOficina;
  /** Se guarda en la entrada: identifica el tipo y su talonario. */
  nombre: string;
  /** Etiqueta del troquel, en dos renglones. */
  linea1: string;
  linea2: string;
  /** Sin verde, amarillo ni rojo: en el escáner significan válida, ya ingresó y anulada. */
  color: string;
  estilo: EntradaEstilo;
  /** Precio que viene puesto si se cobra. */
  precio: number;
  /** Viene marcado "Corresponde, sin cargo". */
  sinCargo: boolean;
  archivo: string;
}

export const TIPOS_OFICINA: TipoOficina[] = [
  {
    clave: "vip",
    nombre: "Egresado VIP",
    linea1: "ENTRADA",
    linea2: "EGRESADO VIP",
    color: "#e6ebf5",
    // "custom" y no "vip": en la puerta tiene que decir EGRESADO VIP, no SECTOR VIP (la de la web).
    estilo: "custom",
    precio: 10000,
    sinCargo: true,
    archivo: "vip",
  },
  {
    clave: "acompanante",
    nombre: "Acompañante",
    linea1: "ENTRADA",
    linea2: "ACOMPAÑANTE",
    color: "#f5a9cf",
    estilo: "custom",
    precio: 10000,
    sinCargo: true,
    archivo: "acompanante",
  },
  {
    clave: "egresado",
    nombre: "Mesa de egresados",
    linea1: "ENTRADA MESA DE",
    linea2: "EGRESADOS",
    color: "#74c8f2",
    estilo: "custom",
    precio: 10000,
    sinCargo: true,
    archivo: "egresados",
  },
  {
    clave: "bonificada",
    nombre: "Bonificada",
    linea1: "ENTRADA",
    linea2: "BONIFICADA",
    color: "#c3a6f7",
    estilo: "custom",
    precio: 5000,
    sinCargo: false,
    archivo: "bonificada",
  },
  {
    clave: "anticipada",
    nombre: "Anticipada",
    linea1: "ENTRADA",
    linea2: "ANTICIPADA",
    color: "#e2b45a",
    estilo: "anticipada",
    precio: 10000,
    sinCargo: false,
    archivo: "anticipada",
  },
];

/** Entradas que le corresponden a cada egresado con el contrato pago. */
export const ENTRADAS_CONTRATO = 8;

/** Las 8 del contrato: 1 de egresado VIP, sus acompañantes y el resto para la mesa. */
export function repartoContrato(acompanantes: number): { vip: number; acompanante: number; egresado: number } {
  return { vip: 1, acompanante: acompanantes, egresado: ENTRADAS_CONTRATO - 1 - acompanantes };
}

/** Entradas por tipo en cada entrega (es también el tope de una compra). */
export const MAX_POR_TIPO = 10;
export const MAX_TALONARIO = 999_999;
export const MAX_PRECIO = 1_000_000;
const TZ_AR = "America/Argentina/Buenos_Aires";

/** Diseño de una entrada de oficina (null si es una comprada en la web). */
export function tipoDeOficina(t: Pick<Ticket, "talonario" | "tipoNombre">): TipoOficina | null {
  if (t.talonario == null) return null;
  return TIPOS_OFICINA.find((x) => x.nombre === t.tipoNombre) ?? null;
}

export function esDeOficina(o: Pick<Orden, "origen">): boolean {
  return o.origen === "contrato" || o.origen === "mostrador";
}

/** "  juan   pérez " → "JUAN PÉREZ" (con tildes y Ñ, sin espacios de más). */
export function nombreMayusculas(nombre: unknown): string {
  return String(nombre ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleUpperCase("es-AR");
}

/** Nombre, apellido o los dos: alcanza con dos letras. */
export function validarNombre(nombre: string, quien: string): string | null {
  const letras = Array.from(nombre).filter((c) => c.toLowerCase() !== c.toUpperCase()).length;
  if (letras < 2) return `Escribí el nombre ${quien}`;
  if (nombre.length > 80) return "El nombre es demasiado largo";
  return null;
}

/** "N° 0051" */
export function numeroTalonario(n: number): string {
  return `N° ${String(n).padStart(4, "0")}`;
}

/** [51,52,53,60] → "51 a 53, 60" */
export function rangos(numeros: number[]): string {
  const orden = [...numeros].sort((a, b) => a - b);
  const partes: string[] = [];
  for (let i = 0; i < orden.length; ) {
    let j = i;
    while (j + 1 < orden.length && orden[j + 1] === orden[j] + 1) j++;
    partes.push(i === j ? `${orden[i]}` : `${orden[i]} a ${orden[j]}`);
    i = j + 1;
  }
  return partes.join(", ");
}

// ─── Validar lo que manda la pantalla ──────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export interface LineaEntrega {
  tipo: string;
  estilo: EntradaEstilo;
  cantidad: number;
  desde: number;
  precio: number;
}

export interface NuevaEntrega {
  entregaId: string;
  cajaId: string;
  origen: OrigenOficina;
  nombre: string;
  lineas: LineaEntrega[];
}

export function validarEntrega(raw: Record<string, unknown>): { value: NuevaEntrega } | { error: string } {
  if (!esUuid(raw.entregaId)) return { error: "Falta el código de la entrega. Recargá la página." };
  if (!esUuid(raw.cajaId)) return { error: "Abrí una caja antes de generar" };
  const origen = raw.origen;
  if (origen !== "contrato" && origen !== "mostrador") return { error: "Elegí si es una entrega o una venta" };

  const nombre = nombreMayusculas(raw.nombre);
  const mal = validarNombre(nombre, origen === "contrato" ? "del alumno" : "del comprador");
  if (mal) return { error: mal };

  const crudas = Array.isArray(raw.lineas) ? raw.lineas : [];
  const lineas: LineaEntrega[] = [];
  for (const tipo of TIPOS_OFICINA) {
    const suyas = crudas.filter((l) => (l as { clave?: unknown })?.clave === tipo.clave) as Record<string, unknown>[];
    if (suyas.length === 0) continue;
    if (suyas.length > 1) return { error: `${tipo.nombre} está dos veces` };
    const l = suyas[0];
    const cantidad = Number(l.cantidad);
    if (cantidad === 0) continue;
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_POR_TIPO)
      return { error: `${tipo.nombre}: la cantidad va de 1 a ${MAX_POR_TIPO}` };
    if (origen === "mostrador" && tipo.clave !== "anticipada") return { error: "En una venta solo van Anticipadas" };
    const desde = Number(l.desde);
    if (l.desde === "" || l.desde == null || !Number.isInteger(desde) || desde < 1 || desde + cantidad - 1 > MAX_TALONARIO)
      return { error: `${tipo.nombre}: escribí el número de talonario` };
    const precio = Number(l.precio);
    if (l.precio === "" || l.precio == null || !Number.isInteger(precio) || precio < 0 || precio > MAX_PRECIO)
      return { error: `${tipo.nombre}: revisá el precio` };
    if (origen === "mostrador" && precio === 0) return { error: "Escribí el precio de la venta" };
    lineas.push({ tipo: tipo.nombre, estilo: tipo.estilo, cantidad, desde, precio });
  }
  if (lineas.length === 0) return { error: "Elegí al menos una entrada" };
  return { value: { entregaId: raw.entregaId.toLowerCase(), cajaId: raw.cajaId.toLowerCase(), origen, nombre, lineas } };
}

export const USOS_CAJA: { uso: UsoCaja; label: string }[] = [
  { uso: "entregar", label: "Entregar" },
  { uso: "vender", label: "Vender" },
  { uso: "ambas", label: "Las dos" },
];

export function validarCaja(raw: Record<string, unknown>): { value: { nombre: string; uso: UsoCaja } } | { error: string } {
  const nombre = nombreMayusculas(raw.nombre);
  const mal = validarNombre(nombre, "de quien atiende");
  if (mal) return { error: mal };
  if (nombre.length > 40) return { error: "El nombre de la caja puede tener hasta 40 letras" };
  const uso = USOS_CAJA.find((u) => u.uso === raw.uso)?.uso;
  if (!uso) return { error: "Elegí para qué es la caja" };
  return { value: { nombre, uso } };
}

export function cajaPermite(uso: UsoCaja, origen: OrigenOficina): boolean {
  return uso === "ambas" || (uso === "entregar") === (origen === "contrato");
}

// ─── Errores al generar ────────────────────────────────────────────────────

/** Número ya usado: a quién se le dio y cuál es el siguiente libre. */
export interface ConflictoTalonario {
  tipo: string;
  numero: number;
  nombre: string;
  siguiente: number | null;
}

const ERRORES: Record<string, string> = {
  caja_no_existe: "Esa caja no existe. Abrí una caja.",
  caja_cerrada: "Esta caja ya se cerró. Abrí una nueva para seguir.",
  caja_de_otro_dia: "Esta caja quedó abierta de otro día. Cerrala y abrí una nueva.",
  caja_uso: "Esta caja no es para eso. Abrí una que sirva para entregar y vender.",
  fiesta_finalizada: "Esta fiesta ya está cerrada",
  sin_entradas: "Elegí al menos una entrada",
  no_existe: "No encontramos esa entrada",
  anulada: "Esa entrada está anulada",
};

export function mensajeError(codigo: string, conflicto?: ConflictoTalonario | null): string {
  if (codigo === "numero_repetido") {
    return conflicto
      ? `El ${numeroTalonario(conflicto.numero)} de ${conflicto.tipo} ya se le dio a ${conflicto.nombre}`
      : "Uno de esos números ya se usó";
  }
  return ERRORES[codigo] ?? "No se pudo guardar. Probá de nuevo.";
}

// ─── Historial y plata ─────────────────────────────────────────────────────

export interface TicketOficina {
  id: string;
  talonario: number;
  usado: boolean;
  cancelado: boolean;
  canceladoAt: string | null;
  reembolsado: boolean;
  anuladaCajaId: string | null;
}

export interface GrupoOficina {
  ordenId: string;
  tipo: string;
  precio: number;
  tickets: TicketOficina[];
}

export interface EntregaOficina {
  id: string;
  origen: OrigenOficina;
  nombre: string;
  cajaId: string;
  createdAt: string;
  grupos: GrupoOficina[];
}

export interface HistorialOficina {
  cajas: Caja[];
  entregas: EntregaOficina[];
}

export interface EstadoOficina {
  /** Cambia cuando cambió algo: recién ahí la pantalla vuelve a pedir el historial. */
  version: string;
  /** Siguiente número sugerido por tipo (sin dato = todavía no se usó ese talonario). */
  siguientes: Record<string, number>;
  /** Cajas abiertas ahora. */
  cajas: Caja[];
}

const ordenDeTipo = (nombre: string) => TIPOS_OFICINA.findIndex((t) => t.nombre === nombre);

/** Junta compras y entradas en entregas (una por persona), de la más nueva a la más vieja. */
export function armarEntregas(ordenes: Orden[], tickets: Ticket[]): EntregaOficina[] {
  const porOrden = new Map<string, Ticket[]>();
  for (const t of tickets) {
    const lista = porOrden.get(t.ordenId);
    if (lista) lista.push(t);
    else porOrden.set(t.ordenId, [t]);
  }
  const entregas = new Map<string, EntregaOficina>();
  for (const o of ordenes) {
    if (!esDeOficina(o) || !o.entregaId || !o.cajaId) continue;
    let e = entregas.get(o.entregaId);
    if (!e) {
      e = {
        id: o.entregaId,
        origen: o.origen as OrigenOficina,
        nombre: o.compradorNombre,
        cajaId: o.cajaId,
        createdAt: o.createdAt,
        grupos: [],
      };
      entregas.set(o.entregaId, e);
    }
    e.grupos.push({
      ordenId: o.id,
      tipo: o.tipoNombre,
      precio: o.precioUnitario,
      tickets: (porOrden.get(o.id) ?? [])
        .map((t) => ({
          id: t.id,
          talonario: t.talonario ?? 0,
          usado: t.usado,
          cancelado: t.cancelado,
          canceladoAt: t.canceladoAt,
          reembolsado: t.reembolsado,
          anuladaCajaId: t.anuladaCajaId ?? null,
        }))
        .sort((a, b) => a.talonario - b.talonario),
    });
  }
  const lista = Array.from(entregas.values());
  for (const e of lista) e.grupos.sort((a, b) => ordenDeTipo(a.tipo) - ordenDeTipo(b.tipo));
  return lista.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** "2026-12-22": el día en Argentina, no el del servidor (que está en otro huso). */
export function diaAr(fecha: string | Date): string {
  return new Date(fecha).toLocaleDateString("sv-SE", { timeZone: TZ_AR });
}

export interface TotalesOficina {
  entregas: number;
  ventas: number;
  /** Entradas vigentes (sin las anuladas). */
  entradas: number;
  sinCargo: number;
  anuladas: number;
  cobradoContrato: number;
  cobradoVentas: number;
  devuelto: number;
  /** Lo que tiene que haber en la caja: cobrado menos devuelto. */
  total: number;
}

/**
 * Totales de una caja o de un día. Lo cobrado cuenta donde se generó; lo devuelto, donde (y cuándo)
 * se devolvió: así anular hoy una entrada de ayer no cambia la caja de ayer, que ya se rindió.
 */
export function totalesOficina(entregas: EntregaOficina[], filtro: { cajaId?: string; dia?: string }): TotalesOficina {
  const t: TotalesOficina = {
    entregas: 0,
    ventas: 0,
    entradas: 0,
    sinCargo: 0,
    anuladas: 0,
    cobradoContrato: 0,
    cobradoVentas: 0,
    devuelto: 0,
    total: 0,
  };
  for (const e of entregas) {
    const suya =
      (!filtro.cajaId || e.cajaId === filtro.cajaId) && (!filtro.dia || diaAr(e.createdAt) === filtro.dia);
    if (suya) {
      if (e.origen === "contrato") t.entregas += 1;
      else t.ventas += 1;
    }
    for (const g of e.grupos) {
      if (suya) {
        const cobrado = g.precio * g.tickets.length;
        if (e.origen === "contrato") t.cobradoContrato += cobrado;
        else t.cobradoVentas += cobrado;
      }
      for (const k of g.tickets) {
        if (suya) {
          if (k.cancelado) t.anuladas += 1;
          else {
            t.entradas += 1;
            if (g.precio === 0) t.sinCargo += 1;
          }
        }
        if (
          k.reembolsado &&
          (!filtro.cajaId || k.anuladaCajaId === filtro.cajaId) &&
          (!filtro.dia || (k.canceladoAt != null && diaAr(k.canceladoAt) === filtro.dia))
        ) {
          t.devuelto += g.precio;
        }
      }
    }
  }
  t.total = t.cobradoContrato + t.cobradoVentas - t.devuelto;
  return t;
}

/** "10 Mesa de egresados (N° 118 a 127) · 4 Bonificada (N° 32 a 35)" */
export function detalleEntrega(e: Pick<EntregaOficina, "grupos">, soloVigentes = true): string {
  return e.grupos
    .map((g) => ({ tipo: g.tipo, numeros: g.tickets.filter((t) => !soloVigentes || !t.cancelado).map((t) => t.talonario) }))
    .filter((g) => g.numeros.length > 0)
    .map((g) => `${g.numeros.length} ${g.tipo} (N° ${rangos(g.numeros)})`)
    .join(" · ");
}

/** Lo mismo a partir de las entradas sueltas (página de la familia). */
export function detalleTickets(tickets: Pick<Ticket, "talonario" | "tipoNombre">[]): string {
  return TIPOS_OFICINA.map((tipo) => {
    const n = tickets.filter((t) => t.tipoNombre === tipo.nombre && t.talonario != null).map((t) => t.talonario as number);
    return n.length ? `${n.length} ${tipo.nombre} (N° ${rangos(n)})` : "";
  })
    .filter(Boolean)
    .join(" · ");
}

// ─── Diseño ────────────────────────────────────────────────────────────────

/** Fondo de cada flyer de la temporada: así el recorte del encabezado no se nota. */
const FONDO_FLYER: Record<string, string> = {
  "buena-vista": "#021423",
  "gregoria-morales": "#230701",
  "guemes-de-tejada": "#122200",
  "la-rotonda": "#011422",
  "mariano-loza": "#011423",
  "pinaroli": "#01150c",
  "puerto-viejo": "#01160c",
  "sagrado-corazon": "#230701",
  "torrent": "#010100",
};

/**
 * Encabezado de la entrada: el recorte del flyer oficial ("Recepción baile" y la escuela), en
 * public/flyers/encabezado. Si la fiesta usa otro flyer, `imagen` es null y va en texto.
 */
export function encabezadoEntrada(evento: { flyerUrl: string }): { imagen: string | null; fondo: string } {
  const slug = evento.flyerUrl.match(/^\/flyers\/([a-z0-9-]+)\.png$/)?.[1] ?? "";
  const fondo = FONDO_FLYER[slug];
  return fondo ? { imagen: `/flyers/encabezado/${slug}.jpg`, fondo } : { imagen: null, fondo: "#04111f" };
}

// ─── Entregar ──────────────────────────────────────────────────────────────

function sinAcentos(s: string): string {
  const marcas = new RegExp("[" + String.fromCharCode(768) + "-" + String.fromCharCode(879) + "]", "g");
  return s.normalize("NFD").replace(marcas, "");
}

/** "JUAN-PEREZ-egresados-118-a-127.pdf" (solo letras y números simples: va en la cabecera de la descarga). */
export function nombreArchivoEntrega(nombre: string, tickets: Pick<Ticket, "talonario" | "tipoNombre">[]): string {
  const limpio = sinAcentos(nombre)
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const partes = TIPOS_OFICINA.map((tipo) => {
    const n = tickets.filter((t) => t.tipoNombre === tipo.nombre && t.talonario != null).map((t) => t.talonario as number);
    return n.length ? `${tipo.archivo}-${rangos(n).replace(/, /g, "-y-").replace(/ /g, "-")}` : "";
  }).filter(Boolean);
  return `${[limpio || "entradas", ...partes].join("-").slice(0, 120)}.pdf`;
}

export function textoWhatsapp(nombre: string, fiesta: string, link: string): string {
  return [
    `*Junior Eventos* · ${fiesta}`,
    `Entradas de ${nombre}:`,
    link,
    "",
    "Abrí el link y se descargan en un PDF con todos los QR. Guardalo: se abre sin internet el día de la fiesta. Cada QR vale una sola vez.",
  ].join("\n");
}
