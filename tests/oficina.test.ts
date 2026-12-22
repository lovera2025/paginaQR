import { inflateSync } from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  abrirCaja,
  anularEntrega,
  approveOrden,
  buscarEntradasPuerta,
  cerrarCaja,
  corregirTalonario,
  createOrdenPendiente,
  emitirEntrega,
  getActivity,
  getAdminStats,
  getEntrega,
  getEstadoOficina,
  getHistorialOficina,
  getTiposDisponibles,
  verifyTicket,
} from "@/lib/db";
import { changeAppPins, changeOficinaPin, changeScannerPin, getAppPins, revisionDelRol } from "@/lib/auth/pins";
import { destinoPermitido } from "@/lib/auth/destino";
import { firmarSesion, leerSesion } from "@/lib/auth/session";
import { comprasACsv } from "@/lib/exportar";
import {
  diaAr,
  encabezadoEntrada,
  nombreArchivoEntrega,
  nombreMayusculas,
  rangos,
  repartoContrato,
  tipoDeOficina,
  TIPOS_OFICINA,
  totalesOficina,
  validarCaja,
  validarEntrega,
  type NuevaEntrega,
} from "@/lib/entradas/oficina";
import { orden, ticket } from "./helpers";

// La base de prueba está en memoria: nunca la real.
const LOZA = "rec-mariano-loza";
const PINAROLI = "rec-pinaroli";

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T10:00:00-03:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function caja(nombre = "MAXI", uso: "entregar" | "vender" | "ambas" = "ambas", eventoId = LOZA) {
  const r = await abrirCaja({ eventoId, nombre, uso });
  if ("error" in r) throw new Error(r.error);
  return r.caja;
}

type LineaCruda = { clave: string; cantidad: number; desde: number | string; precio: number | string };

/** Como lo manda la pantalla: pasa por la validación y después se guarda. */
async function generar(cajaId: string, nombre: string, lineas: LineaCruda[], origen = "contrato", entregaId = uuid()) {
  const v = validarEntrega({ entregaId, cajaId, origen, nombre, lineas });
  if ("error" in v) return { error: v.error };
  const r = await emitirEntrega(v.value);
  if ("error" in r) return r;
  const e = await getEntrega(entregaId);
  if (!e) throw new Error("no se guardó");
  return { ...e, nueva: r.nueva };
}

async function ok(...args: Parameters<typeof generar>) {
  const r = await generar(...args);
  if ("error" in r) throw new Error(String(r.error));
  return r;
}

describe("nombres", () => {
  it("se guardan en mayúsculas, con tildes y Ñ, sin espacios de más", async () => {
    expect(nombreMayusculas("  maría josé   muñoz pérez ")).toBe("MARÍA JOSÉ MUÑOZ PÉREZ");
    // Tilde escrita como letra + acento suelto (pasa al pegar desde un iPhone).
    expect(nombreMayusculas("pe\u0301rez")).toBe("PÉREZ");
    const c = await caja();
    const { tickets, entrega } = await ok(c.id, "juan ñandú", [{ clave: "egresado", cantidad: 1, desde: 1, precio: 0 }]);
    expect(entrega.nombre).toBe("JUAN ÑANDÚ");
    expect(tickets[0].compradorNombre).toBe("JUAN ÑANDÚ");
  });

  it("alcanza con el nombre o el apellido, pero vacío no", async () => {
    const c = await caja();
    const l = [{ clave: "egresado", cantidad: 1, desde: 1, precio: 0 }];
    expect(await generar(c.id, "   ", l)).toEqual({ error: "Escribí el nombre del alumno" });
    expect(await generar(c.id, "123", l)).toEqual({ error: "Escribí el nombre del alumno" });
    expect(await generar(c.id, "", [{ clave: "anticipada", cantidad: 1, desde: 1, precio: 10000 }], "mostrador")).toEqual({
      error: "Escribí el nombre del comprador",
    });
    expect("error" in (await generar(c.id, "pérez", l))).toBe(false);
  });

  it("la caja también va en mayúsculas y con nombre obligatorio", () => {
    expect(validarCaja({ nombre: " maxi ", uso: "ambas" })).toEqual({ value: { nombre: "MAXI", uso: "ambas" } });
    expect(validarCaja({ nombre: "", uso: "ambas" })).toHaveProperty("error");
    expect(validarCaja({ nombre: "maxi", uso: "otra" })).toHaveProperty("error");
  });
});

