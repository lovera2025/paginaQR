"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Html5Qrcode, Html5QrcodeScannerState, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { motion } from "framer-motion";
import { getEstiloEntrada } from "@/lib/entradas/estilos";
import { numeroTalonario } from "@/lib/entradas/oficina";
import { diaCorto, horaCorta } from "@/lib/utils";
import {
  codigoDelQr,
  criterioBusqueda,
  elegirFiesta,
  esDeHoy,
  esMarcaDeEsteIntento,
  haceCuanto,
  ordenarParaSelector,
  yaPaso,
} from "@/lib/puerta";
import {
  IconAtras,
  IconCheck,
  IconCorona,
  IconCruz,
  IconLupa,
  IconRayo,
  IconReloj,
  IconSinSenal,
} from "@/components/publico/iconos";
import type { EntradaPuerta, Evento, VerifyResult, VerifyStatus } from "@/types";

const SCANNER_ID = "qr-reader";
const LS_KEY = "scanner.eventoId";
/** Tiempo máximo por intento de verificación (con buena señal tarda menos de medio segundo). */
const ESPERA_MAX_MS = 5000;
/** El mismo QR frente a la cámara no se vuelve a leer durante este tiempo (evita el falso "Ya ingresó"). */
const MISMO_QR_MS = 6000;
/** La pantalla verde vuelve sola a la cámara a los 2 s (se puede tocar para seguir antes). */
const AUTO_VERDE_S = 2;

const PANTALLAS: Record<VerifyStatus, { fondo: string; titulo: string; boton: string }> = {
  valido: { fondo: "linear-gradient(180deg,#0b3b1f 0%,#15803d 100%)", titulo: "¡Entrada válida!", boton: "#0b3b1f" },
  usada: { fondo: "linear-gradient(180deg,#5a3a00 0%,#d97706 100%)", titulo: "Ya ingresó", boton: "#5a3a00" },
  cancelada: { fondo: "linear-gradient(180deg,#5c0f0f 0%,#dc2626 100%)", titulo: "Entrada cancelada", boton: "#5c0f0f" },
  otro_evento: { fondo: "linear-gradient(180deg,#6b2a05 0%,#ea580c 100%)", titulo: "Es de otra fiesta", boton: "#6b2a05" },
  invalido: { fondo: "linear-gradient(180deg,#1f2937 0%,#4b5563 100%)", titulo: "QR no reconocido", boton: "#1f2937" },
};

type WakeLockNav = Navigator & { wakeLock?: { request(tipo: "screen"): Promise<{ release(): Promise<void> }> } };

/** Sonido corto (agudo si está ok, grave si hay problema) con un solo audio, activado en el primer toque (iPhone). */
function beep(ctx: AudioContext | null, ok: boolean) {
  try {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = ok ? "sine" : "square";
      osc.frequency.value = ok ? 1046 : 196;
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (ok ? 0.18 : 0.45));
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.2 : 0.5));
    }
  } catch {
    /* sin audio */
  }
  if (navigator.vibrate) navigator.vibrate(ok ? 80 : [200, 80, 200]);
}

function Icono({ status }: { status: VerifyStatus }) {
  const cls = "flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-white/60 bg-white/15";
  if (status === "valido") return <span className={cls}><IconCheck size={52} /></span>;
  if (status === "usada") return <span className={cls}><IconReloj size={50} /></span>;
  if (status === "cancelada") return <span className={cls}><IconCruz size={48} /></span>;
  if (status === "otro_evento")
    return (
      <span className={cls}>
        <svg aria-hidden width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7h13l-3-3M20 17H7l3 3" />
        </svg>
      </span>
    );
  return <span className={`${cls} font-display text-5xl font-black`}>?</span>;
}

