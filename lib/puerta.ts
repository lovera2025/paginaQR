/**
 * Reglas de la puerta que no dependen de la pantalla (se prueban en tests/puerta-scanner.test.ts).
 */
import type { Evento, VerifyResult } from "@/types";

/** Una fiesta sigue "abierta" hasta 10 h después de empezar (las de las 22:00 terminan de madrugada). */
export const DESPUES_MS = 10 * 3600 * 1000;
/** "En curso": desde 3 h antes de empezar (se abre la puerta) hasta que termina. */
export const EN_CURSO_ANTES_MS = 3 * 3600 * 1000;
/** Argentina es UTC-3 todo el año. */
const AR_MS = 3 * 3600 * 1000;
const DIA_MS = 24 * 3600 * 1000;

type FiestaPuerta = Pick<Evento, "id" | "fecha">;

function inicio(e: FiestaPuerta): number {
  return new Date(e.fecha).getTime();
}

/** 00:00 (hora argentina) del día de la fiesta. */
function ceroHorasDelDia(e: FiestaPuerta): number {
  const local = inicio(e) - AR_MS;
  return local - (((local % DIA_MS) + DIA_MS) % DIA_MS) + AR_MS;
}

/** Es de hoy: todo el día de la fiesta y la madrugada siguiente hasta que termina. */
export function esDeHoy(e: FiestaPuerta, ahora: number): boolean {
  return ahora >= ceroHorasDelDia(e) && ahora <= inicio(e) + DESPUES_MS;
}

export function enCurso(e: FiestaPuerta, ahora: number): boolean {
  return ahora >= inicio(e) - EN_CURSO_ANTES_MS && ahora <= inicio(e) + DESPUES_MS;
}

export function yaPaso(e: FiestaPuerta, ahora: number): boolean {
  return ahora > inicio(e) + DESPUES_MS;
}

export function fiestasDeHoy<T extends FiestaPuerta>(lista: T[], ahora: number): T[] {
  return lista.filter((e) => esDeHoy(e, ahora)).sort((a, b) => inicio(a) - inicio(b));
}

/**
 * Qué fiesta abre el scanner. Antes recordaba la última elegida aunque fuera de otro día:
 * el 7/12 abría en la del 6/12 y todas las entradas daban "otra fiesta".
 * - La guardada, si es de hoy.
 * - Si hay una sola en curso (de madrugada sigue la de la noche anterior), esa.
 * - Si hoy hay una sola, esa; si hay dos o más (12/12 y 19/12), hay que preguntar (`preguntar`).
 * - Si hoy no hay ninguna: la guardada si todavía no pasó; si no, la próxima.
 */
export function elegirFiesta<T extends FiestaPuerta>(
  lista: T[],
  guardadaId: string,
  ahora: number
): { id: string; preguntar: T[] } {
  const hoy = fiestasDeHoy(lista, ahora);
  if (hoy.some((e) => e.id === guardadaId)) return { id: guardadaId, preguntar: [] };
  const curso = hoy.filter((e) => enCurso(e, ahora));
  const candidatas = curso.length ? curso : hoy;
  if (candidatas.length === 1) return { id: candidatas[0].id, preguntar: [] };
  if (candidatas.length > 1) return { id: "", preguntar: candidatas };

  const guardada = lista.find((e) => e.id === guardadaId);
  if (guardada && !yaPaso(guardada, ahora)) return { id: guardada.id, preguntar: [] };
  const proxima = lista.filter((e) => inicio(e) > ahora).sort((a, b) => inicio(a) - inicio(b))[0];
  return { id: proxima?.id ?? lista[0]?.id ?? "", preguntar: [] };
}

/** Orden del selector: las de hoy, después las próximas y al final las que ya pasaron. */
export function ordenarParaSelector<T extends FiestaPuerta>(lista: T[], ahora: number): T[] {
  const grupo = (e: T) => (esDeHoy(e, ahora) ? 0 : yaPaso(e, ahora) ? 2 : 1);
  return [...lista].sort((a, b) => {
    const g = grupo(a) - grupo(b);
    if (g !== 0) return g;
    return grupo(a) === 2 ? inicio(b) - inicio(a) : inicio(a) - inicio(b);
  });
}

/** "hace segundos", "hace 4 min", "hace 1 h 20 min" (con la hora del servidor, no la del celular). */
export function haceCuanto(desdeIso: string, ahoraIso: string): string {
  const ms = Math.max(0, new Date(ahoraIso).getTime() - new Date(desdeIso).getTime());
  const min = Math.floor(ms / 60000);
  if (min < 1) return "hace segundos";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `hace ${h} h ${resto} min` : `hace ${h} h`;
}

/**
 * Si el primer intento se cortó (sin respuesta) pudo haber llegado y marcado la entrada; el
 * reintento entonces diría "Ya ingresó" de una persona que está entrando ahora. Si la marca es
 * de este mismo intento (más nueva que el tiempo que pasó desde que se escaneó), es válida.
 */
export function esMarcaDeEsteIntento(r: VerifyResult, msDesdeElEscaneo: number, margenMs = 5000): boolean {
  if (r.status !== "usada" || !r.ticket?.usadoAt || !r.ahora) return false;
  const hace = new Date(r.ahora).getTime() - new Date(r.ticket.usadoAt).getTime();
  return hace >= -margenMs && hace <= msDesdeElEscaneo + margenMs;
}

/** Lo que se lee del QR: el id de la entrada (si alguien escanea una URL con el id, también sirve). */
export function codigoDelQr(texto: string): string {
  const t = texto.trim();
  const uuid = t.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return uuid ? uuid[0].toLowerCase() : t;
}

// ─── Búsqueda por DNI o nombre ─────────────────────────────────────────────

// Tildes y diéresis que quedan sueltas al separar "í" en "i" + tilde (códigos 768 a 879).
const MARCAS_DE_TILDE = new RegExp("[" + String.fromCharCode(768) + "-" + String.fromCharCode(879) + "]", "g");

/** Sin tildes ni mayúsculas: "Lucía" se encuentra escribiendo "lucia". */
export function sinTildes(s: string): string {
  return s.normalize("NFD").replace(MARCAS_DE_TILDE, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export type CriterioBusqueda = { tipo: "dni"; dni: string } | { tipo: "nombre"; texto: string } | null;

/** 6 o más números (con o sin puntos) es DNI; 3 o más letras es nombre. Menos que eso no busca. */
export function criterioBusqueda(q: string): CriterioBusqueda {
  const t = q.trim();
  if (/^[\d.\s-]+$/.test(t)) {
    const dni = t.replace(/\D/g, "").replace(/^0+/, "");
    return dni.length >= 6 ? { tipo: "dni", dni } : null;
  }
  const texto = sinTildes(t);
  return texto.replace(/[^a-zñ]/g, "").length >= 3 ? { tipo: "nombre", texto } : null;
}

/** ¿Esta compra coincide con lo buscado? (nombre: todas las palabras escritas, en cualquier orden) */
export function coincideBusqueda(
  orden: { compradorNombre: string; compradorDni?: string | null },
  c: NonNullable<CriterioBusqueda>
): boolean {
  if (c.tipo === "dni") return (orden.compradorDni ?? "") === c.dni;
  const nombre = sinTildes(orden.compradorNombre);
  return c.texto.split(" ").every((palabra) => nombre.includes(palabra));
}

export const MAX_RESULTADOS_PUERTA = 30;
