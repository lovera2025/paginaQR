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
    getStore().pausa = { activa: true, mensaje: "" };
    const res = await comprar();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("Página no disponible. Hasta próximo aviso.");
    expect(getStore().ordenes).toHaveLength(0);

    getStore().pausa.activa = false;
    expect((await comprar()).status).toBe(200);
    expect(getStore().ordenes).toHaveLength(1);
  });

  it("si se cargó otro texto, es el que se muestra", async () => {
    getStore().pausa = { activa: true, mensaje: "  Volvemos en marzo.  " };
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
    getStore().pausa = { activa: true, mensaje: "" };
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
        }),
      })
    );
    expect(res.status).toBe(200);
    expect((await getBranding()).tagline).toBe("Nueva frase");
    expect((await getPausa()).activa).toBe(true);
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
    expect(await getPausa()).toEqual({ activa: true, mensaje: "" });
    responde([{ pagina_pausada: false, pausa_mensaje: "x" }]);
    expect(await getPausa()).toEqual({ activa: false, mensaje: "x" });
  });

  it("si faltan las columnas, la página queda abierta en vez de romperse", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    responde({ code: "42703", message: "column app_branding.pagina_pausada does not exist" }, 400);
    expect(await getPausa()).toEqual({ activa: false, mensaje: "" });
  });
});
