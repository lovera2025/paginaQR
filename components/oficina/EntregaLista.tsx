"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { IconCheck, IconCopiar, IconDescargar, IconWhatsapp } from "@/components/publico/iconos";
import { detalleEntrega, textoWhatsapp, type EntregaOficina } from "@/lib/entradas/oficina";
import { formatPrecio } from "@/lib/utils";

/** Link que abre la familia: siempre la dirección pública, no la de la compu donde se atiende. */
function linkEntrega(id: string): string {
  const publica = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const base = publica && !/localhost|127\.0\.0\.1/.test(publica) ? publica : window.location.origin;
  return `${base}/entrega/${id}`;
}

/** El QR para que escaneen, y las otras formas de entregar (PDF, WhatsApp, link). */
export function EntregaLista({
  entrega,
  fiesta,
  repetida,
  onListo,
}: {
  entrega: EntregaOficina;
  fiesta: string;
  /** Ya estaba guardada (doble clic o reintento después de un corte). */
  repetida: boolean;
  onListo: () => void;
}) {
  const [link, setLink] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    const url = linkEntrega(entrega.id);
    setLink(url);
    let activo = true;
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: "M" }).then((d) => activo && setQr(d));
    return () => {
      activo = false;
    };
  }, [entrega.id]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copiá el link:", link);
    }
  }

  const detalle = detalleEntrega(entrega);
  const cobrado = entrega.grupos.reduce((s, g) => s + g.precio * g.tickets.length, 0);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 text-center">
      <div>
        <h2 className="font-display text-2xl leading-tight">{entrega.nombre}</h2>
        <p className="mt-1 text-sm leading-relaxed text-white/75">{detalle || "Todas anuladas"}</p>
        <p className="mt-1 font-display text-lg text-oro-claro">{cobrado > 0 ? `Cobrado ${formatPrecio(cobrado)}` : "Sin cargo"}</p>
        {repetida && (
          <p className="mt-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-[13px] text-amber-100">
            Esta entrega ya se había guardado: es la misma, no se duplicó.
          </p>
        )}
      </div>

      {detalle && (
        <>
          <div className="mx-auto w-full max-w-[320px] rounded-3xl bg-white p-3">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt={`QR para descargar las entradas de ${entrega.nombre}`} className="block h-auto w-full" />
            ) : (
              <div className="aspect-square" />
            )}
          </div>
          <p className="text-sm text-white/75">Que lo escanee con la cámara del celular: se descargan todas sus entradas.</p>
          <div className="grid grid-cols-2 gap-2.5">
            <a href={`/api/entregas/${entrega.id}/pdf`} className="btn-borde h-12 text-[13px]">
              <IconDescargar size={17} />
              Descargar PDF
            </a>
            <button type="button" onClick={copiar} className="btn-borde h-12 text-[13px]">
              {copiado ? <IconCheck size={17} /> : <IconCopiar size={17} />}
              {copiado ? "Link copiado" : "Copiar link"}
            </button>
            <a
              href={link ? `https://wa.me/?text=${encodeURIComponent(textoWhatsapp(entrega.nombre, fiesta, link))}` : undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 inline-flex h-12 items-center justify-center gap-2 rounded-full border border-[#25d366]/60 text-[14px] font-semibold text-[#4ade80]"
            >
              <IconWhatsapp size={18} />
              Mandar el link por WhatsApp
            </a>
          </div>
        </>
      )}
      <button type="button" onClick={onListo} className="btn-oro h-[54px] text-[15px]">
        Listo, siguiente
      </button>
    </div>
  );
}
