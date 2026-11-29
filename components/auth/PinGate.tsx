"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthRole } from "@/lib/auth/cookies";

/**
 * Protege /admin y /scanner. Sin sesión válida manda a /staff (login con PIN)
 * y vuelve a esta pantalla después de entrar.
 */
export function PinGate({ role, children }: { role: AuthRole; title?: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [autorizado, setAutorizado] = useState(false);

  const [sinConexion, setSinConexion] = useState(false);

  useEffect(() => {
    let activo = true;
    let yaEntro = false;
    let reintento: ReturnType<typeof setTimeout> | null = null;
    const irAlLogin = (expirado: boolean) =>
      router.replace(`/staff?next=${encodeURIComponent(pathname)}${expirado ? "&expirado=1" : ""}`);

    // Solo se manda al login cuando el servidor contesta que no hay sesión. Un corte de señal
    // o de la base (sin respuesta, 503) nunca saca a nadie: se vuelve a preguntar.
    const chequear = () =>
      fetch("/api/auth/check", { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((d) => {
          if (!activo) return;
          setSinConexion(false);
          const ok = role === "admin" ? d.role === "admin" : d.role === "scanner" || d.role === "admin";
          if (ok) {
            if (!yaEntro) setAutorizado(true);
            yaEntro = true;
          } else {
            irAlLogin(yaEntro || Boolean(d.stale));
          }
        })
        .catch(() => {
          if (!activo || yaEntro) return;
          setSinConexion(true);
          reintento = setTimeout(chequear, 3000);
        });

    chequear();
    const id = setInterval(() => yaEntro && chequear(), 30000);
    return () => {
      activo = false;
      clearInterval(id);
      if (reintento) clearTimeout(reintento);
    };
  }, [role, pathname, router]);

  if (!autorizado) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-noche px-6 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-oro" />
        {sinConexion && <p className="text-sm text-white/70">Sin conexión. Reintentando…</p>}
      </div>
    );
  }
  return <>{children}</>;
}