function Resultado({
  result,
  evento,
  onNext,
}: {
  result: VerifyResult;
  evento: Evento | null;
  onNext: () => void;
}) {
  const p = PANTALLAS[result.status] ?? PANTALLAS.invalido;
  const t = result.ticket;
  const auto = result.status === "valido";
  const est = t
    ? getEstiloEntrada({ estilo: t.estilo, nombre: t.tipoNombre, colorEvento: evento?.colorPrimario, fondoEvento: evento?.colorSecundario })
    : null;
  const [restante, setRestante] = useState(auto ? AUTO_VERDE_S : 0);

  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => setRestante((r) => r - 1), 1000);
    return () => clearInterval(id);
  }, [auto]);

  useEffect(() => {
    if (auto && restante <= 0) onNext();
  }, [auto, restante, onNext]);

  return (
    <motion.section
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.12 }}
      className="flex min-h-[100dvh] flex-col text-white"
      style={{ background: p.fondo }}
      aria-live="assertive"
      onClick={auto ? onNext : undefined}
    >
      <div className="flex items-center justify-between px-4 pt-4 text-[11px] font-semibold tracking-[0.1em] text-white/80">
        <span>SCANNER</span>
        {evento && <span className="max-w-[70%] truncate rounded-full bg-black/30 px-2.5 py-1">{diaCorto(evento.fecha)} · {evento.nombre}</span>}
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        {result.prueba && (
          <span className="rounded-full bg-amber-400 px-3 py-1 font-display text-[11px] font-extrabold tracking-[0.12em] text-[#1a1206]">
            ENTRADA DE PRUEBA
          </span>
        )}
        <Icono status={result.status} />
        <h1 className="mt-2 font-display text-[30px] font-black leading-tight">
          {result.status === "cancelada" && t?.motivoCancelacion?.startsWith("Anulación") ? "Entrada anulada" : p.titulo}
        </h1>

        {result.status === "usada" && t?.usadoAt && (
          <>
            <p className="font-display text-4xl font-extrabold">{horaCorta(t.usadoAt)} hs</p>
            {result.ahora && <p className="-mt-1 text-lg font-bold text-white/90">{haceCuanto(t.usadoAt, result.ahora)}</p>}
          </>
        )}
        {t && <p className="font-display text-xl font-bold">{t.compradorNombre}</p>}

        {result.status === "valido" && est && (
          <span
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-display text-lg font-black tracking-[0.14em] shadow-lg"
            style={
              est.estilo === "vip"
                ? { background: "linear-gradient(135deg,#f0d389,#d4a853 60%,#b8862e)", color: "#140f02" }
                : { backgroundColor: "#ffffff", color: "#0b3b1f" }
            }
          >
            {est.estilo === "vip" && <IconCorona size={18} />}
            {est.estilo === "vip" ? "SECTOR VIP" : t!.tipoNombre.toUpperCase()}
          </span>
        )}
        {result.status !== "valido" && t && (
          <span className="rounded-full border border-white/50 px-3 py-1.5 font-display text-xs font-extrabold tracking-[0.14em]">
            {t.tipoNombre.toUpperCase()} · {t.talonario != null ? numeroTalonario(t.talonario) : `${t.numeroEntrada} DE ${t.totalEntradas}`}
          </span>
        )}
        {result.status === "valido" && t && (
          <p className="text-sm text-white/85">
            {t.talonario != null ? `${numeroTalonario(t.talonario)} · ` : ""}Entrada {t.numeroEntrada} de {t.totalEntradas}
          </p>
        )}

        {result.status === "otro_evento" && (
          <p className="max-w-xs text-base font-semibold">
            {result.eventoNombre}
            {result.eventoFecha && (
              <span className="block text-sm font-normal text-white/90">
                {diaCorto(result.eventoFecha)}
                {result.eventoLugar ? ` · ${result.eventoLugar}` : ""}
              </span>
            )}
          </p>
        )}
        <p className="max-w-xs text-[13px] leading-snug text-white/85">
          {result.status === "usada"
            ? "Este QR ya se usó. No vuelve a validar."
            : result.status === "cancelada"
              ? `No habilita el ingreso.${t?.motivoCancelacion ? ` Motivo: ${t.motivoCancelacion.replace(/^Anulación:\s*/, "")}.` : ""}`
              : result.status === "otro_evento"
                ? "No se marcó como usada: le sirve el día de su fiesta."
                : result.status === "invalido"
                  ? "No es de ninguna entrada. Pedí que muestre la entrada desde la web o buscalo por DNI."
                  : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNext();
        }}
        className="mx-4 mb-6 h-14 rounded-full bg-white font-display text-base font-extrabold"
        style={{ color: p.boton }}
      >
        {auto ? `Siguiente (${Math.max(0, restante)})` : "Escanear siguiente"}
      </button>
    </motion.section>
  );
}

