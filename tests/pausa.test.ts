import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as checkout } from "@/app/api/checkout/route";
import { getBranding, getPausa } from "@/lib/db";
import { getStore } from "@/lib/mock/db";

const COMPRA = {
  eventoId: "rec-pinaroli",
  tipoEntradaId: "rec-pinaroli-anticipada",
  cantidad: 1,
  compradorNombre: "Ana Test",
  compradorEmail: "ana@example.com",
  compradorDni: "40.123.456",
  compradorNacimiento: { dia: "15", mes: "3", anio: "2008" },
};

const comprar = () =>
  checkout(
    new Request("http://local/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify(COMPRA),
    })
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T12:00:00-03:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("pausa de toda la página", () => {
  it("de entrada está abierta y se puede comprar", async () => {
    expect((await getPausa()).activa).toBe(false);
    expect((await comprar()).status).toBe(200);
  });

  it("pausada no crea ninguna compra; al reactivarla se vuelve a comprar", async () => {
    getStore().pausa = { activa: true, mensaje: "", panelCerrado: false };
    const res = await comprar();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Página no disponible. Hasta próximo aviso.");
    expect(getStore().ordenes).toHaveLength(0);

    getStore().pausa.activa = false;
    expect((await comprar()).status).toBe(200);
    expect(getStore().ordenes).toHaveLength(1);
  });

  it("si se cargó otro texto, es el que se muestra", async () => {
    getStore().pausa = { activa: true, mensaje: "  Volvemos en marzo.  ", panelCerrado: false };
    expect((await (await comprar()).json()).error).toBe("Página no disponible. Volvemos en marzo.");
  });
});

describe("nadie la reactiva desde el panel", () => {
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

  it("ni con la sesión del organizador, mandando la pausa al guardar Marca", async () => {
    getStore().pausa = { activa: true, mensaje: "", panelCerrado: false };
    const { firmarSesion } = await import("@/lib/auth/session");
    const { PUT } = await import("@/app/api/admin/branding/route");
    galletas.set("pq_auth", firmarSesion("admin", 0));
    const res = await PUT(
      new Request("http://local/api/admin/branding", {
        method: "PUT",
        body: JSON.stringify({
          tagline: "Nueva frase",
          activa: false,
          pausa: { activa: false },
          paginaPausada: false,
          pagina_pausada: false,
          panelCerrado: false,
          panel_cerrado: false,
        }),
      })
    );
    expect(res.status).toBe(200);
    expect((await getBranding()).tagline).toBe("Nueva frase");
    expect((await getPausa()).activa).toBe(true);
  });
});

describe("panel cerrado: no entra nadie", () => {
  const PINES = { admin: "918273", scanner: "564738" };
  const galletas = new Map<string, string>();
  beforeEach(() => {
    process.env.ADMIN_PIN = PINES.admin;
    process.env.SCANNER_PIN = PINES.scanner;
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
    delete process.env.ADMIN_PIN;
    delete process.env.SCANNER_PIN;
    vi.doUnmock("next/headers");
    vi.resetModules();
  });

  const entrar = async (pin: string) => {
    const { POST } = await import("@/app/api/auth/pin/route");
    return POST(new Request("http://local/api/auth/pin", { method: "POST", body: JSON.stringify({ pin }) }));
  };

  it("ni con el PIN correcto, y contesta lo mismo que con uno equivocado", async () => {
    getStore().pausa = { activa: true, mensaje: "", panelCerrado: true };
    for (const pin of [PINES.admin, PINES.scanner, "000000"]) {
      const res = await entrar(pin);
      expect(res.status).toBe(503);
      expect((await res.json()).error).toBe("Página no disponible.");
      expect(galletas.size).toBe(0);
    }
  });

  it("corta las sesiones que ya estaban abiertas, y al abrirlo se vuelve a entrar con el PIN", async () => {
    const { firmarSesion } = await import("@/lib/auth/session");
    const { requireAuth } = await import("@/lib/auth/cookies");
    const { GET: chequear } = await import("@/app/api/auth/check/route");
    const { GET: compras } = await import("@/app/api/admin/ordenes/route");
    const { GET: oficina } = await import("@/app/api/oficina/estado/route");
    const pedir = () => new Request("http://local/api?evento=rec-pinaroli");

    galletas.set("pq_auth", firmarSesion("admin", 0));
    expect(await requireAuth("admin")).toBe(true);
    expect((await compras(pedir())).status).toBe(200);

    getStore().pausa = { activa: true, mensaje: "", panelCerrado: true };
    for (const rol of ["admin", "scanner", "oficina"] as const) {
      galletas.set("pq_auth", firmarSesion(rol, 0));
      expect(await requireAuth(rol)).toBe(false);
    }
    galletas.set("pq_auth", firmarSesion("admin", 0));
    expect((await compras(pedir())).status).toBe(401);
    expect((await oficina(pedir())).status).toBe(401);
    expect(await (await chequear()).json()).toEqual({ role: null, stale: false });
    expect(galletas.has("pq_auth")).toBe(false);

    getStore().pausa.panelCerrado = false; // la página sigue pausada para el público
    expect((await entrar(PINES.admin)).status).toBe(200);
    expect(await requireAuth("admin")).toBe(true);
    expect((await comprar()).status).toBe(503);
  });

  it("solo vale con la página pausada: al reactivarla, el panel se abre solo", async () => {
    getStore().pausa = { activa: false, mensaje: "", panelCerrado: true };
    expect((await entrar(PINES.admin)).status).toBe(200);
  });
});

describe("lectura desde la base real (simulada)", () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = "http://base.local";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "clave";
    vi.stubGlobal("WebSocket", class {});
  });
  afterEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const responde = (cuerpo: unknown, status = 200) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }))
    );

  it("lee la columna", async () => {
    responde([{ pagina_pausada: true, pausa_mensaje: "" }]);
    expect(await getPausa()).toEqual({ activa: true, mensaje: "", panelCerrado: false });
    responde([{ pagina_pausada: false, pausa_mensaje: "x" }]);
    expect(await getPausa()).toEqual({ activa: false, mensaje: "x", panelCerrado: false });
  });

  it("panel: al abrirlo se nota en el momento, y un corte de la base no lo abre", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { panelCerrado } = await import("@/lib/auth/panel");
    // Sin saber cómo estaba, un corte no deja pasar.
    responde({ message: "error" }, 500);
    await expect(panelCerrado()).rejects.toThrow();

    responde([{ pagina_pausada: true, panel_cerrado: true }]);
    expect(await panelCerrado()).toBe(true);
    responde({ message: "error" }, 500);
    expect(await panelCerrado()).toBe(true);
    responde([{ pagina_pausada: true, panel_cerrado: false }]);
    expect(await panelCerrado()).toBe(false);

    // Abierto: se pregunta cada 15 s, para no demorar la puerta.
    responde([{ pagina_pausada: true, panel_cerrado: true }]);
    expect(await panelCerrado()).toBe(false);
    vi.setSystemTime(new Date(Date.now() + 16_000));
    expect(await panelCerrado()).toBe(true);
  });

  it("si falta la columna del panel, la pausa anda igual", async () => {
    responde([{ pagina_pausada: true, pausa_mensaje: "" }]);
    expect(await getPausa()).toEqual({ activa: true, mensaje: "", panelCerrado: false });
  });

  it("si faltan las columnas, la página queda abierta en vez de romperse", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    responde({ code: "42703", message: "column app_branding.pagina_pausada does not exist" }, 400);
    expect(await getPausa()).toEqual({ activa: false, mensaje: "", panelCerrado: false });
  });
});
