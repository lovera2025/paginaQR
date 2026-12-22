import type { Metadata } from "next";
import { EntregaDescarga } from "@/components/entrega/EntregaDescarga";
import { getDbMode } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tus entradas — Junior Eventos",
  robots: { index: false, follow: false },
};

/** Se abre al escanear el QR que muestra la oficina (o desde el link de WhatsApp). */
export default function EntregaPage({ params }: { params: { id: string } }) {
  return (
    <main className="min-h-screen bg-noche pb-10">
      {getDbMode() === "mock" && (
        <p className="bg-amber-400 px-4 py-2 text-center text-xs font-bold text-tinta">MODO PRUEBA · estas entradas no sirven en la puerta</p>
      )}
      <div className="px-5 pt-8">
        <EntregaDescarga id={params.id} />
      </div>
    </main>
  );
}