describe("validación de lo que manda la pantalla", () => {
  const base = { entregaId: "00000000-0000-4000-8000-0000000000aa", cajaId: "00000000-0000-4000-8000-0000000000bb", origen: "contrato", nombre: "Ana" };
  const con = (l: Record<string, unknown>, extra = {}) =>
    validarEntrega({ ...base, ...extra, lineas: [{ clave: "bonificada", cantidad: 1, desde: 1, precio: 5000, ...l }] });

  it("tope de 10 por tipo, número y precio obligatorios", () => {
    expect(con({ cantidad: 10 })).toHaveProperty("value");
    for (const mal of [
      { cantidad: 11 },
      { cantidad: -1 },
      { cantidad: 1.5 },
      { desde: "" },
      { desde: 0 },
      { desde: null },
      { precio: "" },
      { precio: -1 },
      { precio: 10.5 },
      { precio: null },
    ]) {
      expect(con(mal), JSON.stringify(mal)).toHaveProperty("error");
    }
    expect(validarEntrega({ ...base, lineas: [] })).toEqual({ error: "Elegí al menos una entrada" });
    expect(validarEntrega({ ...base, entregaId: "x", lineas: [] })).toHaveProperty("error");
  });

  it("en una venta suelta solo van anticipadas y con precio", () => {
    expect(con({}, { origen: "mostrador" })).toHaveProperty("error");
    expect(con({ clave: "anticipada", precio: 0 }, { origen: "mostrador" })).toHaveProperty("error");
    expect(con({ clave: "anticipada", precio: 12000 }, { origen: "mostrador" })).toHaveProperty("value");
  });

  it("el mismo tipo dos veces no se acepta", () => {
    const l = { clave: "bonificada", cantidad: 1, desde: 1, precio: 0 };
    expect(validarEntrega({ ...base, lineas: [l, { ...l, desde: 5 }] })).toHaveProperty("error");
  });
});

describe("generar", () => {
  it("un alumno con dos tipos: una sola entrega, cada entrada con su QR, su etiqueta y su número", async () => {
    const c = await caja();
    const { entrega, tickets, ordenes } = await ok(c.id, "lucía gómez", [
      { clave: "egresado", cantidad: 10, desde: 118, precio: 0 },
      { clave: "bonificada", cantidad: 4, desde: 32, precio: 5000 },
    ]);
    expect(ordenes).toHaveLength(2);
    expect(tickets).toHaveLength(14);
    expect(new Set(tickets.map((t) => t.id)).size).toBe(14);
    expect(entrega.grupos.map((g) => [g.tipo, rangos(g.tickets.map((t) => t.talonario))])).toEqual([
      ["Mesa de egresados", "118 a 127"],
      ["Bonificada", "32 a 35"],
    ]);
    expect(tickets.map((t) => tipoDeOficina(t)?.linea2)).toEqual([...Array(10).fill("EGRESADOS"), ...Array(4).fill("BONIFICADA")]);
    expect((await getActivity())[0].mensaje).toMatch(/caja MAXI · entrega: LUCÍA GÓMEZ, 10 × Mesa de egresados \(N° 118 a 127\)/);
  });

  it("lo que corresponde sin cargo no suma plata; lo que se cobra usa el precio escrito", async () => {
    const c = await caja();
    await ok(c.id, "ana", [
      { clave: "egresado", cantidad: 10, desde: 1, precio: 0 },
      { clave: "bonificada", cantidad: 2, desde: 1, precio: 5000 },
      { clave: "anticipada", cantidad: 1, desde: 1, precio: 9000 },
    ]);
    await ok(c.id, "bruno", [{ clave: "anticipada", cantidad: 3, desde: 2, precio: 12000 }], "mostrador");
    const h = await getHistorialOficina(LOZA);
    expect(totalesOficina(h.entregas, { cajaId: c.id })).toEqual({
      entregas: 1,
      ventas: 1,
      entradas: 16,
      sinCargo: 10,
      anuladas: 0,
      cobradoContrato: 19000,
      cobradoVentas: 36000,
      devuelto: 0,
      total: 55000,
    });
  });

  it("cada tipo tiene su talonario: el mismo número puede estar en dos tipos, pero no dos veces en uno", async () => {
    const c = await caja();
    await ok(c.id, "ana", [
      { clave: "egresado", cantidad: 1, desde: 51, precio: 0 },
      { clave: "bonificada", cantidad: 1, desde: 51, precio: 5000 },
    ]);
    const r = await generar(c.id, "bruno", [
      { clave: "egresado", cantidad: 2, desde: 200, precio: 0 },
      { clave: "bonificada", cantidad: 5, desde: 49, precio: 5000 },
    ]);
    expect(r).toEqual({
      error: "El N° 0051 de Bonificada ya se le dio a ANA",
      conflicto: { tipo: "Bonificada", numero: 51, nombre: "ANA", siguiente: 52 },
    });
    // Todo o nada: tampoco quedaron las de egresados.
    const h = await getHistorialOficina(LOZA);
    expect(h.entregas).toHaveLength(1);
    expect((await getEstadoOficina(LOZA)).siguientes).toEqual({ "Mesa de egresados": 52, Bonificada: 52 });
  });

  it("los talonarios de otra fiesta no se mezclan", async () => {
    const a = await caja();
    const b = await caja("MAXI", "ambas", PINAROLI);
    await ok(a.id, "ana", [{ clave: "egresado", cantidad: 1, desde: 1, precio: 0 }]);
    await ok(b.id, "bruno", [{ clave: "egresado", cantidad: 1, desde: 1, precio: 0 }]);
    expect((await getHistorialOficina(LOZA)).entregas.map((e) => e.nombre)).toEqual(["ANA"]);
  });

  it("doble clic o reintento con el mismo código: no se duplica", async () => {
    const c = await caja();
    const id = uuid();
    const l = [{ clave: "egresado", cantidad: 3, desde: 1, precio: 0 }];
    const uno = await ok(c.id, "ana", l, "contrato", id);
    const dos = await ok(c.id, "ana", l, "contrato", id);
    expect(uno.nueva).toBe(true);
    expect(dos.nueva).toBe(false);
    expect(dos.tickets.map((t) => t.id)).toEqual(uno.tickets.map((t) => t.id));
  });

  it("cientos de entradas desde cuatro cajas: ningún QR ni número repetido", async () => {
    const cajas = await Promise.all(["UNO", "DOS", "TRES", "CUATRO"].map((x) => caja(x)));
    // Todas miran el siguiente número a la vez y confirman juntas: la que choca toma el siguiente libre.
    for (let vuelta = 0; vuelta < 12; vuelta++) {
      await Promise.all(
        cajas.map(async (c, i) => {
          let desde = (await getEstadoOficina(LOZA)).siguientes["Mesa de egresados"] ?? 1;
          for (;;) {
            const r = await generar(c.id, `alumno ${"abcd"[i]}${"abcdefghijkl"[vuelta]}`, [{ clave: "egresado", cantidad: 7, desde, precio: 0 }]);
            if (!("error" in r)) return;
            const sig = "conflicto" in r ? r.conflicto?.siguiente : null;
            if (!sig) throw new Error(String(r.error));
            desde = sig;
          }
        })
      );
    }
    const h = await getHistorialOficina(LOZA);
    const todas = h.entregas.flatMap((e) => e.grupos.flatMap((g) => g.tickets));
    expect(todas).toHaveLength(4 * 12 * 7);
    expect(new Set(todas.map((t) => t.id)).size).toBe(todas.length);
    expect(new Set(todas.map((t) => t.talonario)).size).toBe(todas.length);
  });
});

