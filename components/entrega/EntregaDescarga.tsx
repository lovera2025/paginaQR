"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TicketQrPanel } from "@/components/comprar/TicketQrPanel";
import { MARCA_ISOTIPO } from "@/components/publico/Marca";
import { detalleTickets } from "@/lib/entradas/oficina";
import { esNavegadorInterno } from "@/lib/utils";
import type { Evento, Ticket } from "@/types";

interface Datos {
  nombre: string;
  tickets: Ticket[];
  evento: Evento;
}

/** Marca en este celular que la descarga automática ya arrancó: al volver a entrar no baja otra copia. */
const clave = (id: string) => `je_entrega_bajada_${id}`;

/**
 * Lo que se abre al escanear el QR de la oficina: la descarga del PDF arranca sola (una vez por
 * celular) y quedan a la vista los QR y el botón para bajarlo de nuevo.
 */
export function EntregaDescarga({ id }: { id: string }) {
  const base = `/api/entregas/${id}`;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [bajando, setBajando] = useState(false);
  const intentada = useRef(false);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${base}/tickets`, { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? "No pudimos abrir tus entradas");
        return;
      }
      setDatos(d as Datos);
    } catch {
      setError("Sin conexión. Probá de nuevo.");
    }
  }, [base]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!datos || intentada.current || !datos.tickets.some((t) => !t.cancelado)) return;
    // Dentro de Instagram y similares la descarga falla: ahí se muestra el aviso para abrirla afuera.
    if (esNavegadorInterno(navigator.userAgent)) return;
    try {
      if (localStorage.getItem(clave(id))) return;
      localStorage.setItem(clave(id), new Date().toISOString());
    } catch {
      /* navegador privado: se descarga igual */
    }
    intentada.current = true;
    setBajando(true);
    // El servidor lo manda como archivo adjunto: baja sin salir de esta pantalla. No se cancela si
    // la pantalla se vuelve a dibujar en el medio: ya quedó marcada como bajada en este celular.
    setTimeout(() => window.location.assign(`${base}/pdf`), 700);
  }, [datos, id, base]);

  if (error) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 pt-16 text-center">
        <h1 className="font-display text-2xl">No pudimos abrir tus entradas</h1>
        <p className="text-sm text-white/70">{error}</p>
        <button type="button" onClick={cargar} className="btn-oro h-12 px-6 text-sm">
          Probar de nuevo
        </button>
      </div>
    );
  }
  if (!datos) {
    return (
      <div className="flex justify-center pt-24">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-oro" />
      </div>
    );
  }

  const vigentes = datos.tickets.filter((t) => !t.cancelado);
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div className="flex flex-col items-center gap-2 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MARCA_ISOTIPO} alt="Junior Eventos" width={44} height={46} />
        <h1 className="mt-1 font-display text-[26px] leading-tight">{datos.nombre}</h1>
        {vigentes.length > 0 ? (
          <p className="text-sm leading-relaxed text-white/75">{detalleTickets(vigentes)}</p>
        ) : (
          <p className="text-sm font-semibold text-red-300">Estas entradas fueron anuladas. No sirven para ingresar.</p>
        )}
        {bajando && (
          <p role="status" className="mt-1 rounded-xl border border-oro/35 bg-oro/[0.08] px-4 py-2.5 text-[13px] leading-relaxed text-white/85">
            <strong className="text-oro-claro">Tus entradas se están descargando.</strong> Si el celular te pregunta, tocá
            Descargar. El PDF se abre sin internet el día de la fiesta.
          </p>
        )}
      </div>
      <TicketQrPanel orden={{ id }} base={base} />
    </div>
  );
}
