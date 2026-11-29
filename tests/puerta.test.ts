import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anularTickets, approveOrden, createOrdenPendiente, getActivity, verifyTicket } from "@/lib/db";
import { getAppPins, PinsNoDisponibles } from "@/lib/auth/pins";
import { debeRenovarse, firmarSesion, leerSesion, SESION_PUERTA_MS, SESSION_MS } from "@/lib/auth/session";

// La base de prueba trae las 9 fiestas (en memoria, nunca la real).
const FIESTA = "rec-pinaroli";
const OTRA = "rec-la-rotonda";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T12:00:00-03:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function entradasPagas(cantidad: number, eventoId = FIESTA, tipo = "anticipada") {
  const r = await createOrdenPendiente({
    eventoId,
    tipoEntradaId: `${eventoId}-${tipo}`,
    compradorNombre: "Lucía Prueba",
    compradorEmail: "lucia@example.com",
    cantidad,
  });
  if ("error" in r) throw new Error(r.error);
  const ok = await approveOrden(r.orden.id);
  if ("error" in ok) throw new Error(ok.error);
  return { orden: ok.orden, tickets: ok.tickets };
}

describe("puerta: cada caso da su pantalla", () => {
  it("verde la primera vez, amarillo después (nunca vuelve a dar verde)", async () => {
    const { tickets } = await entradasPagas(2);
    const primera = await verifyTicket(tickets[0].id, FIESTA);
    expect(primera.status).toBe("valido");
    expect(primera.ticket?.numeroEntrada).toBe(tickets[0].numeroEntrada);
    expect(primera.ticket?.totalEntradas).toBe(2);
    expect(primera.eventoLugar).toBeTruthy();
    expect(primera.ahora).toBeTruthy();

    vi.setSystemTime(new Date("2026-11-20T12:05:00-03:00"));
    for (let i = 0; i < 3; i++) {
      const otra = await verifyTicket(tickets[0].id, FIESTA);
      expect(otra.status).toBe("usada");
      expect(otra.ticket?.usadoAt).toBe(primera.ticket?.usadoAt);
      // Con la hora del servidor el scanner puede decir "hace 5 min".
      expect(new Date(otra.ahora!).getTime() - new Date(otra.ticket!.usadoAt!).getTime()).toBe(5 * 60 * 1000);
    }
    // La otra entrada de la misma compra sigue sirviendo.
    expect((await verifyTicket(tickets[1].id, FIESTA)).status).toBe("valido");
  });

  it("de otra fiesta: naranja con nombre, fecha y predio, y NO se gasta", async () => {
    const { tickets } = await entradasPagas(1, OTRA);
    const r = await verifyTicket(tickets[0].id, FIESTA);
    expect(r.status).toBe("otro_evento");
    expect(r.eventoNombre).toMatch(/Rotonda/);
    expect(r.eventoFecha).toBeTruthy();
    expect(r.eventoLugar).toBeTruthy();
    expect(r.ticket?.usado).toBe(false);
    // Escaneada de nuevo en la fiesta equivocada sigue naranja, y en la suya entra.
    expect((await verifyTicket(tickets[0].id, FIESTA)).status).toBe("otro_evento");
    expect((await verifyTicket(tickets[0].id, OTRA)).status).toBe("valido");
  });

  it("anulada: rojo, aunque se escanee varias veces", async () => {
    const { orden, tickets } = await entradasPagas(1);
    const a = await anularTickets({ ordenId: orden.id, ticketIds: [tickets[0].id], motivo: "Pidió anular", devolverPlata: true });
    if ("error" in a) throw new Error(a.error);
    expect((await verifyTicket(tickets[0].id, FIESTA)).status).toBe("cancelada");
    expect((await verifyTicket(tickets[0].id, FIESTA)).status).toBe("cancelada");
  });

  it("QR que no es de ninguna entrada: gris", async () => {
    expect((await verifyTicket("https://instagram.com/algo", FIESTA)).status).toBe("invalido");
    expect((await verifyTicket("00000000-0000-4000-8000-000000000000", FIESTA)).status).toBe("invalido");
  });

  it("compra de prueba: avisa ENTRADA DE PRUEBA", async () => {
    const { tickets } = await entradasPagas(1);
    expect((await verifyTicket(tickets[0].id, FIESTA)).prueba).toBe(true);
  });

  it("el ingreso a mano (búsqueda por DNI) queda como 'Ingreso manual' en Actividad", async () => {
    const { tickets } = await entradasPagas(1);
    expect((await verifyTicket(tickets[0].id, FIESTA, { manual: true })).status).toBe("valido");
    const act = await getActivity();
    expect(act.some((a) => a.mensaje.startsWith("Ingreso manual pinaroli"))).toBe(true);
  });
});