describe("las 8 del contrato", () => {
  it("1 VIP + acompañantes + el resto de mesa: siempre suman 8", () => {
    expect(repartoContrato(1)).toEqual({ vip: 1, acompanante: 1, egresado: 6 });
    expect(repartoContrato(2)).toEqual({ vip: 1, acompanante: 2, egresado: 5 });
  });

  it("salen en una sola entrega sin cargo, cada una con su etiqueta, y en la puerta entran una vez", async () => {
    const c = await caja();
    const { tickets, entrega } = await ok(c.id, "josé peña", [
      { clave: "egresado", cantidad: 5, desde: 118, precio: 0 },
      { clave: "vip", cantidad: 1, desde: 7, precio: 0 },
      { clave: "acompanante", cantidad: 2, desde: 7, precio: 0 },
      { clave: "bonificada", cantidad: 3, desde: 32, precio: 5000 },
    ]);
    expect(entrega.grupos.map((g) => [g.tipo, g.tickets.length])).toEqual([
      ["Egresado VIP", 1],
      ["Acompañante", 2],
      ["Mesa de egresados", 5],
      ["Bonificada", 3],
    ]);
    expect(totalesOficina([entrega], { cajaId: c.id })).toMatchObject({ entradas: 11, sinCargo: 8, total: 15000 });
    expect(nombreArchivoEntrega(entrega.nombre, tickets)).toBe(
      "JOSE-PENA-vip-7-acompanante-7-a-8-egresados-118-a-122-bonificada-32-a-34.pdf"
    );
    for (const t of tickets) {
      expect((await verifyTicket(t.id, LOZA)).status).toBe("valido");
      expect((await verifyTicket(t.id, LOZA)).status).toBe("usada");
    }
    const vip = await verifyTicket(tickets[0].id, LOZA);
    // En la puerta dice EGRESADO VIP: no se confunde con el sector VIP que vende la web.
    expect(vip.ticket).toMatchObject({ tipoNombre: "Egresado VIP", estilo: "custom", talonario: 7 });
  });

  it("cada tipo tiene nombre, color y archivo propios", () => {
    for (const campo of ["clave", "nombre", "linea2", "color", "archivo"] as const) {
      expect(new Set(TIPOS_OFICINA.map((t) => t[campo])).size).toBe(TIPOS_OFICINA.length);
    }
  });
});

