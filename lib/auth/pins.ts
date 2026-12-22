import { getAdminPin, getScannerPin, isSupabaseConfigured } from "@/lib/config";
import { createServerClient } from "@/lib/supabase/server";
import type { AuthRole } from "@/lib/auth/cookies";

export interface AppPins {
  adminPin: string;
  scannerPin: string;
  /** PIN de la caja de oficina (vacío = todavía no se creó: nadie entra con él). */
  oficinaPin: string;
  /** Revisión de las sesiones del organizador (sube al cambiar los dos PIN). */
  pinRevision: number;
  /** Revisión de las sesiones de la puerta (sube al cambiar el PIN de puerta). */
  scannerRevision: number;
  /** Revisión de las sesiones de la oficina (sube al cambiar el PIN de oficina). */
  oficinaRevision: number;
  storedInDb: boolean;
}

/** Contra qué revisión se compara una sesión: la puerta y la oficina tienen la suya. */
export function revisionDelRol(
  role: AuthRole,
  pins: Pick<AppPins, "pinRevision" | "scannerRevision" | "oficinaRevision">
): number {
  if (role === "oficina") return pins.oficinaRevision;
  return role === "scanner" ? pins.scannerRevision : pins.pinRevision;
}

export interface ChangePinsInput {
  pinActual: string;
  pinAdminNuevo: string;
  pinScannerNuevo: string;
}

type MockPinsStore = AppPins;

declare global {
  // eslint-disable-next-line no-var
  var __mockPins: MockPinsStore | undefined;
  // eslint-disable-next-line no-var
  var __pinsCache: { pins: AppPins; at: number } | undefined;
  // eslint-disable-next-line no-var
  var __pinsLeyendo: Promise<AppPins> | undefined;
}

/** Lo que ve el organizador si falla la base al guardar (sin mensajes técnicos). */
const NO_SE_GUARDO = "No se pudo guardar. Revisá la conexión y probá de nuevo.";

/** Cada cuánto se vuelven a leer los PIN de la base (el panel y el scanner preguntan seguido). */
const PINS_CACHE_MS = 60_000;

/** No se pudieron leer los PIN y no hay una lectura anterior: es un corte, no una sesión vencida. */
export class PinsNoDisponibles extends Error {
  constructor() {
    super("No se pudieron leer los PIN de la base");
    this.name = "PinsNoDisponibles";
  }
}

function getMockPinsStore(): MockPinsStore {
  if (!global.__mockPins) {
    global.__mockPins = {
      adminPin: getAdminPin(),
      scannerPin: getScannerPin(),
      oficinaPin: "",
      pinRevision: 0,
      scannerRevision: 0,
      oficinaRevision: 0,
      storedInDb: false,
    };
  }
  return global.__mockPins;
}

function validateNewPins(
  newAdmin: string,
  newScanner: string,
  oficina: string
): { ok: true } | { error: string } {
  if (newAdmin.length < 6) {
    return { error: "El PIN del organizador debe tener al menos 6 números" };
  }
  if (newScanner.length < 6) {
    return { error: "El PIN de puerta debe tener al menos 6 números" };
  }
  if (newAdmin === newScanner) {
    return { error: "Los dos PIN tienen que ser distintos" };
  }
  if (oficina && (newAdmin === oficina || newScanner === oficina)) {
    return { error: "Ese PIN ya lo usa la oficina: elegí otro" };
  }
  return { ok: true };
}

export function isWeakPin(pin: string): boolean {
  return pin === "1234" || pin.length < 6;
}

/**
 * PIN de la base, con memoria de 60 s. Si la base falla se usa la última lectura buena: antes
 * caía a los PIN del env (revisión 0) y eso daba por vencidas todas las sesiones en plena puerta.
 */
async function getAppPinsFromSupabase(now = Date.now()): Promise<AppPins | null> {
  const client = createServerClient();
  if (!client) return null;

  const cache = global.__pinsCache;
  if (cache && now - cache.at < PINS_CACHE_MS) return cache.pins;
  // Vencida: se contesta con la anterior y se actualiza por detrás (la base puede tardar
  // varios segundos en contestar si está con problemas, y la puerta no espera eso).
  if (cache) {
    if (!global.__pinsLeyendo) {
      global.__pinsLeyendo = leerPinsDeLaBase(client, cache, now).finally(() => {
        global.__pinsLeyendo = undefined;
      });
      global.__pinsLeyendo.catch(() => {});
    }
    return cache.pins;
  }
  return leerPinsDeLaBase(client, undefined, now);
}

