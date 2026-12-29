import { cookies } from "next/headers";
import { panelCerrado } from "@/lib/auth/panel";
import { getAppPins, revisionDelRol } from "@/lib/auth/pins";
import { debeRenovarse, duracionSesion, firmarSesion, leerSesion, type AuthRole, type AuthSession } from "@/lib/auth/session";

export type { AuthRole, AuthSession } from "@/lib/auth/session";

const COOKIE_NAME = "pq_auth";

export function setAuthCookie(role: AuthRole, pinRevision: number) {
  cookies().set(COOKIE_NAME, firmarSesion(role, pinRevision), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: duracionSesion(role) / 1000,
  });
}

export function clearAuthCookie() {
  cookies().delete(COOKIE_NAME);
}

/** Sesión firmada y vigente (null si no hay, si fue alterada o si venció). */
export function getAuthSession(): AuthSession | null {
  return leerSesion(cookies().get(COOKIE_NAME)?.value);
}

export async function isSessionValid(): Promise<boolean> {
  const session = getAuthSession();
  if (!session) return false;
  const [pins, cerrado] = await Promise.all([getAppPins(), panelCerrado()]);
  if (cerrado) return false;
  return session.pinRevision === revisionDelRol(session.role, pins);
}

/**
 * Sesión vigente con permiso para ese rol (null si no hay o no alcanza).
 * Con el panel cerrado no vale ninguna sesión.
 * Si la base no responde y no hay PIN en memoria tira `PinsNoDisponibles` (un corte no es "sesión vencida").
 */
export async function sesionCon(role: AuthRole): Promise<AuthSession | null> {
  const session = getAuthSession();
  if (!session) return null;

  const [pins, cerrado] = await Promise.all([getAppPins(), panelCerrado()]);
  if (cerrado) return null;
  // La puerta tiene su propia revisión: cambiar solo el PIN de puerta no saca al organizador.
  if (session.pinRevision !== revisionDelRol(session.role, pins)) return null;

  // El organizador entra a todo; la puerta y la oficina, solo a lo suyo.
  return session.role === role || session.role === "admin" ? session : null;
}

export async function requireAuth(role: AuthRole): Promise<boolean> {
  return Boolean(await sesionCon(role));
}

/** Si le quedan menos de 8 h, se vuelve a firmar: la puerta no se vence en plena fiesta. */
export function renovarSesion(session: AuthSession, now = Date.now()) {
  if (debeRenovarse(session, now)) setAuthCookie(session.role, session.pinRevision);
}