describe("cajas", () => {
  it("varias abiertas a la vez, pero no dos con el mismo nombre", async () => {
    const a = await caja("MAXI");
    await caja("JEFE");
    expect(await abrirCaja({ eventoId: LOZA, nombre: "MAXI", uso: "ambas" })).toHaveProperty("error");
    expect((await getEstadoOficina(LOZA)).cajas.map((c) => c.nombre)).toEqual(["MAXI", "JEFE"]);
    await cerrarCaja(a.id);
    expect((await getEstadoOficina(LOZA)).cajas.map((c) => c.nombre)).toEqual(["JEFE"]);
    // Cerrada la primera, se puede abrir otra con ese nombre.
    expect(await abrirCaja({ eventoId: LOZA, nombre: "MAXI", uso: "ambas" })).toHaveProperty("caja");
  });

  it("cerrada, de otro día o para otra cosa: no genera", async () => {
    const l = [{ clave: "egresado", cantidad: 1, desde: 1, precio: 0 }];
    const cerrada = await caja("A");
    await cerrarCaja(cerrada.id);
    expect(await generar(cerrada.id, "ana", l)).toMatchObject({ error: "Esta caja ya se cerró. Abrí una nueva para seguir." });

    const soloVende = await caja("B", "vender");
    expect(await generar(soloVende.id, "ana", l)).toHaveProperty("error");
    const soloEntrega = await caja("C", "entregar");
    expect(await generar(soloEntrega.id, "ana", [{ clave: "anticipada", cantidad: 1, desde: 1, precio: 1 }], "mostrador")).toHaveProperty("error");

    const ayer = await caja("D");
    vi.setSystemTime(new Date("2026-12-23T09:00:00-03:00"));
    expect(await generar(ayer.id, "ana", l)).toMatchObject({ error: expect.stringContaining("otro día") });
  });

  it("cerrar dos veces deja la primera hora", async () => {
    const c = await caja();
    const uno = await cerrarCaja(c.id);
    vi.setSystemTime(new Date("2026-12-22T11:00:00-03:00"));
    const dos = await cerrarCaja(c.id);
    expect(dos).toEqual(uno);
  });

  it("la versión cambia con cada movimiento (así se enteran las otras cajas) y si no, queda igual", async () => {
    const v = async () => (await getEstadoOficina(LOZA)).version;
    const vistas = [await v()];
    const c = await caja();
    vistas.push(await v());
    const { tickets, entrega } = await ok(c.id, "ana", [{ clave: "bonificada", cantidad: 2, desde: 1, precio: 5000 }]);
    vistas.push(await v());
    await corregirTalonario(tickets[0].id, 9);
    vistas.push(await v());
    await anularEntrega({ entregaId: entrega.id, ticketIds: [tickets[1].id], motivo: "x", devolverPlata: true, cajaId: c.id });
    vistas.push(await v());
    await verifyTicket(tickets[0].id, LOZA);
    vistas.push(await v());
    await cerrarCaja(c.id);
    vistas.push(await v());
    expect(new Set(vistas).size).toBe(vistas.length);
    expect(await v()).toBe(vistas[vistas.length - 1]);
  });
});

describe("historial por día", () => {
  it("el día es el de Argentina: 23:30 es hoy y 00:10 es mañana", () => {
    expect(diaAr("2026-12-23T02:30:00Z")).toBe("2026-12-22");
    expect(diaAr("2026-12-23T03:10:00Z")).toBe("2026-12-23");
  });

  it("cada día arranca en cero y lo de ayer queda guardado", async () => {
    const c = await caja();
    await ok(c.id, "ana", [{ clave: "bonificada", cantidad: 2, desde: 1, precio: 5000 }]);
    await cerrarCaja(c.id);
    vi.setSystemTime(new Date("2026-12-23T09:00:00-03:00"));
    const h = await getHistorialOficina(LOZA);
    expect(totalesOficina(h.entregas, { dia: "2026-12-23" })).toMatchObject({ entregas: 0, entradas: 0, total: 0 });
    expect(totalesOficina(h.entregas, { dia: "2026-12-22" })).toMatchObject({ entregas: 1, entradas: 2, total: 10000 });
  });

  it("devolver hoy una de ayer se resta de la caja de hoy; la de ayer, ya rendida, no cambia", async () => {
    const ayer = await caja("AYER");
    const { entrega, tickets } = await ok(ayer.id, "ana", [{ clave: "bonificada", cantidad: 2, desde: 1, precio: 5000 }]);
    await cerrarCaja(ayer.id);
    vi.setSystemTime(new Date("2026-12-23T09:00:00-03:00"));
    const hoy = await caja("HOY");
    await ok(hoy.id, "bruno", [{ clave: "anticipada", cantidad: 1, desde: 1, precio: 10000 }], "mostrador");
    const r = await anularEntrega({ entregaId: entrega.id, ticketIds: [tickets[0].id], motivo: "no viene", devolverPlata: true, cajaId: hoy.id });
    expect(r).toEqual({ anuladas: 1, monto: 5000 });
    const { entregas } = await getHistorialOficina(LOZA);
    expect(totalesOficina(entregas, { cajaId: ayer.id }).total).toBe(10000);
    expect(totalesOficina(entregas, { cajaId: hoy.id })).toMatchObject({ cobradoVentas: 10000, devuelto: 5000, total: 5000 });
    expect(totalesOficina(entregas, { dia: "2026-12-22" }).total).toBe(10000);
    expect(totalesOficina(entregas, { dia: "2026-12-23" }).total).toBe(5000);
  });
});

