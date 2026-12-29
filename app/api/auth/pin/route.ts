import { NextResponse } from "next/server";
import { setAuthCookie, type AuthRole } from "@/lib/auth/cookies";
import { panelCerrado } from "@/lib/auth/panel";
import { getAppPins, isWeakPin, revisionDelRol } from "@/lib/auth/pins";
import { getAppMode } from "@/lib/config";
import { pinIgual } from "@/lib/auth/session";
import { TITULO_PAGINA_PAUSADA } from "@/lib/evento/messages";
import { crearLimite, ipDe } from "@/lib/limite";

/**
 * Login staff con un solo PIN: si coincide con el de admin entra como jefe,
 * si coincide con el de scanner entra como puerta y con el de oficina, a la caja de oficina.
 * (Compatibilidad: si viene `role`, solo valida ese rol.)
 */
// Límite de intentos fallidos por IP: 8 cada 10 minutos (frena probar PINs a lo bruto).
const fallos = crearLimite("pin", 8, 10 * 60 * 1000);

export async function POST(request: Request) {
  const ip = ipDe(request);
  if (fallos.bloqueado(ip)) {
    return NextResponse.json(
      { error: "Demasiados intentos. Esperá unos minutos y probá de nuevo." },
      { status: 429 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as { pin?: string; role?: AuthRole };
  const pin = String(body.pin ?? "").trim();
  if (!pin) {
    return NextResponse.json({ error: "Ingresá el PIN" }, { status: 400 });
  }

  let pins;
  let cerrado;
  try {
    [pins, cerrado] = await Promise.all([getAppPins(), panelCerrado()]);
  } catch {
    return NextResponse.json({ error: "Sin conexión. Probá de nuevo en unos segundos." }, { status: 503 });
  }
  // Panel cerrado: no entra nadie, ni con el PIN correcto (y no se dice si era correcto).
  if (cerrado) {
    return NextResponse.json({ error: `${TITULO_PAGINA_PAUSADA}.` }, { status: 503 });
  }
  // En producción un PIN débil (1234 o menos de 6 caracteres, ej. el de prueba que queda si no se
  // configuró ninguno) nunca abre sesión: cualquiera lo adivinaría.
  const prod = getAppMode() === "production";
  const adminValido = !(prod && isWeakPin(pins.adminPin));
  const scannerValido = !(prod && isWeakPin(pins.scannerPin));
  const oficinaValido = pins.oficinaPin !== "" && !(prod && isWeakPin(pins.oficinaPin));
  if (!adminValido && !scannerValido && !oficinaValido) {
    return NextResponse.json(
      {
        // Para quien administra: los PIN se definen en Panel → Seguridad (desde la compu de prueba la
        // primera vez) o con ADMIN_PIN y SCANNER_PIN en el hosting. Ver docs/VERCEL-DEPLOY.md.
        error: "Todavía no hay PIN seguros configurados para entrar. Avisale a quien administra la página.",
      },
      { status: 503 }
    );
  }
  const esAdmin = adminValido && pinIgual(pin, pins.adminPin);
  const esScanner = scannerValido && pinIgual(pin, pins.scannerPin);
  const esOficina = oficinaValido && pinIgual(pin, pins.oficinaPin);
  let role: AuthRole | null = null;
  if (body.role === "admin") role = esAdmin ? "admin" : null;
  else if (body.role === "scanner") role = esAdmin ? "admin" : esScanner ? "scanner" : null;
  else if (esAdmin) role = "admin";
  else if (esScanner) role = "scanner";
  else if (esOficina) role = "oficina";

  if (!role) {
    fallos.sumar(ip);
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "PIN incorrecto" }, { status: 401 });
  }

  fallos.limpiar(ip);
  setAuthCookie(role, revisionDelRol(role, pins));
  return NextResponse.json({ ok: true, role });
}
