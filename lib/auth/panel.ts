import { getDbMode, getPausa } from "@/lib/db";
import { PinsNoDisponibles } from "@/lib/auth/pins";
import { leerPausa } from "@/lib/supabase/queries";

declare global {
  // eslint-disable-next-line no-var
  var __panelCache: { cerrado: boolean; at: number } | undefined;
}

/** Con el panel abierto se vuelve a preguntar cada tanto: la puerta consulta seguido y no puede esperar a la base. */
const ABIERTO_CACHE_MS = 15_000;
/** Si la base tarda más que esto, se sigue con lo último que se sabía. */
const ESPERA_MAX_MS = 1_500;

/**
 * Panel, oficina, scanner y login cerrados: no entra nadie, ni con el PIN ni con una sesión abierta.
 * Se maneja en la base (app_branding.panel_cerrado) y solo vale con la página pausada.
 * "Cerrado" nunca se recuerda, así al abrirlo se entra en el momento. Si no se puede leer y no se sabe
 * cómo estaba, tira `PinsNoDisponibles`: un corte de la base no abre nada.
 */
export async function panelCerrado(now = Date.now()): Promise<boolean> {
  if (getDbMode() === "mock") {
    const pausa = await getPausa();
    return pausa.activa && pausa.panelCerrado;
  }

  const cache = global.__panelCache;
  if (cache && !cache.cerrado && now - cache.at < ABIERTO_CACHE_MS) return false;

  let reloj: ReturnType<typeof setTimeout> | undefined;
  const lectura = leerPausa().catch(() => null);
  const pausa = cache
    ? await Promise.race([lectura, new Promise<null>((ok) => (reloj = setTimeout(() => ok(null), ESPERA_MAX_MS)))])
    : await lectura;
  clearTimeout(reloj);

  if (!pausa && !cache) throw new PinsNoDisponibles();
  const cerrado = pausa ? pausa.activa && pausa.panelCerrado : cache!.cerrado;
  global.__panelCache = { cerrado, at: now };
  return cerrado;
}
