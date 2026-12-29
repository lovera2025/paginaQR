import type { Branding } from "@/types";
import { DEFAULT_MENSAJE_PAUSA, TITULO_PAGINA_PAUSADA } from "@/lib/evento/messages";
import { instagramHref } from "@/lib/utils";
import { IconInstagram } from "./iconos";
import { Marca } from "./Marca";

/**
 * Aviso que reemplaza a toda la página pública mientras está pausada.
 * Sin acceso a Login/Staff, a propósito: el organizador entra escribiendo /staff.
 */
export function PaginaPausada({ branding, mensaje }: { branding: Branding; mensaje: string }) {
  const ig = instagramHref(branding.contactoInstagram);
  return (
    <main className="flex min-h-screen flex-col items-center bg-noche px-6 py-8 text-center">
      <Marca branding={branding} href={null} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
        <h1 className="text-balance font-display text-[34px] font-extrabold leading-tight text-oro sm:text-5xl">
          {TITULO_PAGINA_PAUSADA}
        </h1>
        <p className="max-w-md whitespace-pre-line text-lg text-white/80">{mensaje.trim() || DEFAULT_MENSAJE_PAUSA}</p>
        {ig && (
          <a href={ig} target="_blank" rel="noopener noreferrer" className="btn-borde mt-4 h-12 px-6 text-sm">
            <IconInstagram size={18} />@{branding.contactoInstagram.replace(/^@/, "")}
          </a>
        )}
      </div>
    </main>
  );
}
