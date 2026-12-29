import { metadataEquipo, SoloPanelAbierto } from "@/components/auth/SoloPanelAbierto";

export const dynamic = "force-dynamic";

export const generateMetadata = () => metadataEquipo("Panel");

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <SoloPanelAbierto>{children}</SoloPanelAbierto>;
}