describe("anular y corregir", () => {
  it("anular de dos tipos: el QR deja de valer, el número queda libre y sin cargo no devuelve plata", async () => {
    const c = await caja();
    const { entrega, tickets } = await ok(c.id, "ana", [
      { clave: "egresado", cantidad: 2, desde: 1, precio: 0 },
      { clave: "bonificada", cantidad: 2, desde: 1, precio: 5000 },
    ]);
    const r = await anularEntrega({ entregaId: entrega.id, ticketIds: tickets.map((t) => t.id), motivo: "error", devolverPlata: true, cajaId: c.id });
    expect(r).toEqual({ anuladas: 4, monto: 10000 });
    expect((await verifyTicket(tickets[0].id, LOZA)).status).toBe("cancelada");
    const t = totalesOficina((await getHistorialOficina(LOZA)).entregas, { cajaId: c.id });
    expect(t).toMatchObject({ entradas: 0, anuladas: 4, cobradoContrato: 10000, devuelto: 10000, total: 0 });
    // El mismo número se puede volver a entregar, con un QR nuevo.
    const otra = await ok(c.id, "bruno", [{ clave: "egresado", cantidad: 2, desde: 1, precio: 0 }]);
    expect(otra.tickets[0].id).not.toBe(tickets[0].id);
    expect((await verifyTicket(otra.tickets[0].id, LOZA)).status).toBe("valido");
  });

  it("no se anula la que ya entró, ni la ya anulada, ni una de otra entrega", async () => {
    const c = await caja();
    const a = await ok(c.id, "ana", [{ clave: "egresado", cantidad: 2, desde: 1, precio: 0 }]);
    const b = await ok(c.id, "bruno", [{ clave: "egresado", cantidad: 1, desde: 3, precio: 0 }]);
    await verifyTicket(a.tickets[0].id, LOZA);
    const anular = (ids: string[]) => anularEntrega({ entregaId: a.entrega.id, ticketIds: ids, motivo: "x", devolverPlata: false });
    expect(await anular([a.tickets[0].id])).toEqual({ error: "La N° 1 ya ingresó a la fiesta: no se puede anular" });
    expect(await anular([b.tickets[0].id])).toHaveProperty("error");
    expect(await anular([])).toHaveProperty("error");
    expect(await anular([a.tickets[1].id])).toEqual({ anuladas: 1, monto: 0 });
    expect(await anular([a.tickets[1].id])).toEqual({ error: "La N° 2 ya está anulada" });
  });

  it("corregir el número: queda anotado, no repite y el QR es el mismo", async () => {
    const c = await caja();
    const { tickets, entrega } = await ok(c.id, "ana", [{ clave: "bonificada", cantidad: 2, desde: 32, precio: 5000 }]);
    expect(await corregirTalonario(tickets[0].id, 33)).toMatchObject({ error: "El N° 0033 de Bonificada ya se le dio a ANA" });
    expect(await corregirTalonario(tickets[0].id, 40)).toEqual({ anterior: 32 });
    expect((await getActivity())[0].mensaje).toBe("Talonario corregido mariano-loza: ANA · Bonificada N° 32 → N° 40");
    const despues = await getEntrega(entrega.id);
    expect(despues!.tickets.map((t) => t.talonario)).toEqual([33, 40]);
    expect(new Set(despues!.tickets.map((t) => t.id))).toEqual(new Set(tickets.map((t) => t.id)));
    expect((await verifyTicket(tickets[0].id, LOZA)).status).toBe("valido");
  });
});

