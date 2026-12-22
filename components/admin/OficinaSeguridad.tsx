"use client";

import { useEffect, useState } from "react";
import { MARCA_ISOTIPO } from "@/components/publico/Marca";

const VACIO = { pinActual: "", pinNuevo: "", pinConfirm: "" };

/** Seguridad → Oficina: PIN para que otra persona entregue y venda sin ver pagos, compras online ni seguridad. */
export function OficinaSeguridad() {
  const [creado, setCreado] = useState<boolean | null>(null);
  const [form, setForm] = useState(VACIO);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    fetch("/api/admin/pins/oficina", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d) => setCreado(Boolean(d.creado)))
      .catch(() => setCreado(null));
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.pinNuevo.length < 6) return setError("El PIN de oficina debe tener al menos 6 números");
    if (form.pinNuevo !== form.pinConfirm) return setError("El PIN nuevo no coincide con su repetición");
    setGuardando(true);
    try {
      const res = await fetch("/api/admin/pins/oficina", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinActual: form.pinActual, pinOficinaNuevo: form.pinNuevo }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error ?? "No se pudo guardar. Probá de nuevo.");
        return;
      }
      setCreado(true);
      setAbierto(false);
      setForm(VACIO);
      setListo(true);
    } catch {
      setError("Sin conexión. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const campos = [
    { id: "po-actual", label: "Tu PIN de organizador", clave: "pinActual" },
    { id: "po-nuevo", label: "PIN nuevo de oficina", clave: "pinNuevo" },
    { id: "po-confirm", label: "Repetilo", clave: "pinConfirm" },
  ] as const;

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <div className="mb-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MARCA_ISOTIPO} alt="" className="h-11 w-11 shrink-0 rounded-xl" />
        <h2 className="font-display text-lg font-black leading-tight">Caja de oficina</h2>
      </div>
      <p className="mb-5 text-sm leading-relaxed text-white/65">
        Con este PIN otra persona puede abrir su caja, entregar y vender entradas. No ve pagos, compras online ni esta pantalla.
        Entra desde Login/Staff.
      </p>
      {creado === false && !listo && (
        <p className="mb-4 text-sm text-amber-200">Todavía no hay PIN de oficina: por ahora solo entrás vos con el tuyo.</p>
      )}
      {listo && (
        <p role="status" className="mb-4 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-green-300">
          PIN de oficina guardado. Decíselo en persona a quien atiende.
        </p>
      )}
      {!abierto ? (
        <button
          type="button"
          onClick={() => {
            setAbierto(true);
            setListo(false);
            setError("");
            setForm(VACIO);
          }}
          className="w-full rounded-xl border border-white/20 py-3 text-sm font-semibold hover:bg-white/5"
        >
          {creado ? "Cambiar el PIN de oficina" : "Crear PIN de oficina"}
        </button>
      ) : (
        <form onSubmit={guardar} className="space-y-4">
          {campos.map((c) => (
            <div key={c.id}>
              <label className="mb-1 block text-sm text-white/60" htmlFor={c.id}>
                {c.label}
              </label>
              <input
                id={c.id}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 outline-none focus:border-oro"
                value={form[c.clave]}
                onChange={(e) => setForm({ ...form, [c.clave]: e.target.value })}
              />
            </div>
          ))}
          {error && (
            <p role="alert" className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400">
              {error}
            </p>
          )}
          <p className="text-xs text-white/50">
            Al menos 6 números, distinto de los otros dos. Si lo cambiás, a la oficina se le pide el nuevo.
          </p>
          <div className="flex gap-3">
            <button type="button" onClick={() => setAbierto(false)} className="flex-1 rounded-xl border border-white/10 py-3 text-sm">
              Cancelar
            </button>
            <button type="submit" disabled={guardando} className="flex-1 rounded-xl bg-white py-3 text-sm font-semibold text-black disabled:opacity-50">
              {guardando ? "Guardando…" : "Guardar PIN"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
