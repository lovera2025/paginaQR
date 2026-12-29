import type { Metadata } from "next";
import { PaginaPausada } from "@/components/publico/PaginaPausada";
import { getBranding, getPausa } from "@/lib/db";
import { TITULO_PAGINA_PAUSADA } from "@/lib/evento/messages";

/** Título y datos de la app "JE Staff". Con el panel cerrado no se delata qué hay en esa dirección. */
export async function metadataEquipo(titulo: string): Promise<Metadata> {
  const pausa = await getPausa();
  if (pausa.activa && pausa.panelCerrado) {
    return { title: `${TITULO_PAGINA_PAUSADA} — Junior Eventos`, robots: { index: false, follow: false } };
  }
  return {
    title: `${titulo} — Junior Eventos`,
    manifest: "/manifest.json",
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "JE Staff" },
    icons: { apple: "/apple-touch-icon.png", icon: "/icon-192.png" },
  };
}

/**
 * Envuelve login, panel, oficina y scanner: con el panel cerrado muestran el mismo aviso que ve el público.
 * El corte de verdad (PIN y sesiones) está en el servidor: lib/auth/panel.ts.
 */
export async function SoloPanelAbierto({ children }: { children: React.ReactNode }) {
  const pausa = await getPausa();
  if (pausa.activa && pausa.panelCerrado) {
    return <PaginaPausada branding={await getBranding()} mensaje={pausa.mensaje} />;
  }
  return <>{children}</>;
}
