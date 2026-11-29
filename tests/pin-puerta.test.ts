import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeAppPins, changeScannerPin, getAppPins, revisionDelRol } from "@/lib/auth/pins";

const ORGANIZADOR = "918273";
const PUERTA = "564738";

describe("cambiar solo el PIN de puerta (base en memoria)", () => {
  beforeEach(() => {
    process.env.ADMIN_PIN = ORGANIZADOR;
    process.env.SCANNER_PIN = PUERTA;
  });
  afterEach(() => {
    delete process.env.ADMIN_PIN;
    delete process.env.SCANNER_PIN;
  });

  it("cierra las sesiones de la puerta y deja adentro al organizador", async () => {
    const antes = { ...(await getAppPins()) };
    const r = await changeScannerPin({ pinActual: ORGANIZADOR, pinScannerNuevo: "777888" });
    expect(r).toEqual({ ok: true });
    const despues = await getAppPins();
    expect(despues.scannerPin).toBe("777888");
    expect(despues.adminPin).toBe(ORGANIZADOR);
    // Sesión de puerta vieja: no vale más. Sesión del organizador: sigue.
    expect(revisionDelRol("scanner", despues)).not.toBe(revisionDelRol("scanner", antes));
    expect(revisionDelRol("admin", despues)).toBe(revisionDelRol("admin", antes));
  });

  it("pide el PIN del organizador y un PIN nuevo válido", async () => {
    expect(await changeScannerPin({ pinActual: "000000", pinScannerNuevo: "777888" })).toEqual({
      error: "Tu PIN de organizador no es correcto",
    });
    expect("error" in (await changeScannerPin({ pinActual: ORGANIZADOR, pinScannerNuevo: "123" }))).toBe(true);
    expect("error" in (await changeScannerPin({ pinActual: ORGANIZADOR, pinScannerNuevo: ORGANIZADOR }))).toBe(true);
    expect("error" in (await changeScannerPin({ pinActual: ORGANIZADOR, pinScannerNuevo: PUERTA }))).toBe(true);
    expect((await getAppPins()).scannerPin).toBe(PUERTA);
  });

  it("cambiar los dos PIN cierra todas las sesiones", async () => {
    const antes = { ...(await getAppPins()) };
    const r = await changeAppPins({ pinActual: ORGANIZADOR, pinAdminNuevo: "121212", pinScannerNuevo: "343434" });
    expect("ok" in r).toBe(true);
    const despues = await getAppPins();
    expect(revisionDelRol("admin", despues)).not.toBe(revisionDelRol("admin", antes));
    expect(revisionDelRol("scanner", despues)).not.toBe(revisionDelRol("scanner", antes));
  });
});

describe("PIN de puerta con la base (simulada)", () => {
  afterEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.unstubAllGlobals();
  });

  function baseFalsa(fila: Record<string, unknown>) {
    process.env.SUPABASE_URL = "https://falso.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-falsa";
    if (typeof globalThis.WebSocket === "undefined") vi.stubGlobal("WebSocket", class {});
    const pedidos: { metodo: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const metodo = (init?.method ?? "GET").toUpperCase();
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        pedidos.push({ metodo, body });
        if (metodo === "PATCH") Object.assign(fila, body);
        return new Response(JSON.stringify(metodo === "GET" ? [fila] : []), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );
    return pedidos;
  }

  it("sin la columna nueva (antes de la migración) la puerta usa la misma revisión que antes", async () => {
    baseFalsa({ id: "default", admin_pin: ORGANIZADOR, scanner_pin: PUERTA, pin_revision: 4 });
    const pins = await getAppPins();
    expect(pins.pinRevision).toBe(4);
    expect(pins.scannerRevision).toBe(4);
  });

  it("cambiar el PIN de puerta solo toca el PIN y la revisión de la puerta", async () => {
    const pedidos = baseFalsa({
      id: "default",
      admin_pin: ORGANIZADOR,
      scanner_pin: PUERTA,
      pin_revision: 2,
      scanner_revision: 2,
    });
    expect(await changeScannerPin({ pinActual: ORGANIZADOR, pinScannerNuevo: "777888" })).toEqual({ ok: true });
    const patch = pedidos.find((p) => p.metodo === "PATCH")!.body as Record<string, unknown>;
    expect(patch.scanner_pin).toBe("777888");
    expect(patch.scanner_revision).toBe(3);
    expect(patch).not.toHaveProperty("pin_revision");
    expect(patch).not.toHaveProperty("admin_pin");
    const pins = await getAppPins();
    expect(pins.scannerRevision).toBe(3);
    expect(pins.pinRevision).toBe(2);
  });
});