function SinSenal({ onNext }: { onNext: () => void }) {
  return (
    <section className="flex min-h-[100dvh] flex-col bg-[#374151] text-white" aria-live="assertive">
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-white/60 bg-white/15">
          <IconSinSenal size={48} />
        </span>
        <h1 className="mt-2 font-display text-[30px] font-black leading-tight">Sin señal</h1>
        <p className="max-w-xs text-base font-semibold">No se pudo verificar. La entrada NO se marcó.</p>
        <p className="max-w-xs text-[13px] text-white/80">Volvé a escanear el mismo QR. Si sigue sin señal, probá con WiFi o datos.</p>
      </div>
      <button type="button" onClick={onNext} className="mx-4 mb-6 h-14 rounded-full bg-white font-display text-base font-extrabold text-[#1f2937]">
        Volver a escanear
      </button>
    </section>
  );
}

function OpcionFiesta({ e, ahora, actual, onElegir }: { e: Evento; ahora: number; actual: boolean; onElegir: (id: string) => void }) {
  const hoy = esDeHoy(e, ahora);
  const paso = yaPaso(e, ahora);
  return (
    <button
      type="button"
      onClick={() => onElegir(e.id)}
      className={`flex items-center gap-3 rounded-2xl border px-3 py-3 text-left active:bg-white/5 ${
        hoy ? "border-oro bg-oro/10" : "border-white/12"
      } ${paso ? "opacity-50" : ""}`}
    >
      <Flyer evento={e} />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-bold leading-snug">{e.nombre}</span>
        <span className={`block text-xs font-semibold ${hoy ? "text-green-400" : "text-white/60"}`}>
          {hoy ? "HOY · " : ""}
          {diaCorto(e.fecha)} · {horaCorta(e.fecha)} hs
        </span>
        <span className="block truncate text-xs text-white/60">{e.lugar || "Sin predio cargado"}</span>
      </span>
      {actual && <span className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[10px] font-bold tracking-[0.1em]">ACTUAL</span>}
    </button>
  );
}

/** "¿Qué fiesta vas a escanear?": hoy arriba (en dorado), después las próximas y al final las que pasaron. */
function ElegirFiesta({
  eventos,
  actualId,
  ahora,
  onElegir,
  onVolver,
}: {
  eventos: Evento[];
  actualId: string;
  ahora: number;
  onElegir: (id: string) => void;
  onVolver?: () => void;
}) {
  const ordenados = ordenarParaSelector(eventos, ahora);
  const hoy = ordenados.filter((e) => esDeHoy(e, ahora));
  const proximas = ordenados.filter((e) => !esDeHoy(e, ahora) && !yaPaso(e, ahora));
  const pasadas = ordenados.filter((e) => yaPaso(e, ahora));
  const grupo = (titulo: string, lista: Evento[]) =>
    lista.length > 0 && (
      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-semibold tracking-[0.18em] text-white/50">{titulo}</span>
        {lista.map((e) => (
          <OpcionFiesta key={e.id} e={e} ahora={ahora} actual={e.id === actualId} onElegir={onElegir} />
        ))}
      </div>
    );
  return (
    <section className="flex min-h-[100dvh] flex-col gap-5 bg-noche px-4 py-6 text-white">
      <div className="flex items-center gap-3">
        {onVolver && (
          <button type="button" onClick={onVolver} aria-label="Volver al scanner" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15">
            <IconAtras size={18} />
          </button>
        )}
        <h1 className="font-display text-2xl font-black leading-tight">¿Qué fiesta vas a escanear?</h1>
      </div>
      <p className="-mt-3 text-sm text-white/60">Elegí la de esta puerta. Las entradas de otra fiesta van a dar “Es de otra fiesta”.</p>
      {eventos.length === 0 && <p className="text-sm text-amber-300">No hay fiestas cargadas.</p>}
      {grupo(hoy.length > 1 ? `HOY HAY ${hoy.length} FIESTAS` : "HOY", hoy)}
      {grupo("PRÓXIMAS", proximas)}
      {grupo("YA PASARON", pasadas)}
    </section>
  );
}

function Flyer({ evento, grande = false }: { evento: Evento; grande?: boolean }) {
  const cls = grande ? "h-[72px] w-[54px]" : "h-14 w-[42px]";
  if (!evento.flyerUrl) {
    return <span className={`${cls} shrink-0 rounded-lg`} style={{ backgroundColor: evento.colorSecundario || "#1f1f1f" }} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={evento.flyerUrl} alt="" className={`${cls} shrink-0 rounded-lg object-cover`} />;
}

function BuscarEntrada({
  evento,
  onCerrar,
  onMarcar,
}: {
  evento: Evento;
  onCerrar: () => void;
  onMarcar: (ticketId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [entradas, setEntradas] = useState<EntradaPuerta[] | null>(null);
  const [ahora, setAhora] = useState<string>(new Date().toISOString());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const pedido = useRef(0);

  const buscar = useCallback(
    async (texto: string) => {
      if (!criterioBusqueda(texto)) {
        setEntradas(null);
        setError("");
        return;
      }
      const n = ++pedido.current;
      setCargando(true);
      setError("");
      const ctrl = new AbortController();
      const corte = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(`/api/puerta/buscar?eventoId=${encodeURIComponent(evento.id)}&q=${encodeURIComponent(texto)}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (res.status === 401) {
          window.location.href = "/staff?next=/scanner&expirado=1";
          return;
        }
        const d = await res.json().catch(() => ({}));
        if (n !== pedido.current) return;
        if (!res.ok) {
          setError(res.status === 503 ? "Sin señal. Probá de nuevo." : d.error ?? "No se pudo buscar.");
          return;
        }
        setEntradas(d.entradas ?? []);
        if (d.ahora) setAhora(d.ahora);
      } catch {
        if (n === pedido.current) setError("Sin señal. Probá de nuevo.");
      } finally {
        clearTimeout(corte);
        if (n === pedido.current) setCargando(false);
      }
    },
    [evento.id]
  );

  useEffect(() => {
    const id = setTimeout(() => buscar(q), 450);
    return () => clearTimeout(id);
  }, [q, buscar]);

  return (
    <section className="flex min-h-[100dvh] flex-col bg-noche text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-3 py-3">
        <button type="button" onClick={onCerrar} aria-label="Volver al scanner" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15">
          <IconAtras size={18} />
        </button>
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold tracking-[0.18em] text-white/50">BUSCAR EN</span>
          <span className="block truncate font-display text-[15px] font-bold">{evento.nombre}</span>
        </div>
      </header>
      <form
        className="flex gap-2 px-4 pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          buscar(q);
        }}
      >
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="DNI o nombre"
          aria-label="DNI o nombre"
          autoComplete="off"
          className="h-12 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-4 text-base text-white outline-none placeholder:text-white/40 focus:border-oro"
        />
        <button type="submit" className="btn-oro h-12 px-4 text-sm">
          Buscar
        </button>
      </form>
      <p className="px-4 pt-2 text-xs text-white/50">DNI con 6 números o más, o al menos 3 letras del nombre. Solo entradas pagadas de esta fiesta.</p>

      <div className="flex flex-1 flex-col gap-2 px-4 py-4">
        {cargando && <p className="text-sm text-white/60">Buscando…</p>}
        {error && <p className="text-sm text-red-300">{error}</p>}
        {!cargando && !error && entradas && entradas.length === 0 && (
          <p className="text-sm text-amber-300">No hay entradas pagadas de esta fiesta con ese DNI o nombre.</p>
        )}
        {entradas?.map((e) => (
          <div key={e.id} className="rounded-xl border border-white/10 px-3 py-3">
            <p className="font-display text-[15px] font-bold">{e.compradorNombre}</p>
            <p className="text-xs text-white/60">
              {e.compradorDni ? `DNI ${e.compradorDni} · ` : ""}
              {e.tipoNombre} · {e.talonario != null ? numeroTalonario(e.talonario) : `${e.numeroEntrada} de ${e.totalEntradas}`}
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              {e.cancelado ? (
                <span className="text-sm font-semibold text-red-400">Anulada: no entra</span>
              ) : e.usado ? (
                <span className="text-sm font-semibold text-amber-400">
                  Ingresó {e.usadoAt ? `${horaCorta(e.usadoAt)} · ${haceCuanto(e.usadoAt, ahora)}` : ""}
                </span>
              ) : (
                <>
                  <span className="text-sm font-semibold text-green-400">Sin usar</span>
                  <button type="button" onClick={() => onMarcar(e.id)} className="btn-oro h-10 px-4 text-sm">
                    Marcar ingreso
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** La pista de video de la cámara que está usando el scanner. */
function trackDeVideo(): MediaStreamTrack | null {
  const video = document.querySelector<HTMLVideoElement>(`#${SCANNER_ID} video`);
  return (video?.srcObject as MediaStream | null)?.getVideoTracks()[0] ?? null;
}

/** ¿La cámara se cortó (pantalla apagada, cambio de app)? */
function camaraCortada(): boolean {
  const track = trackDeVideo();
  return !track || track.readyState === "ended";
}

/** ¿Este celular deja prender el flash desde la página? (Android con Chrome sí; iPhone no.) */
function hayLinterna(): boolean {
  try {
    const caps = trackDeVideo()?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
    return caps?.torch === true;
  } catch {
    return false;
  }
}

export function QRScanner() {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processing = useRef(false);
  const ultimoQr = useRef<{ code: string; at: number } | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const eventoIdRef = useRef("");
  const montado = useRef(true);
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [cargaSinSenal, setCargaSinSenal] = useState(false);
  const [eventoId, setEventoId] = useState<string>("");
  const [preguntar, setPreguntar] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [sinSenal, setSinSenal] = useState(false);
  const [verificando, setVerificando] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [camError, setCamError] = useState("");
  const [ingresos, setIngresos] = useState(0);
  const [reinicio, setReinicio] = useState(0);
  const [linterna, setLinterna] = useState<"no" | "apagada" | "prendida">("no");
  const [ahora, setAhora] = useState(() => Date.now());

  const evento = eventos?.find((e) => e.id === eventoId) ?? null;
  const ocupado = Boolean(result) || sinSenal || buscando || preguntar;

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  // Fiestas: si no hay señal se reintenta solo (nunca queda "No hay fiestas" por un corte).
  useEffect(() => {
    let activo = true;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const cargar = () =>
      fetch("/api/admin/eventos", { cache: "no-store" })
        .then(async (r) => {
          if (r.status === 401) {
            window.location.href = "/staff?next=/scanner&expirado=1";
            return null;
          }
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((d) => {
          if (!activo || !d) return;
          const lista = ((d.eventos ?? []) as Evento[]).filter((e) => e.estado !== "finalizado");
          let guardado = "";
          try {
            guardado = localStorage.getItem(LS_KEY) ?? "";
          } catch {
            /* ignore */
          }
          const id = elegirFiesta(lista, guardado, Date.now());
          setCargaSinSenal(false);
          setEventos(lista);
          // La guardada de hoy sigue; si no, la elige quien está en la puerta.
          if (id) setEventoId(id);
          else setPreguntar(true);
        })
        .catch(() => {
          if (!activo) return;
          setCargaSinSenal(true);
          espera = setTimeout(cargar, 3000);
        });
    cargar();
    return () => {
      activo = false;
      if (espera) clearTimeout(espera);
    };
  }, []);

  useEffect(() => {
    eventoIdRef.current = eventoId;
    try {
      if (eventoId) localStorage.setItem(LS_KEY, eventoId);
    } catch {
      /* ignore */
    }
  }, [eventoId]);

  // Reloj para el cartel "HOY / NO ES HOY".
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  // Pantalla siempre encendida y, al volver, cámara viva y fiesta de hoy.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    const pedirLuz = async () => {
      try {
        const wl = (navigator as WakeLockNav).wakeLock;
        if (wl && document.visibilityState === "visible") lock = await wl.request("screen");
      } catch {
        /* sin wake lock (navegador viejo o ahorro de batería) */
      }
    };
    pedirLuz();
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      pedirLuz();
      setAhora(Date.now());
      const sc = scannerRef.current;
      if (sc && !processing.current && sc.getState() === Html5QrcodeScannerState.SCANNING && camaraCortada()) {
        setReinicio((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      lock?.release().catch(() => {});
    };
  }, []);

  // Si quedó abierta una fiesta que ya pasó (scanner abierto de un día para el otro), preguntar de nuevo.
  useEffect(() => {
    if (!evento || ocupado) return;
    if (!yaPaso(evento, ahora)) return;
    processing.current = true;
    try {
      scannerRef.current?.pause(true);
    } catch {
      /* no estaba escaneando */
    }
    setPreguntar(true);
  }, [ahora, evento, ocupado]);

  const pausar = useCallback(() => {
    try {
      scannerRef.current?.pause(true);
    } catch {
      /* no estaba escaneando */
    }
  }, []);

  /** Verifica (con tiempo máximo y un reintento) y muestra la pantalla que corresponde. */
  const verificar = useCallback(
    async (code: string, manual: boolean) => {
      const inicio = Date.now();
      setVerificando(true);
      const intento = async () => {
        const ctrl = new AbortController();
        const corte = setTimeout(() => ctrl.abort(), ESPERA_MAX_MS);
        try {
          const res = await fetch(`/api/verificar/${encodeURIComponent(code)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventoId: eventoIdRef.current, manual }),
            cache: "no-store",
            signal: ctrl.signal,
          });
          if (res.status === 401) return "sesion" as const;
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as VerifyResult;
          if (!data?.status) throw new Error("Respuesta vacía");
          return data;
        } finally {
          clearTimeout(corte);
        }
      };

      let data: VerifyResult | "sesion" | null = null;
      let fueReintento = false;
      try {
        data = await intento();
      } catch {
        fueReintento = true;
        await new Promise((ok) => setTimeout(ok, 400));
        try {
          data = await intento();
        } catch {
          data = null;
        }
      }
      if (!montado.current) return;
      setVerificando(false);
      if (data === "sesion") {
        window.location.href = "/staff?next=/scanner&expirado=1";
        return;
      }
      if (!data) {
        // No se sabe si llegó: se puede volver a escanear el mismo QR enseguida.
        ultimoQr.current = null;
        beep(audioRef.current, false);
        setSinSenal(true);
        return;
      }
      // El primer intento se cortó pero había llegado: la marca es de esta misma persona.
      if (fueReintento && esMarcaDeEsteIntento(data, Date.now() - inicio)) {
        data = { ...data, status: "valido", message: "Entrada válida · bienvenido/a" };
      }
      beep(audioRef.current, data.status === "valido");
      if (data.status === "valido") setIngresos((n) => n + 1);
      setResult(data);
    },
    []
  );

  // Cámara: se prende al tener fiesta y queda prendida debajo de los resultados.
  useEffect(() => {
    if (!eventoId) return;
    let mounted = true;
    const scanner = new Html5Qrcode(SCANNER_ID, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      useBarCodeDetectorIfSupported: true,
      verbose: false,
    });
    scannerRef.current = scanner;
    setCamError("");
    setLinterna("no");

    const apagar = () => {
      try {
        if (scanner.isScanning) {
          scanner
            .stop()
            .catch(() => {})
            .finally(() => {
              try {
                scanner.clear();
              } catch {
                /* ya estaba limpio */
              }
            });
        } else {
          scanner.clear();
        }
      } catch {
        /* ya estaba apagado */
      }
    };

    const alLeer = (texto: string) => {
      if (processing.current) return;
      const code = codigoDelQr(texto);
      const u = ultimoQr.current;
      if (u && u.code === code && Date.now() - u.at < MISMO_QR_MS) return;
      processing.current = true;
      ultimoQr.current = { code, at: Date.now() };
      pausar();
      verificar(code, false);
    };

    const base = {
      fps: 20,
      qrbox: (w: number, h: number) => {
        const lado = Math.max(120, Math.floor(Math.min(w, h) * 0.75));
        return { width: lado, height: lado };
      },
      disableFlip: true,
    };

    let arrancando = true;
    scanner
      .start(
        { facingMode: "environment" },
        { ...base, videoConstraints: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        alLeer,
        () => {}
      )
      // Si el celular no acepta esa resolución, se prende con lo básico.
      .catch(() => scanner.start({ facingMode: "environment" }, base, alLeer, () => {}))
      .then(() => {
        if (!mounted) {
          apagar();
          return;
        }
        // Botón de linterna solo si el celular lo permite.
        setLinterna(hayLinterna() ? "apagada" : "no");
        // Si había un resultado o la búsqueda abierta mientras reiniciaba, queda en pausa.
        if (processing.current) pausar();
      })
      .catch(() => {
        if (mounted) setCamError("No se pudo abrir la cámara. Revisá que el navegador tenga permiso de cámara.");
      })
      .finally(() => {
        arrancando = false;
      });

    return () => {
      mounted = false;
      if (!arrancando) apagar();
    };
  }, [eventoId, reinicio, pausar, verificar]);

  const siguiente = useCallback(() => {
    setResult(null);
    setSinSenal(false);
    if (ultimoQr.current) ultimoQr.current = { ...ultimoQr.current, at: Date.now() };
    processing.current = false;
    const sc = scannerRef.current;
    if (!sc) return;
    const estado = sc.getState();
    // La cámara se cortó mientras se mostraba el resultado (pantalla apagada): se prende de nuevo.
    if (estado === Html5QrcodeScannerState.NOT_STARTED || camaraCortada()) {
      setReinicio((n) => n + 1);
      return;
    }
    if (estado === Html5QrcodeScannerState.PAUSED) {
      try {
        sc.resume();
      } catch {
        setReinicio((n) => n + 1);
      }
    }
  }, []);

  const abrirBusqueda = () => {
    processing.current = true;
    pausar();
    setBuscando(true);
  };

  const cerrarBusqueda = () => {
    setBuscando(false);
    siguiente();
  };

  const marcarDesdeBusqueda = (ticketId: string) => {
    setBuscando(false);
    processing.current = true;
    verificar(ticketId, true);
  };

  // Linterna: se prende sobre la misma cámara, sin cambiar la resolución que ya tiene.
  const cambiarLinterna = async () => {
    const track = trackDeVideo();
    if (!track) return;
    const prender = linterna !== "prendida";
    try {
      await track.applyConstraints({
        ...track.getConstraints(),
        advanced: [{ torch: prender } as MediaTrackConstraintSet],
      });
      setLinterna(prender ? "prendida" : "apagada");
    } catch {
      setLinterna("no");
    }
  };

  const abrirCambiarFiesta = () => {
    processing.current = true;
    pausar();
    setPreguntar(true);
  };

  const elegirOtraFiesta = (id: string) => {
    setPreguntar(false);
    if (id === eventoId) {
      siguiente();
      return;
    }
    // Otra fiesta: la cámara se vuelve a prender para esa y el contador arranca de cero.
    processing.current = false;
    ultimoQr.current = null;
    setIngresos(0);
    setEventoId(id);
  };

  // Primer toque: se habilita el sonido (en iPhone el audio solo arranca después de tocar la pantalla).
  const activarSonido = () => {
    if (audioRef.current) {
      if (audioRef.current.state === "suspended") audioRef.current.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioRef.current = new Ctx();
    } catch {
      /* sin audio */
    }
  };

  const deHoy = evento ? esDeHoy(evento, ahora) : false;

  return (
    <div className="relative min-h-[100dvh] bg-black text-white" onPointerDown={activarSonido}>
      {/* El lector queda montado siempre; los resultados y la búsqueda se superponen. */}
      <div className={ocupado ? "hidden" : "flex min-h-[100dvh] flex-col"}>
        <header className="flex flex-col gap-2 border-b border-white/10 bg-noche px-3 pb-3 pt-3">
          <div className="flex items-center gap-2">
            <Link href="/staff?menu=1" aria-label="Volver al menú" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15">
              <IconAtras size={18} />
            </Link>
            <span className="flex-1 text-[11px] font-semibold tracking-[0.18em] text-oro">ESTÁS ESCANEANDO</span>
            <div className="flex shrink-0 items-baseline gap-1.5">
              <span className="font-display text-xl font-extrabold text-green-400 tabular-nums">{ingresos}</span>
              <span className="text-[10px] tracking-[0.12em] text-white/50">INGRESOS</span>
            </div>
          </div>
          {eventos === null ? (
            <p className="px-1 text-sm text-white/60">{cargaSinSenal ? "Sin señal. Reintentando…" : "Cargando fiestas…"}</p>
          ) : evento ? (
            <div className="flex items-center gap-3 rounded-2xl border px-3 py-2.5" style={{ borderColor: deHoy ? "#d4a853" : "#f59e0b" }}>
              <Flyer evento={evento} grande />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[17px] font-black leading-snug">{evento.nombre}</p>
                <p className={`text-xs font-bold ${deHoy ? "text-green-400" : "text-amber-300"}`}>
                  {deHoy ? "HOY" : "NO ES HOY"} · {diaCorto(evento.fecha)} · {horaCorta(evento.fecha)}
                </p>
                <p className="truncate text-xs text-white/70">{evento.lugar || "Sin predio cargado"}</p>
              </div>
              <button
                type="button"
                onClick={abrirCambiarFiesta}
                className="shrink-0 self-center rounded-full border border-white/25 px-3 py-2 text-xs font-semibold"
              >
                Cambiar
              </button>
            </div>
          ) : (
            <button type="button" onClick={abrirCambiarFiesta} className="btn-oro h-12 text-sm">
              Elegir la fiesta
            </button>
          )}
        </header>

        {evento && !deHoy && (
          <p className="bg-amber-400 px-4 py-2 text-center text-xs font-bold text-[#1a1206]">
            Esta fiesta no es hoy. Revisá que sea la de esta puerta.
          </p>
        )}

        {camError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-red-300">{camError}</p>
            <button type="button" onClick={() => setReinicio((n) => n + 1)} className="btn-oro h-12 px-6 text-sm">
              Reintentar
            </button>
          </div>
        ) : null}
        <div className={camError ? "hidden" : "relative flex w-full flex-1 flex-col"}>
          <div id={SCANNER_ID} className="w-full flex-1 [&_video]:!w-full [&_video]:object-cover" />
          {linterna !== "no" && (
            <button
              type="button"
              onClick={cambiarLinterna}
              aria-pressed={linterna === "prendida"}
              className={`absolute right-3 top-3 inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${
                linterna === "prendida" ? "bg-amber-300 text-[#1a1206]" : "bg-black/70 text-white"
              }`}
            >
              <IconRayo size={16} />
              {linterna === "prendida" ? "Apagar luz" : "Linterna"}
            </button>
          )}
          {verificando && (
            <div className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-black/80 px-4 py-2 text-sm font-semibold">
              Verificando…
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3 px-4 py-4">
          <p className="text-center text-sm text-white/60">{eventoId ? "Apuntá al QR de la entrada" : "Elegí la fiesta para empezar"}</p>
          {evento && (
            <button
              type="button"
              onClick={abrirBusqueda}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/25 text-sm font-semibold"
            >
              <IconLupa size={16} /> Buscar por DNI o nombre
            </button>
          )}
        </div>
      </div>

      {preguntar && eventos && (
        <ElegirFiesta
          eventos={eventos}
          actualId={eventoId}
          ahora={ahora}
          onElegir={elegirOtraFiesta}
          onVolver={evento && !yaPaso(evento, ahora) ? () => elegirOtraFiesta(eventoId) : undefined}
        />
      )}
      {buscando && evento && <BuscarEntrada evento={evento} onCerrar={cerrarBusqueda} onMarcar={marcarDesdeBusqueda} />}
      {sinSenal && <SinSenal onNext={siguiente} />}
      {result && <Resultado result={result} evento={evento} onNext={siguiente} />}
    </div>
  );
}
