import type { Viewport } from "next";
import { metadataEquipo, SoloPanelAbierto } from "@/components/auth/SoloPanelAbierto";

export const dynamic = "force-dynamic";

export const generateMetadata = () => metadataEquipo("Scanner");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#050508",
};

export default function ScannerLayout({ children }: { children: React.ReactNode }) {
  return <SoloPanelAbierto>{children}</SoloPanelAbierto>;
}
