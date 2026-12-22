"use client";

import { useMemo, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import {
  cajaPermite,
  detalleEntrega,
  diaAr,
  MAX_POR_TIPO,
  ENTRADAS_CONTRATO,
  numeroTalonario,
  repartoContrato,
  TIPOS_OFICINA,
  type ClaveOficina,
  type ConflictoTalonario,
  type EntregaOficina,
  type OrigenOficina,
} from "@/lib/entradas/oficina";
import { sinTildes } from "@/lib/puerta";
import { diaCorto, formatPrecio, horaCorta } from "@/lib/utils";
import type { Caja } from "@/types";

interface Linea {
  cantidad: number;
  /** null = el sugerido (sigue a las otras cajas); texto = lo que escribió quien atiende. */
  desde: string | null;
  cobra: boolean;
  precio: string;
}

type Lineas = Record<ClaveOficina, Linea>;

function lineasNuevas(origen: OrigenOficina): Lineas {
  const l = {} as Lineas;
  for (const t of TIPOS_OFICINA) {
    l[t.clave] = {
      cantidad: origen === "mostrador" && t.clave === "anticipada" ? 1 : 0,
      desde: null,
      cobra: !t.sinCargo,
      precio: String(t.precio),
    };
  }
  return l;
}

const soloNumeros = (s: string) => s.replace(/\D/g, "").slice(0, 7);

export function Generar({
  caja,
  siguientes,
  entregas,
  origenInicial,
  onOrigen,
  onGenerada,
}: {
  caja: Caja;
  siguientes: Record<string, number>;
  entregas: EntregaOficina[];
  /** Lo último que se hizo en esta caja: después de una venta sigue en ventas. */
  origenInicial: OrigenOficina;
  onOrigen: (o: OrigenOficina) => void;
  onGenerada: (e: EntregaOficina, repetida: boolean) => void;
}) {
  const [origen, setOrigen] = useState<OrigenOficina>(
    cajaPermite(caja.uso, origenInicial) ? origenInicial : origenInicial === "contrato" ? "mostrador" : "contrato"
  );
  const [nombre, setNombre] = useState("");
  const [lineas, setLineas] = useState<Lineas>(() => lineasNuevas(origen));
  // Mismo código en cada intento: si se corta la conexión y se reintenta, no se duplica.
  const [entregaId, setEntregaId] = useState(() => uuidv4());
  const [error, setError] = useState("");
  const [generando, setGenerando] = useState(false);

  const tipos = TIPOS_OFICINA.filter((t) => origen === "contrato" || t.clave === "anticipada");

  /** Números en uso por tipo → a quién se le dieron (incluye lo que acaban de hacer las otras cajas). */
  const enUso = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entregas)
      for (const g of e.grupos) for (const t of g.tickets) if (!t.cancelado) m.set(`${g.tipo}:${t.talonario}`, e.nombre);
    return m;
  }, [entregas]);

  const yaEntregado = useMemo(() => {
    const buscado = sinTildes(nombre);
    if (origen !== "contrato" || buscado.length < 4) return [];
    const palabras = buscado.split(" ");
    return entregas
      .filter((e) => e.origen === "contrato" && detalleEntrega(e) !== "")
      .filter((e) => {
        const suyo = sinTildes(e.nombre).split(" ");
        return palabras.every((p) => suyo.some((s) => s.startsWith(p)));
      })
      .slice(0, 3);
  }, [entregas, nombre, origen]);

  function cambiar(clave: ClaveOficina, cambio: Partial<Linea>) {
    setError("");
    setLineas((l) => ({ ...l, [clave]: { ...l[clave], ...cambio } }));
  }

  const calculadas = tipos.map((tipo) => {
    const l = lineas[tipo.clave];
    const desde = l.desde ?? (siguientes[tipo.nombre] ? String(siguientes[tipo.nombre]) : "");
    const n = Number(desde);
    let choque: ConflictoTalonario | null = null;
    if (n > 0) {
      for (let i = n; i < n + l.cantidad && !choque; i++) {
        const de = enUso.get(`${tipo.nombre}:${i}`);
        if (de) choque = { tipo: tipo.nombre, numero: i, nombre: de, siguiente: siguientes[tipo.nombre] ?? null };
      }
    }
    const precio = l.cobra ? Number(l.precio || 0) : 0;
    return { tipo, l, desde, n, choque, precio, subtotal: precio * l.cantidad };
  });
  const elegidas = calculadas.filter((c) => c.l.cantidad > 0);
  const total = elegidas.reduce((s, c) => s + c.subtotal, 0);

  /** Carga las 8 del contrato, sin cargo. Lo demás (mesa adicional, números) queda como estaba. */
  function cargarContrato(acompanantes: number) {
    setError("");
    const reparto = repartoContrato(acompanantes);
    setLineas((l) => {
      const nuevas = { ...l };
      for (const [clave, cantidad] of Object.entries(reparto) as [ClaveOficina, number][]) {
        nuevas[clave] = { ...l[clave], cantidad, cobra: false };
      }
      return nuevas;
    });
  }
  const contratoElegido = [1, 2].find((n) =>
    (Object.entries(repartoContrato(n)) as [ClaveOficina, number][]).every(([clave, cantidad]) => lineas[clave].cantidad === cantidad)
  );

  function limpiar(nuevoOrigen = origen) {
    setNombre("");
    setLineas(lineasNuevas(nuevoOrigen));
    setEntregaId(uuidv4());
    setError("");
  }

  async function generar(e: React.FormEvent) {
    e.preventDefault();
    if (generando) return;
    const choque = elegidas.find((c) => c.choque)?.choque;
    if (choque) {
      setError(`El ${numeroTalonario(choque.numero)} de ${choque.tipo} ya se le dio a ${choque.nombre}. Cambiá el número.`);
      return;
    }
    setGenerando(true);
    setError("");
    try {
      const res = await fetch("/api/oficina/entregas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entregaId,
          cajaId: caja.id,
          origen,
          nombre,
          lineas: elegidas.map((c) => ({ clave: c.tipo.clave, cantidad: c.l.cantidad, desde: c.desde, precio: c.l.cobra ? c.l.precio : 0 })),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? "No se pudo generar. Probá de nuevo.");
        return;
      }
      limpiar();
      onGenerada(d.entrega as EntregaOficina, d.nueva === false);
    } catch {
      setError("Se cortó la conexión. Tocá de nuevo: si ya se había guardado, no se duplica.");
    } finally {
      setGenerando(false);
    }
  }

  const puedeElegir = caja.uso === "ambas";
  return (
    <form onSubmit={generar} className="flex flex-col gap-4">
      {puedeElegir && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Qué vas a hacer">
          {(
            [
              ["contrato", "Entrega a alumno", "Contrato y mesas adicionales"],
              ["mostrador", "Venta de anticipada", "A cualquiera, fuera del contrato"],
            ] as const
          ).map(([v, titulo, detalle]) => (
            <button
              key={v}
              type="button"
              aria-pressed={origen === v}
              onClick={() => {
                if (origen === v) return;
                setOrigen(v);
                onOrigen(v);
                limpiar(v);
              }}
              className={`rounded-2xl border px-4 py-3 text-left ${origen === v ? "border-oro bg-oro/15" : "border-white/15 bg-white/[0.03]"}`}
            >
              <span className="block text-[15px] font-bold">{titulo}</span>
              <span className="block text-xs text-white/65">{detalle}</span>
            </button>
          ))}
        </div>
      )}

      <div>
        <label htmlFor="of-nombre" className="mb-1.5 block text-sm text-white/75">
          {origen === "contrato" ? "Alumno (nombre, apellido o los dos)" : "Comprador"}
        </label>
        <input
          id="of-nombre"
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
            setError("");
          }}
          maxLength={80}
          autoComplete="off"
          className="campo uppercase"
        />
        {yaEntregado.length > 0 && (
          <div role="status" className="mt-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100">
            <p className="font-semibold">Fijate: ya hay entregas a ese nombre</p>
            <ul className="mt-1 text-[13px] text-amber-100/85">
              {yaEntregado.map((e) => (
                <li key={e.id}>
                  {e.nombre}, {diaAr(e.createdAt) === diaAr(new Date()) ? "hoy" : diaCorto(e.createdAt)} {horaCorta(e.createdAt)}:{" "}
                  {detalleEntrega(e)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {origen === "contrato" && (
        <fieldset>
          <legend className="mb-1.5 text-sm text-white/75">Contrato completo ({ENTRADAS_CONTRATO} entradas, sin cargo)</legend>
          <div className="grid grid-cols-2 gap-2">
            {[1, 2].map((n) => {
              const r = repartoContrato(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={contratoElegido === n}
                  onClick={() => cargarContrato(n)}
                  className={`rounded-2xl border px-4 py-3 text-left ${
                    contratoElegido === n ? "border-oro bg-oro/15" : "border-white/15 bg-white/[0.03]"
                  }`}
                >
                  <span className="block text-[15px] font-bold">
                    {n} {n === 1 ? "acompañante" : "acompañantes"}
                  </span>
                  <span className="block text-xs text-white/65">
                    1 VIP + {r.acompanante} + {r.egresado} de mesa
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {calculadas.map(({ tipo, l, desde, n, choque }) => (
        <section
          key={tipo.clave}
          aria-label={tipo.nombre}
          className="rounded-2xl border p-4"
          style={{ borderColor: l.cantidad > 0 ? tipo.color : "rgba(255,255,255,0.12)", backgroundColor: l.cantidad > 0 ? `${tipo.color}12` : undefined }}
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-lg leading-tight" style={{ color: tipo.color }}>
              {tipo.nombre}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={`Una menos de ${tipo.nombre}`}
                onClick={() => cambiar(tipo.clave, { cantidad: Math.max(0, l.cantidad - 1) })}
                className="h-11 w-11 rounded-full border border-white/20 text-xl"
              >
                −
              </button>
              <input
                aria-label={`Cantidad de ${tipo.nombre}`}
                inputMode="numeric"
                value={l.cantidad}
                onFocus={(e) => e.target.select()}
                onChange={(e) => cambiar(tipo.clave, { cantidad: Math.min(MAX_POR_TIPO, Number(soloNumeros(e.target.value) || 0)) })}
                className="h-11 w-12 bg-transparent text-center text-xl font-bold tabular-nums outline-none focus:text-oro-claro"
              />
              <button
                type="button"
                aria-label={`Una más de ${tipo.nombre}`}
                onClick={() => cambiar(tipo.clave, { cantidad: Math.min(MAX_POR_TIPO, l.cantidad + 1) })}
                className="h-11 w-11 rounded-full border border-white/20 text-xl"
              >
                +
              </button>
            </div>
          </div>

          {l.cantidad > 0 && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`desde-${tipo.clave}`} className="mb-1.5 block text-sm text-white/75">
                  Desde el N° de talonario
                </label>
                <input
                  id={`desde-${tipo.clave}`}
                  inputMode="numeric"
                  value={desde}
                  onChange={(e) => cambiar(tipo.clave, { desde: soloNumeros(e.target.value).slice(0, 6) })}
                  aria-invalid={Boolean(choque)}
                  className={`campo tabular-nums ${choque ? "border-red-400/70" : ""}`}
                />
                {choque ? (
                  <p className="mt-1.5 text-[13px] text-red-300">
                    El {numeroTalonario(choque.numero)} ya se le dio a {choque.nombre}.{" "}
                    {choque.siguiente && (
                      <button type="button" onClick={() => cambiar(tipo.clave, { desde: null })} className="font-semibold underline">
                        Usar desde el {choque.siguiente}
                      </button>
                    )}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[13px] text-white/60">
                    {n > 0
                      ? l.cantidad > 1
                        ? `Van del ${n} al ${n + l.cantidad - 1}`
                        : `Va la ${n}`
                      : "Todavía no se usó este talonario: escribí el primer número"}
                  </p>
                )}
              </div>
              <div>
                {origen === "contrato" ? (
                  <fieldset>
                    <legend className="mb-1.5 text-sm text-white/75">¿Se cobra?</legend>
                    <div className="grid grid-cols-2 gap-2">
                      {([false, true] as const).map((cobra) => (
                        <button
                          key={String(cobra)}
                          type="button"
                          aria-pressed={l.cobra === cobra}
                          onClick={() => cambiar(tipo.clave, { cobra })}
                          className={`h-12 rounded-2xl border px-2 text-[13px] font-semibold leading-tight ${
                            l.cobra === cobra ? "border-oro bg-oro/15 text-oro-claro" : "border-white/15 text-white/70"
                          }`}
                        >
                          {cobra ? "Se cobra" : "Corresponde, sin cargo"}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
                {l.cobra && (
                  <div className={origen === "contrato" ? "mt-3" : ""}>
                    <label htmlFor={`precio-${tipo.clave}`} className="mb-1.5 block text-sm text-white/75">
                      Precio de cada una
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/60">$</span>
                      <input
                        id={`precio-${tipo.clave}`}
                        inputMode="numeric"
                        value={l.precio ? Number(l.precio).toLocaleString("es-AR") : ""}
                        onChange={(e) => cambiar(tipo.clave, { precio: soloNumeros(e.target.value) })}
                        className="campo pl-8 tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      ))}

      <div className="sticky bottom-0 -mx-4 border-t border-white/10 bg-noche/95 px-4 pt-3 safe-bottom">
        {error && (
          <p role="alert" className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-red-200">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-white/70">
            Cobrar
            <strong className="block font-display text-2xl leading-tight tabular-nums text-white">
              {elegidas.length > 0 && total === 0 ? "Sin cargo" : formatPrecio(total)}
            </strong>
          </p>
          <button type="submit" disabled={generando} className="btn-oro h-[54px] flex-1 text-[15px] sm:max-w-xs">
            {generando ? "Generando…" : "Generar QR"}
          </button>
        </div>
      </div>
    </form>
  );
}
