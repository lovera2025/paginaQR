import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Oficina — Junior Eventos",
  manifest: "/manifest.json",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "JE Staff" },
  icons: { apple: "/apple-touch-icon.png", icon: "/icon-192.png" },
};

export default function OficinaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