// ─── Con Supabase (simulado: nunca la base real) ────────────────────────────

type Respuesta = { status?: number; body: unknown };
type Ruteo = (metodo: string, url: URL, body: unknown) => Respuesta | undefined;

function supabaseFalso(ruteo: Ruteo) {
  process.env.SUPABASE_URL = "https://falso.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-falsa";
  const fetchFalso = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const metodo = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const r = ruteo(metodo, url, body);
    if (!r) return new Response(JSON.stringify({ message: `sin ruta ${metodo} ${url.pathname}` }), { status: 500 });
    return new Response(JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchFalso);
  // Node 20 (la compu) no trae WebSocket y supabase-js lo pide al crearse; Vercel usa Node 24.
  if (typeof globalThis.WebSocket === "undefined") vi.stubGlobal("WebSocket", class {});
  return fetchFalso;
}

const TICKET_ID = "11111111-1111-4111-8111-111111111111";
const fila = (over: Record<string, unknown> = {}) => ({
  id: TICKET_ID,
  orden_id: "22222222-2222-4222-8222-222222222222",
  evento_id: FIESTA,
  tipo_entrada_id: null,
  tipo_nombre: "VIP",
  estilo: "vip",
  comprador_nombre: "Ana",
  comprador_email: "ana@test.com",
  numero_entrada: 1,
  total_entradas: 2,
  usado: true,
  cancelado: false,
  usado_at: "2026-12-05T02:10:00+00:00",
  cancelado_at: null,
  motivo_cancelacion: null,
  reembolsado: false,
  created_at: "2026-11-20T00:00:00+00:00",
  ...over,
});