describe("puerta", () => {
  it("cada QR entra una sola vez; se busca por nombre y muestra el número", async () => {
    const c = await caja();
    const { tickets } = await ok(c.id, "josé peña", [{ clave: "egresado", cantidad: 2, desde: 118, precio: 0 }]);
    const r = await verifyTicket(tickets[0].id, LOZA);
    expect(r.status).toBe("valido");
    expect(r.ticket).toMatchObject({ tipoNombre: "Mesa de egresados", talonario: 118, compradorNombre: "JOSÉ PEÑA" });
    expect((await verifyTicket(tickets[0].id, LOZA)).status).toBe("usada");
    expect((await verifyTicket(tickets[1].id, PINAROLI)).status).toBe("otro_evento");
    const encontradas = await buscarEntradasPuerta(LOZA, "jose pena");
    expect(encontradas.map((e) => [e.talonario, e.usado])).toEqual([
      [118, true],
      [119, false],
    ]);
  });
});

describe("la venta online no cambia", () => {
  it("las de oficina no ocupan el cupo ni se suman a lo recaudado en la web", async () => {
    vi.setSystemTime(new Date("2026-11-20T12:00:00-03:00"));
    const antes = await getTiposDisponibles(PINAROLI);
    const c = await caja("MAXI", "ambas", PINAROLI);
    await ok(c.id, "ana", [
      { clave: "egresado", cantidad: 10, desde: 1, precio: 0 },
      { clave: "anticipada", cantidad: 10, desde: 1, precio: 10000 },
    ]);
    expect(await getTiposDisponibles(PINAROLI)).toEqual(antes);

    const web = await createOrdenPendiente({
      eventoId: PINAROLI,
      tipoEntradaId: `${PINAROLI}-anticipada`,
      compradorNombre: "Web",
      compradorEmail: "web@example.com",
      cantidad: 2,
    });
    if ("error" in web) throw new Error(web.error);
    await approveOrden(web.orden.id);
    const s = await getAdminStats(PINAROLI);
    expect(s).toMatchObject({ vendidasActivas: 2, recaudado: 30000, disponibles: 398, totalOrdenes: 1 });
    expect(s.porTipo.map((p) => p.nombre)).toEqual(["Anticipada", "General", "VIP"]);
    expect(s.oficina).toEqual({ entradas: 20, sinCargo: 10, recaudado: 100000, ingresaron: 0 });
  });

  it("una anticipada comprada en la web conserva su diseño", () => {
    expect(tipoDeOficina(ticket({ tipoNombre: "Anticipada", estilo: "anticipada" }))).toBeNull();
  });

  it("el Excel separa web y oficina con caja y talonario", () => {
    const csv = comprasACsv([
      { evento: { nombre: "Loza" }, orden: orden() },
      { evento: { nombre: "Loza" }, orden: orden({ origen: "contrato", montoTotal: 0, precioUnitario: 0 }), caja: "MAXI", talonarios: [118, 119, 121] },
    ]);
    const [cab, web, oficina] = csv.trim().split("\r\n");
    expect(cab.endsWith("Origen;Caja;Talonario")).toBe(true);
    expect(web.endsWith(";Web;;")).toBe(true);
    expect(oficina.endsWith(";Oficina: entrega;MAXI;118 a 119, 121")).toBe(true);
  });
});

