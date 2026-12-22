"use client";

import { useState } from "react";
import type { TotalesOficina } from "@/lib/entradas/oficina";
import { diaCorto, formatPrecio, horaCorta } from "@/lib/utils";
import type { Caja } from "@/types";

/** Renglones del resumen de una caja o de un día (también los usa el historial). */
export function ResumenTotales({ t }: { t: TotalesOficina }) {
  const filas: [string, string][] = [
    ["Entregas a alumnos", String(t.entregas)],
    ["Ventas", String(t.ventas)],
    ["Entradas entregadas", String(t.entradas)],
    ["Sin cargo", String(t.sinCargo)],
    ...(t.anuladas > 0 ? ([["Anuladas", String(t.anuladas)]] as [string, string][]) : []),
    ["Cobrado a alumnos", formatPrecio(t.cobradoContrato)],
    ["Cobrado en ventas", formatPrecio(t.cobradoVentas)],
    ...(t.devuelto > 0 ? ([["Devuelto", `-${formatPrecio(t.devuelto)}`]] as [string, string][]) : []),
  ];
  return (
    <dl className="text-sm">
      {filas.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 border-b border-white/[0.07] py-2">
          <dt className="text-white/70">{k}</dt>
          <dd className="font-semibold tabular-nums">{v}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-4 pt-3">
        <dt className="font-semibold">Total a rendir</dt>
        <dd className="font-display text-2xl tabular-nums text-oro-claro">{formatPrecio(t.total)}</dd>
      </div>
    </dl>
  );
}

export function CerrarCaja({
  caja,
  totales,
  onVolver,
  onCerrada,
}: {
  caja: Caja;
  totales: TotalesOficina;
  onVolver: () => void;
  onCerrada: () => void;
}) {
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState("");

  async function cerrar() {
    if (cerrando) return;
    setCerrando(true);
    setError("");
    try {
      const res = await fetch(`/api/oficina/cajas/${caja.id}/cerrar`, { method: "POST" });
      const d = await res.json();
      if (!res.ok) setError(d.error ?? "No se pudo cerrar la caja");
      else onCerrada();
    } catch {
      setError("Sin conexión. Probá de nuevo.");
    } finally {
      setCerrando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cerrar-caja"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#12121a] p-6"
      >
        <h2 id="cerrar-caja" className="font-display text-xl">
          Cerrar caja {caja.nombre}
        </h2>
        <p className="mb-4 mt-1 text-sm text-white/60">
          Abierta el {diaCorto(caja.abiertaAt)} a las {horaCorta(caja.abiertaAt)} hs
        </p>
        <ResumenTotales t={totales} />
        {error && (
          <p role="alert" className="mt-4 text-sm font-semibold text-red-300">
            {error}
          </p>
        )}
        <div className="mt-6 flex gap-3">
          <button type="button" onClick={onVolver} className="btn-borde h-12 flex-1 text-sm">
            Volver
          </button>
          <button type="button" onClick={cerrar} disabled={cerrando} className="btn-oro h-12 flex-1 text-[15px]">
            {cerrando ? "Cerrando…" : "Cerrar caja"}
          </button>
        </div>
        <p className="mt-3 text-center text-xs text-white/55">Queda guardada en el historial. Una caja cerrada no se vuelve a abrir.</p>
      </div>
    </div>
  );
}
