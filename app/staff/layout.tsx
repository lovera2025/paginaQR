import type { Viewport } from "next";
import { metadataEquipo, SoloPanelAbierto } from "@/components/auth/SoloPanelAbierto";

export const dynamic = "force-dynamic";

export const generateMetadata = () => metadataEquipo("Login/Staff");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#050508",
};

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <SoloPanelAbierto>{children}</SoloPanelAbierto>;
}
