import type { Metadata } from "next";
import { PaginaPausada } from "@/components/publico/PaginaPausada";
import { getBranding, getPausa } from "@/lib/db";
import { DEFAULT_MENSAJE_PAUSA, TITULO_PAGINA_PAUSADA } from "@/lib/evento/messages";

/** La pausa se lee en cada visita: al prenderla o apagarla en la base, el cambio se ve en el momento. */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const pausa = await getPausa();
  if (!pausa.activa) return {};
  const title = `${TITULO_PAGINA_PAUSADA} — Junior Eventos`;
  const description = pausa.mensaje.trim() || DEFAULT_MENSAJE_PAUSA;
  return { title, description, openGraph: { title, description, type: "website", locale: "es_AR" } };
}

/** Todo lo que ve el público. Con la página pausada, cualquiera de estas direcciones muestra solo el aviso. */
export default async function PublicoLayout({ children }: { children: React.ReactNode }) {
  const pausa = await getPausa();
  if (pausa.activa) return <PaginaPausada branding={await getBranding()} mensaje={pausa.mensaje} />;
  return children;
}
