import { NextResponse } from "next/server";
import { clearAuthCookie, getAuthSession, renovarSesion } from "@/lib/auth/cookies";
import { panelCerrado } from "@/lib/auth/panel";
import { getAppPins, revisionDelRol } from "@/lib/auth/pins";

export const dynamic = "force-dynamic";

/** El panel y el scanner preguntan cada 30 s: de paso la sesión se renueva mientras estén abiertos. */
export async function GET() {
  const session = getAuthSession();
  if (!session) {
    return NextResponse.json({ role: null, stale: false });
  }

  let pins;
  let cerrado;
  try {
    [pins, cerrado] = await Promise.all([getAppPins(), panelCerrado()]);
  } catch {
    // Corte de la base: no se cierra la sesión de nadie, se vuelve a preguntar después.
    return NextResponse.json({ error: "Sin conexión con la base" }, { status: 503 });
  }
  // Panel cerrado: se corta la sesión y la pantalla termina en el aviso.
  if (cerrado) {
    clearAuthCookie();
    return NextResponse.json({ role: null, stale: false });
  }
  if (session.pinRevision !== revisionDelRol(session.role, pins)) {
    clearAuthCookie();
    return NextResponse.json({ role: null, stale: true });
  }

  renovarSesion(session);
  return NextResponse.json({ role: session.role, stale: false });
}
