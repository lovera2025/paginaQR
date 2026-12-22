"use client";

import { useState } from "react";
import { diaAr, USOS_CAJA } from "@/lib/entradas/oficina";
import { diaCorto, horaCorta } from "@/lib/utils";
import type { Caja, UsoCaja } from "@/types";

export function AbrirCaja({
  eventoId,
  abiertas,
  cerradaDeEste,
  onAbierta,
  onUsar,
  onCerrar,
}: {
  eventoId: string;
  abiertas: Caja[];
  /** Este dispositivo tenía una caja que ya no está abierta. */
  cerradaDeEste: boolean;
  onAbierta: (c: Caja) => void;
  onUsar: (id: string) => void;
  onCerrar: (id: string) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [uso, setUso] = useState<UsoCaja>("ambas");
  const [error, setError] = useState("");
  const [abriendo, setAbriendo] = useState(false);
  const hoy = diaAr(new Date());

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    if (abriendo) return;
    setError("");
    setAbriendo(true);
    try {
      const res = await fetch("/api/oficina/cajas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventoId, nombre, uso }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error ?? "No se pudo abrir la caja");
      else onAbierta(d.caja as Caja);
    } catch {
      setError("Sin conexión. Probá de nuevo.");
    } finally {
      setAbriendo(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5">
      {cerradaDeEste && (
        <p className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm text-white/75">
          Tu caja está cerrada y guardada en el historial. Para seguir, abrí otra.
        </p>
      )}
      <form onSubmit={abrir} className="tarjeta flex flex-col gap-4 p-5">
        <h2 className="font-display text-xl">Abrir caja</h2>
        <div>
          <label htmlFor="caja-nombre" className="mb-1.5 block text-sm text-white/75">
            Quién atiende
          </label>
          <input
            id="caja-nombre"
            value={nombre}
            onChange={(e) => {
              setNombre(e.target.value);
              setError("");
            }}
            maxLength={40}
            autoComplete="off"
            className="campo uppercase"
          />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm text-white/75">Para qué es</legend>
          <div className="grid grid-cols-3 gap-2">
            {USOS_CAJA.map((u) => (
              <button
                key={u.uso}
                type="button"
                aria-pressed={uso === u.uso}
                onClick={() => setUso(u.uso)}
                className={`h-11 rounded-xl border text-sm font-semibold ${
                  uso === u.uso ? "border-oro bg-oro/15 text-oro-claro" : "border-white/15 text-white/70"
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-300">
            {error}
          </p>
        )}
        <button type="submit" disabled={abriendo} className="btn-oro h-12 text-[15px]">
          {abriendo ? "Abriendo…" : "Abrir caja"}
        </button>
      </form>

      {abiertas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-white/75">Cajas abiertas</h3>
          {abiertas.map((c) => {
            const vieja = diaAr(c.abiertaAt) !== hoy;
            return (
              <div key={c.id} className="tarjeta flex items-center justify-between gap-3 px-4 py-3">
                <p className="min-w-0 text-sm">
                  <strong className="block truncate">{c.nombre}</strong>
                  <span className={vieja ? "text-amber-300" : "text-white/60"}>
                    {vieja ? `Quedó abierta del ${diaCorto(c.abiertaAt)}` : `Desde las ${horaCorta(c.abiertaAt)}`}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => (vieja ? onCerrar(c.id) : onUsar(c.id))}
                  className="btn-borde h-10 shrink-0 px-4 text-[13px]"
                >
                  {vieja ? "Cerrar" : "Seguir en esta"}
                </button>
              </div>
            );
          })}
          <p className="text-xs text-white/55">Entrá a una abierta solo si es la tuya: la plata se suma a esa caja.</p>
        </section>
      )}
    </div>
  );
}
