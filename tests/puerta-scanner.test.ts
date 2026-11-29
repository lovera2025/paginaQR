import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approveOrden, buscarEntradasPuerta, createOrdenPendiente, verifyTicket } from "@/lib/db";
import {
  codigoDelQr,
  criterioBusqueda,
  elegirFiesta,
  esMarcaDeEsteIntento,
  haceCuanto,
  ordenarParaSelector,
} from "@/lib/puerta";
import type { VerifyResult } from "@/types";

// Fechas reales de diciembre (22:00 de Argentina).
const f = (id: string, dia: string) => ({ id, fecha: `2026-12-${dia}T22:00:00-03:00` });
const FIESTAS = [
  f("pinaroli", "04"),
  f("la-rotonda", "06"),
  f("guemes", "07"),
  f("gregoria", "12"),
  f("buena-vista", "12"),
  f("torrent", "18"),
];
const t = (iso: string) => new Date(iso).getTime();

describe("el scanner abre en la fiesta correcta", () => {
  it("el día después ya no queda la fiesta de ayer (6/12 → 7/12)", () => {
    const r = elegirFiesta(FIESTAS, "la-rotonda", t("2026-12-07T19:00:00-03:00"));
    expect(r).toEqual({ id: "guemes", preguntar: [] });
  });

  it("de madrugada sigue siendo la fiesta de la noche", () => {
    expect(elegirFiesta(FIESTAS, "", t("2026-12-07T03:30:00-03:00")).id).toBe("la-rotonda");
  });

  it("a la mañana del día de la fiesta ya es 'hoy'", () => {
    expect(elegirFiesta(FIESTAS, "pinaroli", t("2026-12-07T09:00:00-03:00")).id).toBe("guemes");
  });

  it("de madrugada, con otra fiesta ese mismo día, sigue la que está en curso", () => {
    // 7/12 02:00: La Rotonda (6/12) sigue; Güemes es a la noche.
    expect(elegirFiesta(FIESTAS, "", t("2026-12-07T02:00:00-03:00"))).toEqual({ id: "la-rotonda", preguntar: [] });
  });

  it("si hoy hay dos fiestas, pregunta en cuál estás", () => {
    const r = elegirFiesta(FIESTAS, "guemes", t("2026-12-12T20:00:00-03:00"));
    expect(r.id).toBe("");
    expect(r.preguntar.map((e) => e.id)).toEqual(["gregoria", "buena-vista"]);
  });

  it("si ya eligió una de las dos de hoy, la respeta", () => {
    expect(elegirFiesta(FIESTAS, "buena-vista", t("2026-12-12T23:00:00-03:00"))).toEqual({ id: "buena-vista", preguntar: [] });
  });

  it("un día sin fiesta: la guardada si no pasó, si no la próxima", () => {
    expect(elegirFiesta(FIESTAS, "torrent", t("2026-12-02T12:00:00-03:00")).id).toBe("torrent");
    expect(elegirFiesta(FIESTAS, "pinaroli", t("2026-12-09T12:00:00-03:00")).id).toBe("gregoria");
  });

  it("el selector muestra hoy, después las próximas y al final las que pasaron", () => {
    const orden = ordenarParaSelector(FIESTAS, t("2026-12-07T20:00:00-03:00")).map((e) => e.id);
    expect(orden).toEqual(["guemes", "gregoria", "buena-vista", "torrent", "la-rotonda", "pinaroli"]);
  });
});

