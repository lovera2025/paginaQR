"use client";

import { useEffect, useState } from "react";
import { MARCA_ISOTIPO } from "@/components/publico/Marca";
import { IconCheck, IconCopiar, IconWhatsapp } from "@/components/publico/iconos";

const VACIO = { pinActual: "", pinNuevo: "", pinConfirm: "" };
const SALTO = String.fromCharCode(10);

/**
 * Seguridad → Puerta: un solo link para el scanner (se manda una vez, sirve para todas las fiestas)
 * y "Cambiar solo el PIN de puerta" (el organizador sigue adentro; a la puerta se le avisa a mano).
 */
export function PuertaSeguridad() {
  const [link, setLink] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    // La dirección pública de la página (no la de la compu de prueba ni la de Vercel).
    const publica = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
    const base = publica && !/localhost|127\.0\.0\.1/.test(publica) ? publica : window.location.origin;
    setLink(`${base}/puerta`);
  }, []);

  // Mensaje para WhatsApp (los *asteriscos* salen en negrita).
  const mensaje = [
    "*Junior Eventos · Scanner de la puerta*",
    "",
    `Tocá este link: ${link}`,
    "",
    '1. Instalá la app: en Android, menú ⋮ → "Instalar app"; en iPhone (Safari), Compartir → "Agregar a inicio".',
    "2. Entrá con el PIN de puerta que te pasé.",
    "3. Cada noche elegí la fiesta y fijate que arriba diga HOY con el nombre de la fiesta.",
  ].join(SALTO);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copiá el link:", link);
    }
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.pinNuevo.length < 6) return setError("El PIN de puerta debe tener al menos 6 números");
    if (form.pinNuevo !== form.pinConfirm) return setError("El PIN nuevo no coincide con su repetición");
    setGuardando(true);
    try {
      const res = await fetch("/api/admin/pins/puerta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinActual: form.pinActual, pinScannerNuevo: form.pinNuevo }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(d.error ?? "No se pudo guardar. Probá de nuevo.");
        return;
      }
      setAbierto(false);
      setForm(VACIO);
      setListo(true);
    } catch {
      setError("Sin conexión. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  const input = "w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 outline-none focus:border-oro";

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <div className="mb-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MARCA_ISOTIPO} alt="" className="h-11 w-11 shrink-0 rounded-xl" />
        <div>
          <h2 className="font-display text-lg font-black leading-tight">Scanner de la puerta</h2>
          <p className="text-xs font-semibold tracking-[0.12em] text-oro">JUNIOR EVENTOS</p>
        </div>
      </div>
      <p className="mb-5 text-sm leading-relaxed text-white/65">
        Pasáselo una sola vez a quien escanea: sirve para todas las fiestas. Cada noche elige la fiesta en el scanner.
      </p>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={copiar}
          disabled={!link}
          className="btn-oro inline-flex h-12 items-center justify-center gap-2 text-[15px]"
        >
          {copiado ? <IconCheck size={18} /> : <IconCopiar size={18} />}
          {copiado ? "¡Link copiado!" : "Copiar link de la puerta"}
        </button>
        <a
          href={link ? `https://wa.me/?text=${encodeURIComponent(mensaje)}` : undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#25d366]/60 text-[15px] font-semibold text-[#4ade80] hover:bg-[#25d366]/10"
        >
          <IconWhatsapp size={18} />
          Enviar por WhatsApp
        </a>
      </div>
      <p className="mt-4 text-center text-xs text-white/45">El PIN de puerta va aparte: decíselo en persona o en otro mensaje.</p>

      <div className="mt-6 border-t border-white/10 pt-5">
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
          Cambiar solo el PIN de puerta
        </button>
        {listo && (
          <p className="mt-3 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-green-300">
            Listo. Avisale el PIN nuevo a la puerta: sus celulares lo van a pedir. Vos seguís adentro.
          </p>
        )}
      </div>

      {abierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#12121a] p-6">
            <h2 className="mb-2 text-lg font-bold">Cambiar solo el PIN de puerta</h2>
            <p className="mb-4 text-sm text-white/60">
              Vos seguís adentro. Los celulares de la puerta van a pedir el PIN nuevo: avisáselo vos.
            </p>
            <form onSubmit={guardar} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm text-white/60" htmlFor="pp-actual">Tu PIN de organizador</label>
                <input id="pp-actual" type="password" inputMode="numeric" autoComplete="off" className={input}
                  value={form.pinActual} onChange={(e) => setForm({ ...form, pinActual: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm text-white/60" htmlFor="pp-nuevo">PIN nuevo de puerta</label>
                <input id="pp-nuevo" type="password" inputMode="numeric" autoComplete="off" className={input}
                  value={form.pinNuevo} onChange={(e) => setForm({ ...form, pinNuevo: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-sm text-white/60" htmlFor="pp-confirm">Repetilo</label>
                <input id="pp-confirm" type="password" inputMode="numeric" autoComplete="off" className={input}
                  value={form.pinConfirm} onChange={(e) => setForm({ ...form, pinConfirm: e.target.value })} />
              </div>
              {error && <p className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}
              <p className="text-xs text-white/40">Al menos 6 números, distinto de tu PIN de organizador.</p>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setAbierto(false)} className="flex-1 rounded-xl border border-white/10 py-3 text-sm">
                  Cancelar
                </button>
                <button type="submit" disabled={guardando} className="flex-1 rounded-xl bg-white py-3 text-sm font-semibold text-black disabled:opacity-50">
                  {guardando ? "Guardando..." : "Guardar PIN de puerta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