async function leerPinsDeLaBase(
  client: NonNullable<ReturnType<typeof createServerClient>>,
  cache: { pins: AppPins; at: number } | undefined,
  now: number
): Promise<AppPins> {
  let fila: {
    admin_pin: string;
    scanner_pin: string;
    pin_revision: number;
    scanner_revision?: number | null;
    oficina_pin?: string | null;
    oficina_revision?: number | null;
  } | null = null;
  let fallo = false;
  try {
    const { data, error } = await client
      .from("app_pins")
      // "*": si alguna columna nueva todavía no existe, la lectura igual anda.
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    fallo = Boolean(error);
    fila = data;
  } catch {
    fallo = true;
  }

  if (fallo) {
    if (cache) return cache.pins;
    throw new PinsNoDisponibles();
  }

  // Sin fila todavía (base recién creada): valen los del env.
  const pins: AppPins = fila
    ? {
        adminPin: fila.admin_pin,
        scannerPin: fila.scanner_pin,
        pinRevision: fila.pin_revision,
        scannerRevision: fila.scanner_revision ?? fila.pin_revision,
        oficinaPin: fila.oficina_pin ?? "",
        oficinaRevision: fila.oficina_revision ?? 0,
        storedInDb: true,
      }
    : getAppPinsFromEnv();
  global.__pinsCache = { pins, at: now };
  return pins;
}

function getAppPinsFromEnv(): AppPins {
  return {
    adminPin: getAdminPin(),
    scannerPin: getScannerPin(),
    oficinaPin: "",
    pinRevision: 0,
    scannerRevision: 0,
    oficinaRevision: 0,
    storedInDb: false,
  };
}

export async function getAppPins(): Promise<AppPins> {
  if (isSupabaseConfigured()) {
    const fromDb = await getAppPinsFromSupabase();
    if (fromDb) return fromDb;
    return getAppPinsFromEnv();
  }
  return getMockPinsStore();
}

export async function validatePinForRole(
  role: AuthRole,
  pin: string
): Promise<boolean> {
  const pins = await getAppPins();
  if (role === "admin") return pin === pins.adminPin;
  if (role === "oficina") return pin !== "" && pin === pins.oficinaPin;
  return pin === pins.scannerPin;
}

export async function changeAppPins(
  input: ChangePinsInput
): Promise<{ ok: true; pinRevision: number } | { error: string }> {
  // Se lee de nuevo de la base (no de la memoria) para no pisar un cambio reciente.
  global.__pinsCache = undefined;
  const current = await getAppPins();

  if (input.pinActual !== current.adminPin) {
    return { error: "Tu PIN actual no es correcto" };
  }

  const validation = validateNewPins(input.pinAdminNuevo, input.pinScannerNuevo, current.oficinaPin);
  if ("error" in validation) return validation;

  if (isSupabaseConfigured()) {
    const client = createServerClient();
    if (!client) return { error: NO_SE_GUARDO };

    const nextRevision = current.storedInDb ? current.pinRevision + 1 : 1;
    // Cambiar los dos PIN cierra también las sesiones de la puerta.
    const nextScanner = current.storedInDb ? current.scannerRevision + 1 : 1;

    if (current.storedInDb) {
      const { error } = await client
        .from("app_pins")
        .update({
          admin_pin: input.pinAdminNuevo,
          scanner_pin: input.pinScannerNuevo,
          pin_revision: nextRevision,
          scanner_revision: nextScanner,
          updated_at: new Date().toISOString(),
        })
        .eq("id", "default");

      if (error) return { error: NO_SE_GUARDO };
    } else {
      const { error } = await client.from("app_pins").insert({
        id: "default",
        admin_pin: input.pinAdminNuevo,
        scanner_pin: input.pinScannerNuevo,
        pin_revision: nextRevision,
        scanner_revision: nextScanner,
      });

      if (error) return { error: NO_SE_GUARDO };
    }

    global.__pinsCache = undefined;
    return { ok: true, pinRevision: nextRevision };
  }

  const store = getMockPinsStore();
  store.adminPin = input.pinAdminNuevo;
  store.scannerPin = input.pinScannerNuevo;
  store.pinRevision += 1;
  store.scannerRevision += 1;
  store.storedInDb = true;
  return { ok: true, pinRevision: store.pinRevision };
}