describe("textos y lecturas del scanner", () => {
  it("dice hace cuánto entró con la hora del servidor", () => {
    expect(haceCuanto("2026-12-05T02:00:00Z", "2026-12-05T02:00:20Z")).toBe("hace segundos");
    expect(haceCuanto("2026-12-05T02:00:00Z", "2026-12-05T02:04:30Z")).toBe("hace 4 min");
    expect(haceCuanto("2026-12-05T02:00:00Z", "2026-12-05T03:20:00Z")).toBe("hace 1 h 20 min");
  });

  it("si el primer intento se cortó y el reintento dice 'ya ingresó' de recién, era este mismo ingreso", () => {
    const usada = (usadoAt: string, ahora: string): VerifyResult => ({
      status: "usada",
      message: "",
      ahora,
      ticket: { usadoAt } as VerifyResult["ticket"],
    });
    // Marcada hace 6 s y el escaneo empezó hace 8 s: es la de este intento.
    expect(esMarcaDeEsteIntento(usada("2026-12-05T02:00:00Z", "2026-12-05T02:00:06Z"), 8000)).toBe(true);
    // Marcada hace 3 minutos: entró antes, es amarillo de verdad.
    expect(esMarcaDeEsteIntento(usada("2026-12-05T02:00:00Z", "2026-12-05T02:03:00Z"), 8000)).toBe(false);
  });

  it("lee el id aunque el QR traiga espacios o mayúsculas", () => {
    expect(codigoDelQr("  0E2B8C1A-1111-4111-8111-111111111111 \n")).toBe("0e2b8c1a-1111-4111-8111-111111111111");
    expect(codigoDelQr("cualquier cosa")).toBe("cualquier cosa");
  });

  it("decide si busca por DNI o por nombre", () => {
    expect(criterioBusqueda("40.123.456")).toEqual({ tipo: "dni", dni: "40123456" });
    expect(criterioBusqueda("Lucía")).toEqual({ tipo: "nombre", texto: "lucia" });
    expect(criterioBusqueda("12")).toBeNull();
    expect(criterioBusqueda("lu")).toBeNull();
  });
});

describe("buscar por DNI o nombre en la puerta", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-20T12:00:00-03:00"));
  });
  afterEach(() => vi.useRealTimers());

  async function compra(eventoId: string, nombre: string, dni: string, cantidad = 1, pagar = true) {
    const r = await createOrdenPendiente({
      eventoId,
      tipoEntradaId: `${eventoId}-anticipada`,
      compradorNombre: nombre,
      compradorEmail: "x@example.com",
      compradorDni: dni,
      cantidad,
    });
    if ("error" in r) throw new Error(r.error);
    if (!pagar) return [];
    const ok = await approveOrden(r.orden.id);
    if ("error" in ok) throw new Error(ok.error);
    return ok.tickets;
  }

  it("encuentra por DNI o por nombre sin tildes, solo pagadas y solo de esa fiesta", async () => {
    await compra("rec-pinaroli", "Lucía Fernández", "40123456", 2);
    await compra("rec-pinaroli", "Lucía Fernández", "40123456", 1, false); // sin pagar: no aparece
    await compra("rec-la-rotonda", "Lucía Fernández", "40123456", 1); // otra fiesta: no aparece
    await compra("rec-pinaroli", "Juan Pérez", "30111222", 1);

    const porDni = await buscarEntradasPuerta("rec-pinaroli", "40.123.456");
    expect(porDni).toHaveLength(2);
    expect(porDni.every((e) => e.compradorNombre === "Lucía Fernández")).toBe(true);

    const porNombre = await buscarEntradasPuerta("rec-pinaroli", "fernandez lucia");
    expect(porNombre.map((e) => e.numeroEntrada)).toEqual([1, 2]);
    expect(await buscarEntradasPuerta("rec-pinaroli", "perez")).toHaveLength(1);
    expect(await buscarEntradasPuerta("rec-pinaroli", "ab")).toEqual([]);
  });

  it("marcar ingreso desde la búsqueda: verde una vez y después figura 'ingresó'", async () => {
    const [entrada] = await compra("rec-pinaroli", "Ana Gómez", "35000111");
    expect((await verifyTicket(entrada.id, "rec-pinaroli", { manual: true })).status).toBe("valido");
    expect((await verifyTicket(entrada.id, "rec-pinaroli", { manual: true })).status).toBe("usada");
    const [r] = await buscarEntradasPuerta("rec-pinaroli", "35000111");
    expect(r.usado).toBe(true);
    expect(r.usadoAt).toBeTruthy();
  });
});
