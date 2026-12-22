"use client";

import { encabezadoEntrada, numeroTalonario, type TipoOficina } from "@/lib/entradas/oficina";
import { formatFecha } from "@/lib/utils";

export interface EntradaOficinaCardProps {
  tipo: TipoOficina;
  evento: { nombre: string; slug: string; flyerUrl: string; fecha: string; lugar: string };
  nombre: string;
  talonario: number;
  numero: number;
  total: number;
  ticketId: string;
  /** Contenido del cuadro del QR (imagen, spinner, aviso de "ya ingresó"). */
  qr: React.ReactNode;
}

/** Entrada de oficina: arte del flyer, QR y troquel con el nombre del tipo y el número de talonario. */
export function EntradaOficinaCard(p: EntradaOficinaCardProps) {
  const cab = encabezadoEntrada(p.evento);
  const idCorto = `${p.ticketId.slice(0, 4)}-${p.ticketId.slice(4, 8)}`.toUpperCase();

  return (
    <article
      className="relative mx-auto w-full max-w-[380px] overflow-hidden rounded-3xl text-center"
      style={{ backgroundColor: cab.fondo, border: `1px solid ${p.tipo.color}88`, boxShadow: "0 30px 70px rgba(0,0,0,0.5)" }}
    >
      {/* eslint-disable @next/next/no-img-element */}
      <img src="/marca/logo-claro.png" alt="Junior Eventos" className="mx-auto mt-5 h-9 w-auto" />
      {cab.imagen ? (
        <img src={cab.imagen} alt={`Recepción baile · ${p.evento.nombre}`} width={900} height={450} className="mt-1 block h-auto w-full" />
      ) : (
        <div className="px-5 py-6">
          <p className="text-sm text-white/80">{p.evento.nombre}</p>
          <p className="mt-2 font-display text-4xl text-white">Recepción</p>
          <p className="-mt-2 font-script text-4xl text-oro">baile</p>
        </div>
      )}
      {/* eslint-enable @next/next/no-img-element */}

      <div className="flex flex-col items-center gap-3 px-5 pb-5 pt-1">
        <p className="text-sm font-semibold leading-snug text-white">
          {formatFecha(p.evento.fecha)}
          {p.evento.lugar && <span className="block text-xs font-normal text-white/70">{p.evento.lugar}</span>}
        </p>
        <div className="rounded-2xl bg-white p-2.5">{p.qr}</div>
        <div>
          <p className="font-display text-lg leading-tight text-white">{p.nombre}</p>
          <p className="mt-0.5 text-xs text-white/65">
            Entrada {p.numero} de {p.total} · vale una sola vez
          </p>
          <p className="font-mono text-[11px] text-white/45">ID {idCorto}</p>
        </div>
      </div>

      <div aria-hidden className="relative h-0 border-t-2 border-dashed border-white/35">
        <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-noche" />
        <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-noche" />
      </div>
      <div className="px-4 pb-4 pt-3.5 text-[#0a0f1a]" style={{ backgroundColor: p.tipo.color }}>
        <p className="text-xs font-bold tracking-[0.14em]">{p.tipo.linea1}</p>
        <p className="font-display text-[28px] leading-tight">{p.tipo.linea2}</p>
        <p className="text-lg font-bold">{numeroTalonario(p.talonario)}</p>
      </div>
    </article>
  );
}