/**
 * Cambia solo el PIN de puerta (pide el del organizador). Se cierran las sesiones de la puerta
 * y el organizador sigue adentro. Avisarle el PIN nuevo a la puerta lo hace el organizador.
 */
export async function changeScannerPin(input: {
  pinActual: string;
  pinScannerNuevo: string;
}): Promise<{ ok: true } | { error: string }> {
  global.__pinsCache = undefined;
  const current = await getAppPins();
  if (input.pinActual !== current.adminPin) return { error: "Tu PIN de organizador no es correcto" };

  const nuevo = input.pinScannerNuevo.trim();
  if (nuevo.length < 6 || isWeakPin(nuevo)) return { error: "El PIN de puerta debe tener al menos 6 números" };
  if (nuevo === current.adminPin) return { error: "Tiene que ser distinto de tu PIN de organizador" };
  if (nuevo === current.scannerPin) return { error: "Es el mismo PIN de puerta que ya está" };
  if (nuevo === current.oficinaPin) return { error: "Ese PIN ya lo usa la oficina: elegí otro" };

  const nextScanner = current.scannerRevision + 1;
  if (isSupabaseConfigured()) {
    const client = createServerClient();
    if (!client) return { error: NO_SE_GUARDO };
    const { error } = current.storedInDb
      ? await client
          .from("app_pins")
          .update({ scanner_pin: nuevo, scanner_revision: nextScanner, updated_at: new Date().toISOString() })
          .eq("id", "default")
      : await client.from("app_pins").insert({
          id: "default",
          admin_pin: current.adminPin,
          scanner_pin: nuevo,
          // La del organizador queda igual: su sesión sigue valiendo.
          pin_revision: current.pinRevision,
          scanner_revision: nextScanner,
        });
    if (error) return { error: NO_SE_GUARDO };
    global.__pinsCache = undefined;
    return { ok: true };
  }

  const store = getMockPinsStore();
  store.scannerPin = nuevo;
  store.scannerRevision = nextScanner;
  store.storedInDb = true;
  return { ok: true };
}

/**
 * Crea o cambia el PIN de oficina (pide el del organizador). Se cierran las sesiones de la oficina;
 * el organizador y la puerta siguen adentro.
 */
export async function changeOficinaPin(input: {
  pinActual: string;
  pinOficinaNuevo: string;
}): Promise<{ ok: true } | { error: string }> {
  global.__pinsCache = undefined;
  const current = await getAppPins();
  if (input.pinActual !== current.adminPin) return { error: "Tu PIN de organizador no es correcto" };

  const nuevo = input.pinOficinaNuevo.trim();
  if (isWeakPin(nuevo)) return { error: "El PIN de oficina debe tener al menos 6 números" };
  if (nuevo === current.adminPin) return { error: "Tiene que ser distinto de tu PIN de organizador" };
  if (nuevo === current.scannerPin) return { error: "Tiene que ser distinto del PIN de puerta" };
  if (nuevo === current.oficinaPin) return { error: "Es el mismo PIN de oficina que ya está" };

  const revision = current.oficinaRevision + 1;
  if (isSupabaseConfigured()) {
    const client = createServerClient();
    if (!client) return { error: NO_SE_GUARDO };
    const { error } = current.storedInDb
      ? await client
          .from("app_pins")
          .update({ oficina_pin: nuevo, oficina_revision: revision, updated_at: new Date().toISOString() })
          .eq("id", "default")
      : await client.from("app_pins").insert({
          id: "default",
          admin_pin: current.adminPin,
          scanner_pin: current.scannerPin,
          // Las del organizador y la puerta quedan igual: sus sesiones siguen valiendo.
          pin_revision: current.pinRevision,
          scanner_revision: current.scannerRevision,
          oficina_pin: nuevo,
          oficina_revision: revision,
        });
    if (error) return { error: NO_SE_GUARDO };
    global.__pinsCache = undefined;
    return { ok: true };
  }

  const store = getMockPinsStore();
  store.oficinaPin = nuevo;
  store.oficinaRevision = revision;
  store.storedInDb = true;
  return { ok: true };
}
