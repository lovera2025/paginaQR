"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { AnimatePresence, motion } from "framer-motion";
import { EntradaCard } from "@/components/entradas/EntradaCard";
import { EntradaOficinaCard } from "@/components/entradas/EntradaOficinaCard";
import { AvisoNavegadorInterno } from "@/components/publico/AvisoNavegadorInterno";
import { IconCompartir, IconCruz, IconDescargar, IconReloj, IconWhatsapp } from "@/components/publico/iconos";
import { numeroTalonario, tipoDeOficina } from "@/lib/entradas/oficina";
import { horaCorta, whatsappHref } from "@/lib/utils";
import type { Branding, Evento, Ticket } from "@/types";

interface Datos {
  tickets: Ticket[];
  evento: Evento;
  branding: Branding;
}

function QrImagen({ ticketId }: { ticketId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    // Margen blanco de 2 cuadritos: con 1 algunos celulares tardan más en leerlo sobre la tarjeta oscura.
    QRCode.toDataURL(ticketId, { width: 440, margin: 2, color: { dark: "#000000", light: "#ffffff" } }).then((u) => {
      if (!cancel) setSrc(u);
    });
    return () => {
      cancel = true;
    };
  }, [ticketId]);
  if (!src) {
    return (
      <div className="flex h-[220px] w-[220px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-black/10 border-t-black/40" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Código QR de ingreso" width={220} height={220} className="block h-[220px] w-[220px]" />;
}

function estadoTicket(t: Ticket): { texto: string; color: string } {
  if (t.cancelado) return { texto: t.reembolsado || t.motivoCancelacion?.startsWith("Anulación") ? "Anulada" : "Dada de baja", color: "#f87171" };
  if (t.usado) return { texto: `Ya ingresó${t.usadoAt ? ` · ${horaCorta(t.usadoAt)}` : ""}`, color: "#fbbf24" };
  return { texto: "Lista para usar", color: "#4ade80" };
}

/** `base` = de dónde salen las entradas y el PDF: una compra (por defecto) o una entrega de oficina. */
export function TicketQrPanel({ orden, base = `/api/ordenes/${orden.id}` }: { orden: { id: string }; base?: string }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`${base}/tickets`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        // Si ya se mostraron, se dejan como están (se reintenta en el próximo ciclo).
        setDatos((actuales) => {
          if (!actuales) setError(data.error ?? "No se pudieron cargar las entradas");
          return actuales;
        });
        return;
      }
      setError("");
      const recibidas = data.tickets as Ticket[];
      // Las de oficina ya vienen por tipo y número de talonario.
      const tickets = recibidas.some((t) => t.talonario != null)
        ? recibidas
        : recibidas.sort((a, b) => a.numeroEntrada - b.numeroEntrada);
      setDatos({ tickets, evento: data.evento, branding: data.branding });
      setSel((actual) =>
        actual && tickets.some((t) => t.id === actual)
          ? actual
          : tickets.find((t) => !t.cancelado && !t.usado)?.id ?? tickets[0]?.id ?? null
      );
    } catch {
      /* sin conexión: se reintenta en el próximo ciclo */
    }
  }, [base]);

  // Se actualiza al volver a la pestaña y cada 30 s (para mostrar "ya ingresó").
  useEffect(() => {
    cargar();
    const id = setInterval(cargar, 30000);
    const onVis = () => document.visibilityState === "visible" && cargar();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [cargar]);

  if (error && !datos) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-red-300">{error}</p>
        <button type="button" onClick={() => cargar()} className="btn-borde h-10 px-4 text-[13px]">
          Probar de nuevo
        </button>
      </div>
    );
  }
  if (!datos) {
    return (
      <div className="flex justify-center py-10">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-oro" />
      </div>
    );
  }

  const { tickets, evento, branding } = datos;
  const activas = tickets.filter((t) => !t.cancelado);
  const ticket = tickets.find((t) => t.id === sel) ?? tickets[0];
  const oficina = ticket ? tipoDeOficina(ticket) : null;
  const marca = evento.organizadorNombre || branding.nombre || "Junior Eventos";
  const wa = whatsappHref(evento.contactoWhatsapp || branding.contactoWhatsapp, `Hola! Consulta por mi compra ${orden.id.slice(0, 8)}`);

  const qrDe = (ticket: Ticket) =>
    ticket.cancelado ? (
      <div className="flex h-[220px] w-[220px] flex-col items-center justify-center gap-2 bg-red-50 text-center text-red-700">
        <IconCruz size={40} />
        <p className="px-4 text-sm font-bold">{estadoTicket(ticket).texto}</p>
        {ticket.motivoCancelacion && (
          <p className="px-4 text-[11px]">{ticket.motivoCancelacion.replace(/^Anulación:\s*/, "")}</p>
        )}
        <p className="px-5 text-[11px] leading-snug">Este QR no habilita el ingreso.</p>
      </div>
    ) : ticket.usado ? (
      <div className="flex h-[220px] w-[220px] flex-col items-center justify-center gap-2 bg-amber-50 text-center text-amber-700">
        <IconReloj size={40} />
        <p className="px-4 text-sm font-bold">Ya ingresó</p>
        {ticket.usadoAt && <p className="text-lg font-extrabold">{horaCorta(ticket.usadoAt)} hs</p>}
        <p className="px-5 text-[11px] leading-snug">Este QR ya se usó y no vuelve a validar.</p>
      </div>
    ) : (
      <QrImagen ticketId={ticket.id} />
    );

  async function compartir(t: Ticket) {
    const url = `${window.location.origin}/api/entradas/${t.id}/pdf`;
    const texto = `Tu entrada ${t.tipoNombre} para ${evento.nombre} (válida una sola vez)`;
    try {
      if (navigator.share) {
        await navigator.share({ title: texto, text: texto, url });
        return;
      }
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto}: ${url}`)}`, "_blank", "noopener");
  }

  return (
    <div className="flex flex-col gap-5">
      {activas.length > 0 && <AvisoNavegadorInterno />}
      {activas.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <a href={`${base}/pdf`} className="btn-oro h-[54px] text-[15px]">
            <IconDescargar />
            {activas.length > 1 ? `Descargar las ${activas.length} entradas (PDF)` : "Descargar entrada (PDF)"}
          </a>
          <p className="text-center text-xs text-white/60">
            Guardala antes de ir: en el predio puede no haber señal.{" "}
            <a
              href={`${base}/pdf?ver=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap text-white/80 underline"
            >
              ¿No se descarga? Abrilo en pantalla
            </a>
          </p>
        </div>
      )}

      {tickets.length > 1 && (
        <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Tus entradas">
          {tickets.map((t) => {
            const e = estadoTicket(t);
            const activo = t.id === ticket?.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => setSel(t.id)}
                className={`flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition ${
                  activo ? "border-oro bg-oro/15 text-white" : "border-white/12 text-white/65 hover:border-white/30"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: e.color }} />
                {t.talonario != null ? `${tipoDeOficina(t)?.linea2 ?? ""} ${numeroTalonario(t.talonario)}` : `Entrada ${t.numeroEntrada}`}
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence mode="wait">
        {ticket && (
          <motion.div
            key={ticket.id + String(ticket.usado) + String(ticket.cancelado)}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col gap-3"
          >
            <p className="text-center text-xs font-semibold" style={{ color: estadoTicket(ticket).color }}>
              ● {estadoTicket(ticket).texto}
            </p>
            {oficina ? (
              <EntradaOficinaCard
                tipo={oficina}
                evento={evento}
                nombre={ticket.compradorNombre}
                talonario={ticket.talonario!}
                numero={ticket.numeroEntrada}
                total={ticket.totalEntradas}
                ticketId={ticket.id}
                qr={qrDe(ticket)}
              />
            ) : (
              <EntradaCard
                estilo={ticket.estilo}
                tipoNombre={ticket.tipoNombre}
                evento={evento}
                marca={marca}
                compradorNombre={ticket.compradorNombre}
                numero={ticket.numeroEntrada}
                total={ticket.totalEntradas}
                ticketId={ticket.id}
                qr={qrDe(ticket)}
              />
            )}
            {!ticket.cancelado && !ticket.usado && (
              <div className="grid grid-cols-2 gap-2.5">
                <a href={`/api/entradas/${ticket.id}/pdf`} className="btn-borde h-11 text-[13px]">
                  <IconDescargar size={16} />
                  Esta entrada
                </a>
                <button type="button" onClick={() => compartir(ticket)} className="btn-borde h-11 text-[13px]">
                  <IconCompartir size={16} />
                  Pasársela a alguien
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="tarjeta flex flex-col gap-1.5 p-4">
        <p className="text-[13px] font-semibold">En la puerta</p>
        <p className="text-xs leading-relaxed text-white/60">
          Mostrá el QR desde el PDF, una captura o esta pantalla, con el brillo del celular al máximo para que se lea al
          toque. Cada QR entra a una sola persona, una sola vez. No lo publiques en redes.
        </p>
      </div>

      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 text-sm text-white/70 underline hover:text-white">
          <IconWhatsapp size={16} />
          Dudas por WhatsApp
        </a>
      )}
    </div>
  );
}