describe("puerta con la base (simulada)", () => {
  afterEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.unstubAllGlobals();
  });

  it("valida en un solo viaje a la base y trae fiesta, predio y modo de prueba", async () => {
    const f = supabaseFalso((m, url, body) => {
      if (m === "POST" && url.pathname.endsWith("/rpc/verificar_entrada")) {
        expect(body).toEqual({ p_ticket: TICKET_ID, p_evento: FIESTA, p_manual: false });
        return {
          body: {
            status: "valido",
            ticket: fila(),
            evento_nombre: "Pinaroli",
            evento_fecha: "2026-12-05T01:00:00+00:00",
            evento_lugar: "Predio Costa Surubí",
            modo_pago: "sandbox",
            ahora: "2026-12-05T02:10:00+00:00",
          },
        };
      }
    });
    const r = await verifyTicket(TICKET_ID, FIESTA);
    expect(r.status).toBe("valido");
    expect(r.ticket?.tipoNombre).toBe("VIP");
    expect(r.eventoLugar).toBe("Predio Costa Surubí");
    expect(r.prueba).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("si la base falla, tira error (la puerta dice 'Sin señal'), nunca 'QR no reconocido'", async () => {
    supabaseFalso((m, url) => {
      if (url.pathname.endsWith("/rpc/verificar_entrada")) return { status: 503, body: { message: "upstream timeout" } };
    });
    await expect(verifyTicket(TICKET_ID, FIESTA)).rejects.toThrow();
  });

  it("sin la función instalada usa el camino viejo, y un corte ahí también es error", async () => {
    let lecturaFalla = false;
    supabaseFalso((m, url) => {
      const p = url.pathname;
      if (p.endsWith("/rpc/verificar_entrada"))
        return { status: 404, body: { code: "PGRST202", message: "Could not find the function public.verificar_entrada" } };
      if (p.endsWith("/tickets") && m === "GET")
        return lecturaFalla ? { status: 500, body: { message: "timeout" } } : { body: [fila({ usado: false, usado_at: null })] };
      if (p.endsWith("/eventos")) return { body: [{ id: FIESTA, slug: "pinaroli", nombre: "Pinaroli", fecha: "2026-12-05T01:00:00+00:00", lugar: "Predio Costa Surubí" }] };
      if (p.endsWith("/ordenes")) return { body: [{ modo_pago: "produccion" }] };
      if (p.endsWith("/tickets") && m === "PATCH") return { body: [fila({ usado: true })] };
      if (p.endsWith("/activity_log")) return { status: 201, body: [] };
    });
    const r = await verifyTicket(TICKET_ID, FIESTA);
    expect(r.status).toBe("valido");
    expect(r.eventoLugar).toBe("Predio Costa Surubí");

    lecturaFalla = true;
    await expect(verifyTicket(TICKET_ID, FIESTA)).rejects.toThrow();
  });

  it("búsqueda por DNI y por nombre (sin tildes) contra la base, y un corte es error", async () => {
    let falla = false;
    supabaseFalso((m, url) => {
      const p = url.pathname;
      if (p.endsWith("/ordenes")) {
        if (falla) return { status: 500, body: { message: "timeout" } };
        expect(url.searchParams.get("evento_id")).toBe(`eq.${FIESTA}`);
        expect(url.searchParams.get("estado")).toBe("eq.aprobado");
        const dni = url.searchParams.get("comprador_dni");
        const filas = [
          { id: "o-1", comprador_nombre: "Lucía Fernández", comprador_dni: "40123456" },
          { id: "o-2", comprador_nombre: "Juan Pérez", comprador_dni: null },
        ];
        return { body: dni ? filas.filter((o) => `eq.${o.comprador_dni}` === dni) : filas };
      }
      if (p.endsWith("/tickets")) {
        const ids = url.searchParams.get("orden_id") ?? "";
        const filas = [
          fila({ id: "t-1", orden_id: "o-1", comprador_nombre: "Lucía Fernández", numero_entrada: 2, usado: false, usado_at: null }),
          fila({ id: "t-2", orden_id: "o-1", comprador_nombre: "Lucía Fernández", numero_entrada: 1 }),
          fila({ id: "t-3", orden_id: "o-2", comprador_nombre: "Juan Pérez", numero_entrada: 1, total_entradas: 1 }),
        ];
        return { body: filas.filter((t) => ids.includes(t.orden_id)) };
      }
    });
    const { buscarEntradasPuerta } = await import("@/lib/db");
    const porDni = await buscarEntradasPuerta(FIESTA, "40.123.456");
    expect(porDni.map((e) => [e.numeroEntrada, e.usado, e.compradorDni])).toEqual([
      [1, true, "40123456"],
      [2, false, "40123456"],
    ]);
    expect((await buscarEntradasPuerta(FIESTA, "perez juan")).map((e) => e.id)).toEqual(["t-3"]);
    falla = true;
    await expect(buscarEntradasPuerta(FIESTA, "lucia")).rejects.toThrow();
  });

  it("los PIN se recuerdan: un corte de la base no da por vencidas las sesiones", async () => {
    let falla = false;
    const f = supabaseFalso((m, url) => {
      if (url.pathname.endsWith("/app_pins")) {
        return falla ? { status: 500, body: { message: "timeout" } } : { body: [{ admin_pin: "918273", scanner_pin: "564738", pin_revision: 3 }] };
      }
    });
    expect((await getAppPins()).pinRevision).toBe(3);
    // Dentro del minuto no vuelve a preguntar.
    await getAppPins();
    expect(f).toHaveBeenCalledTimes(1);

    falla = true;
    vi.setSystemTime(new Date("2026-11-20T12:05:00-03:00"));
    // Base caída: sigue valiendo la última lectura buena (antes caía a revisión 0 y sacaba a todos).
    expect((await getAppPins()).pinRevision).toBe(3);

    globalThis.__pinsCache = undefined;
    await expect(getAppPins()).rejects.toBeInstanceOf(PinsNoDisponibles);
  });
});

describe("sesiones", () => {
  it("la del organizador dura 12 h y se renueva sola mientras se usa", () => {
    const ahora = Date.now();
    const recien = leerSesion(firmarSesion("admin", 1, ahora), ahora)!;
    expect(debeRenovarse(recien, ahora)).toBe(false);
    expect(debeRenovarse(recien, ahora + 5 * 3600 * 1000)).toBe(true);
    expect(leerSesion(firmarSesion("admin", 1, ahora), ahora + SESSION_MS + 1)).toBeNull();
  });

  it("la de la puerta dura 30 días: pone el PIN una vez y le sirve para todas las fiestas", () => {
    const ahora = Date.now();
    const v = firmarSesion("scanner", 1, ahora);
    expect(leerSesion(v, ahora + 20 * 24 * 3600 * 1000)).not.toBeNull();
    expect(leerSesion(v, ahora + SESION_PUERTA_MS + 1)).toBeNull();
    expect(debeRenovarse(leerSesion(v, ahora)!, ahora + 5 * 3600 * 1000)).toBe(true);
  });
});
