import { metadataEquipo, SoloPanelAbierto } from "@/components/auth/SoloPanelAbierto";

export const dynamic = "force-dynamic";

export const generateMetadata = () => metadataEquipo("Oficina");

export default function OficinaLayout({ children }: { children: React.ReactNode }) {
  return <SoloPanelAbierto>{children}</SoloPanelAbierto>;
}