describe("descarga", () => {
  it("el nombre del archivo dice de quién es y qué números tiene (sin tildes: va en la cabecera)", async () => {
    const c = await caja();
    const { tickets } = await ok(c.id, "José Peña", [
      { clave: "egresado", cantidad: 10, desde: 118, precio: 0 },
      { clave: "bonificada", cantidad: 1, desde: 32, precio: 5000 },
    ]);
    expect(nombreArchivoEntrega("JOSÉ PEÑA", tickets)).toBe("JOSE-PENA-egresados-118-a-127-bonificada-32.pdf");
    expect(nombreArchivoEntrega('李"\r\nX: y', tickets.slice(0, 1))).toMatch(/^[A-Za-z0-9.-]+$/);
  });

  it("todas las fiestas con flyer oficial tienen encabezado; otro flyer va en texto", () => {
    expect(encabezadoEntrada({ flyerUrl: "/flyers/mariano-loza.png" }).imagen).toBe("/flyers/encabezado/mariano-loza.jpg");
    expect(encabezadoEntrada({ flyerUrl: "https://x.supabase.co/flyer.png" }).imagen).toBeNull();
    expect(encabezadoEntrada({ flyerUrl: "" }).imagen).toBeNull();
  });

  it("el PDF trae una hoja por entrada vigente y sirve para la puerta", async () => {
    const { GET } = await import("@/app/api/entregas/[id]/pdf/route");
    const c = await caja();
    const { entrega, tickets } = await ok(c.id, "José Peña", [
      { clave: "egresado", cantidad: 3, desde: 118, precio: 0 },
      { clave: "bonificada", cantidad: 2, desde: 32, precio: 5000 },
    ]);
    await anularEntrega({ entregaId: entrega.id, ticketIds: [tickets[4].id], motivo: "x", devolverPlata: false });
    const res = await GET(new Request(`http://localhost/api/entregas/${entrega.id}/pdf`), { params: { id: entrega.id } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="JOSE-PENA-egresados-118-a-120-bonificada-32.pdf"');
    const doc = await PDFDocument.load(await res.arrayBuffer());
    expect(doc.getPageCount()).toBe(4);
    // Lo que dice cada hoja, en orden.
    const textos = doc.getPages().map((p) => {
      const contenido = p.node.Contents();
      const refs = contenido && "asArray" in contenido ? contenido.asArray() : [contenido];
      return refs
        .map((r) => doc.context.lookup(r as never) as unknown as PDFRawStream)
        .map((s) => {
          const crudo = Buffer.from(s.contents);
          return (s.dict.get(PDFName.of("Filter")) ? inflateSync(crudo) : crudo).toString("latin1");
        })
        .join("")
        .match(/<([0-9A-F]+)> Tj/g)!
        .map((h) => Buffer.from(h.slice(1, -4), "hex").toString("latin1"))
        .join("|");
    });
    expect(textos.map((t) => t.match(/(EGRESADOS|BONIFICADA)\|N° (\d+)/)?.slice(1))).toEqual([
      ["EGRESADOS", "0118"],
      ["EGRESADOS", "0119"],
      ["EGRESADOS", "0120"],
      ["BONIFICADA", "0032"],
    ]);
    expect(textos.every((t) => t.includes("JOSÉ PEÑA"))).toBe(true);
    // Hecho en la base de prueba: tiene que decirlo.
    expect(textos.every((t) => t.includes("PRUEBA"))).toBe(true);
  });

  it("un código inventado no muestra nada", async () => {
    const { GET } = await import("@/app/api/entregas/[id]/tickets/route");
    for (const id of ["x", "00000000-0000-4000-8000-999999999999"]) {
      expect((await GET(new Request("http://localhost/"), { params: { id } })).status).toBe(404);
    }
  });
});

describe("PIN de oficina", () => {
  it("solo abre la oficina, y cambiarlo no saca al organizador ni a la puerta", async () => {
    // Copia: en memoria siempre es el mismo objeto.
    const antes = { ...(await getAppPins()) };
    expect(antes.oficinaPin).toBe("");
    expect(await changeOficinaPin({ pinActual: "mal", pinOficinaNuevo: "654321" })).toHaveProperty("error");
    for (const malo of ["1234", "", antes.adminPin]) {
      expect(await changeOficinaPin({ pinActual: antes.adminPin, pinOficinaNuevo: malo })).toHaveProperty("error");
    }
    expect(await changeOficinaPin({ pinActual: antes.adminPin, pinOficinaNuevo: "654321" })).toEqual({ ok: true });
    const despues = await getAppPins();
    expect(revisionDelRol("oficina", despues)).not.toBe(revisionDelRol("oficina", antes));
    expect(revisionDelRol("admin", despues)).toBe(antes.pinRevision);
    expect(revisionDelRol("scanner", despues)).toBe(antes.scannerRevision);
    // Los otros PIN no pueden quedar iguales al de oficina (no se sabría a dónde entra).
    expect(await changeScannerPin({ pinActual: antes.adminPin, pinScannerNuevo: "654321" })).toHaveProperty("error");
    expect(await changeAppPins({ pinActual: antes.adminPin, pinAdminNuevo: "654321", pinScannerNuevo: "777888" })).toHaveProperty("error");
  });

  it("la sesión se firma con su rol y no lleva al panel ni al scanner", () => {
    const v = firmarSesion("oficina", 1, 0, "clave");
    expect(leerSesion(v, 1, "clave")?.role).toBe("oficina");
    expect(leerSesion(v.replace(/^oficina/, "admin"), 1, "clave")).toBeNull();
    expect(destinoPermitido("/oficina", "oficina")).toBe("/oficina");
    expect(destinoPermitido("/oficina", "admin")).toBe("/oficina");
    expect(destinoPermitido("/oficina", "scanner")).toBeNull();
    expect(destinoPermitido("/admin", "oficina")).toBeNull();
    expect(destinoPermitido("/scanner", "oficina")).toBeNull();
  });
});

describe("rutas de oficina: permisos", () => {
  const galletas = new Map<string, string>();

  beforeEach(() => {
    galletas.clear();
    vi.doMock("next/headers", () => ({
      cookies: () => ({
        get: (k: string) => (galletas.has(k) ? { value: galletas.get(k) } : undefined),
        set: (k: string, v: string) => galletas.set(k, v),
        delete: (k: string) => galletas.delete(k),
      }),
    }));
    vi.resetModules();
  });
  afterEach(() => {
    vi.doUnmock("next/headers");
    vi.resetModules();
  });

  const pedir = (body?: unknown) =>
    new Request(`http://localhost/api?evento=${LOZA}`, body ? { method: "POST", body: JSON.stringify(body) } : undefined);

  it("sin sesión o con el PIN de puerta: nada. Con el de oficina: la caja sí, el panel no", async () => {
    const { firmarSesion: firmar } = await import("@/lib/auth/session");
    const cajas = await import("@/app/api/oficina/cajas/route");
    const entregas = await import("@/app/api/oficina/entregas/route");
    const estado = await import("@/app/api/oficina/estado/route");
    const anular = await import("@/app/api/oficina/entregas/[id]/anular/route");
    const corregir = await import("@/app/api/oficina/tickets/[id]/talonario/route");
    const cerrar = await import("@/app/api/oficina/cajas/[id]/cerrar/route");
    const panel = [
      await import("@/app/api/admin/ordenes/route"),
      await import("@/app/api/admin/stats/route"),
      await import("@/app/api/admin/pagos/route"),
      await import("@/app/api/admin/pins/oficina/route"),
    ];
    const params = { params: { id: uuid() } };
    const deOficina = [
      () => cajas.POST(pedir({ eventoId: LOZA, nombre: "x y", uso: "ambas" })),
      () => entregas.GET(pedir()),
      () => entregas.POST(pedir({})),
      () => estado.GET(pedir()),
      () => anular.POST(pedir({}), params),
      () => corregir.POST(pedir({}), params),
      () => cerrar.POST(pedir({}), params),
    ];
    for (const rol of [null, "scanner"] as const) {
      galletas.clear();
      if (rol) galletas.set("pq_auth", firmar(rol, 0));
      for (const r of deOficina) expect((await r()).status).toBe(401);
    }
    galletas.set("pq_auth", firmar("oficina", 0));
    for (const r of deOficina) expect((await r()).status).not.toBe(401);
    for (const r of panel) expect((await r.GET(pedir())).status).toBe(401);
    galletas.set("pq_auth", firmar("admin", 0));
    for (const r of deOficina) expect((await r()).status).not.toBe(401);
  });

  it("para devolver plata hace falta una caja abierta hoy", async () => {
    const { firmarSesion: firmar } = await import("@/lib/auth/session");
    const db = await import("@/lib/db");
    const anular = await import("@/app/api/oficina/entregas/[id]/anular/route");
    galletas.set("pq_auth", firmar("oficina", 0));
    const c = await db.abrirCaja({ eventoId: LOZA, nombre: "MAXI", uso: "ambas" });
    if ("error" in c) throw new Error(c.error);
    const e: NuevaEntrega = {
      entregaId: uuid(),
      cajaId: c.caja.id,
      origen: "contrato",
      nombre: "ANA",
      lineas: [{ tipo: "Bonificada", estilo: "custom", cantidad: 1, desde: 1, precio: 5000 }],
    };
    await db.emitirEntrega(e);
    const t = (await db.getEntrega(e.entregaId))!.tickets[0].id;
    await db.cerrarCaja(c.caja.id);
    const pedirAnular = (cajaId?: string) =>
      anular.POST(pedir({ ticketIds: [t], devolverPlata: true, cajaId }), { params: { id: e.entregaId } });
    expect((await pedirAnular()).status).toBe(400);
    expect((await pedirAnular(c.caja.id)).status).toBe(400);
    const otra = await db.abrirCaja({ eventoId: LOZA, nombre: "JEFE", uso: "ambas" });
    if ("error" in otra) throw new Error(otra.error);
    expect(await (await pedirAnular(otra.caja.id)).json()).toEqual({ anuladas: 1, monto: 5000 });
  });

  it("lo de oficina no se anula desde Compras (no se sabría de qué caja restar)", async () => {
    const { firmarSesion: firmar } = await import("@/lib/auth/session");
    const db = await import("@/lib/db");
    const ruta = await import("@/app/api/admin/ordenes/[id]/anular/route");
    galletas.set("pq_auth", firmar("admin", 0));
    const c = await db.abrirCaja({ eventoId: LOZA, nombre: "MAXI", uso: "ambas" });
    if ("error" in c) throw new Error(c.error);
    const id = uuid();
    await db.emitirEntrega({ entregaId: id, cajaId: c.caja.id, origen: "contrato", nombre: "ANA", lineas: [{ tipo: "Bonificada", estilo: "custom", cantidad: 1, desde: 1, precio: 5000 }] });
    const e = (await db.getEntrega(id))!;
    const res = await ruta.POST(pedir({ ticketIds: [e.tickets[0].id], motivo: "x", devolverPlata: true }), { params: { id: e.ordenes[0].id } });
    expect(res.status).toBe(400);
    expect((await db.getEntrega(id))!.tickets[0].cancelado).toBe(false);
  });
});
