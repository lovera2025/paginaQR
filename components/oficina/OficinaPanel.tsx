"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MARCA_ISOTIPO } from "@/components/publico/Marca";
import { AbrirCaja } from "@/components/oficina/AbrirCaja";
import { CerrarCaja } from "@/components/oficina/CerrarCaja";
import { EntregaLista } from "@/components/oficina/EntregaLista";
import { Generar } from "@/components/oficina/Generar";
import { Historial } from "@/components/oficina/Historial";
import { diaAr, totalesOficina, type EntregaOficina, type EstadoOficina, type HistorialOficina, type OrigenOficina } from "@/lib/entradas/oficina";
import { diaCorto, formatPrecio, horaCorta } from "@/lib/utils";

/** Cada cuánto se mira qué hicieron las otras cajas. */
const CADA_MS = 3000;

interface Fiesta {
  id: string;
  nombre: string;
  fecha: string;
  lugar: string;
}

const claveCaja = (eventoId: string) => `oficina.caja.${eventoId}`;

function leer(clave: string): string {
  try {
    return localStorage.getItem(clave) ?? "";
  } catch {
    return "";
  }
}

function guardar(clave: string, valor: string) {
  try {
    if (valor) localStorage.setItem(clave, valor);
    else localStorage.removeItem(clave);
  } catch {
    /* navegador privado: se elige de nuevo al recargar */
  }
}

/** La próxima fiesta (o la última, si ya pasaron todas). */
function proxima(fiestas: Fiesta[]): string {
  const limite = Date.now() - 12 * 3600 * 1000;
  return (fiestas.find((f) => new Date(f.fecha).getTime() > limite) ?? fiestas[fiestas.length - 1])?.id ?? "";
}

/**
 * Caja de oficina: abrir caja → entregar o vender → mostrar el QR → cerrar caja, con historial por día.
 * `eventoFijo` = la fiesta elegida en el panel del organizador (sin eso, se elige acá).
 */
export function OficinaPanel({ eventoFijo }: { eventoFijo?: string }) {
  const [fiestas, setFiestas] = useState<Fiesta[]>([]);
  const [prueba, setPrueba] = useState(false);
  const [elegida, setElegida] = useState("");
  const eventoId = eventoFijo ?? elegida;

  const [estado, setEstado] = useState<EstadoOficina | null>(null);
  const [historial, setHistorial] = useState<HistorialOficina | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [cajaId, setCajaId] = useState("");
  const [vista, setVista] = useState<"generar" | "historial">("generar");
  const [lista, setLista] = useState<{ entrega: EntregaOficina; repetida: boolean } | null>(null);
  const [cerrandoId, setCerrandoId] = useState<string | null>(null);
  const versionRef = useRef("");
  const origenRef = useRef<OrigenOficina>("contrato");

  useEffect(() => {
    let activo = true;
    let reintento: ReturnType<typeof setTimeout>;
    const cargar = () =>
      fetch("/api/oficina/estado", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
          if (!activo) return;
          const todas = (d.eventos ?? []) as Fiesta[];
          setFiestas(todas);
          setPrueba(Boolean(d.prueba));
          setElegida((actual) => actual || proxima(todas));
        })
        .catch(() => {
          if (activo) reintento = setTimeout(cargar, 3000);
        });
    cargar();
    return () => {
      activo = false;
      clearTimeout(reintento);
    };
  }, []);

  /** Pregunta si hubo cambios; si los hubo (o se fuerza), trae el historial. */
  const actualizar = useCallback(async () => {
    if (!eventoId) return;
    const q = `?evento=${encodeURIComponent(eventoId)}`;
    try {
      const r = await fetch(`/api/oficina/estado${q}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const e = (await r.json()) as EstadoOficina;
      if (versionRef.current !== `${eventoId}:${e.version}`) {
        const h = await fetch(`/api/oficina/entregas${q}`, { cache: "no-store" });
        if (!h.ok) throw new Error(String(h.status));
        setHistorial((await h.json()) as HistorialOficina);
        versionRef.current = `${eventoId}:${e.version}`;
      }
      setEstado(e);
      setSinConexion(false);
    } catch {
      setSinConexion(true);
    }
  }, [eventoId]);

  useEffect(() => {
    if (!eventoId) return;
    versionRef.current = "";
    setEstado(null);
    setHistorial(null);
    setLista(null);
    setCajaId(leer(claveCaja(eventoId)));
    actualizar();
    const tick = () => document.visibilityState === "visible" && actualizar();
    const id = setInterval(tick, CADA_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [eventoId, actualizar]);

  function usarCaja(id: string) {
    setCajaId(id);
    guardar(claveCaja(eventoId), id);
    setVista("generar");
    setLista(null);
  }

  const fiesta = fiestas.find((f) => f.id === eventoId);
  const hoy = diaAr(new Date());
  const caja = estado?.cajas.find((c) => c.id === cajaId) ?? null;
  const cajaVieja = caja !== null && diaAr(caja.abiertaAt) !== hoy;
  const entregas = useMemo(() => historial?.entregas ?? [], [historial]);
  const totalCaja = useMemo(() => (caja ? totalesOficina(entregas, { cajaId: caja.id }).total : 0), [entregas, caja]);
  const cerrando = historial?.cajas.find((c) => c.id === cerrandoId) ?? null;
  // La última versión de la entrega que se está mostrando (por si se anuló o se corrigió un número).
  const mostrada = lista ? (entregas.find((e) => e.id === lista.entrega.id) ?? lista.entrega) : null;

  const contenido =
    !estado || !historial || !fiesta ? (
      <div className="flex flex-col items-center gap-3 py-16 text-sm text-white/60">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-oro" />
        {sinConexion && "Sin conexión. Reintentando…"}
      </div>
    ) : mostrada ? (
      <EntregaLista
        entrega={mostrada}
        fiesta={fiesta.nombre}
        repetida={lista?.repetida ?? false}
        onListo={() => setLista(null)}
      />
    ) : vista === "historial" ? (
      <Historial
        historial={historial}
        cajaActiva={caja && !cajaVieja ? caja : null}
        onVerQr={(entrega) => setLista({ entrega, repetida: false })}
        onCambio={actualizar}
        onCerrarCaja={setCerrandoId}
      />
    ) : caja && cajaVieja ? (
      <div className="tarjeta mx-auto max-w-md p-5 text-center">
        <h2 className="font-display text-xl">La caja {caja.nombre} quedó abierta de otro día</h2>
        <p className="mt-2 text-sm text-white/70">
          Se abrió el {diaCorto(caja.abiertaAt)}. Cerrala para guardar su total y después abrí la de hoy.
        </p>
        <button type="button" onClick={() => setCerrandoId(caja.id)} className="btn-oro mt-4 h-12 w-full text-[15px]">
          Ver total y cerrar
        </button>
      </div>
    ) : caja ? (
      <Generar
        key={caja.id}
        caja={caja}
        siguientes={estado.siguientes}
        entregas={entregas}
        origenInicial={origenRef.current}
        onOrigen={(o) => {
          origenRef.current = o;
        }}
        onGenerada={(entrega, repetida) => {
          setLista({ entrega, repetida });
          actualizar();
        }}
      />
    ) : (
      <AbrirCaja
        eventoId={eventoId}
        abiertas={estado.cajas}
        cerradaDeEste={Boolean(cajaId)}
        onAbierta={(c) => {
          setEstado({ ...estado, cajas: [...estado.cajas.filter((x) => x.id !== c.id), c] });
          usarCaja(c.id);
          actualizar();
        }}
        onUsar={usarCaja}
        onCerrar={setCerrandoId}
      />
    );

  return (
    <div className={eventoFijo ? "" : "min-h-screen bg-noche"}>
      {prueba && (
        <p className={`bg-amber-400 px-4 py-2 text-center text-xs font-bold text-tinta ${eventoFijo ? "mb-5 rounded-xl" : ""}`}>
          MODO PRUEBA · nada de lo que hagas acá sirve en la puerta ni toca las ventas reales
        </p>
      )}
      {!eventoFijo && (
        <header className="border-b border-white/10 px-4 py-3">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <Link href="/staff?menu=1" aria-label="Menú staff" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={MARCA_ISOTIPO} alt="" width={30} height={32} />
            </Link>
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5">
              <span className="text-[11px] font-semibold text-white/55">Fiesta</span>
              <select
                value={eventoId}
                onChange={(e) => setElegida(e.target.value)}
                className="min-w-0 flex-1 truncate bg-transparent py-1.5 text-sm font-semibold text-white outline-none"
              >
                {fiestas.map((f) => (
                  <option key={f.id} value={f.id} className="bg-noche">
                    {diaCorto(f.fecha)} · {f.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>
      )}

      <div className={`mx-auto max-w-3xl ${eventoFijo ? "" : "px-4 py-5"}`}>
        {estado && historial && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Oficina" className="flex rounded-full border border-white/15 p-1">
              {(["generar", "historial"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={vista === v && !mostrada}
                  onClick={() => {
                    setVista(v);
                    setLista(null);
                  }}
                  className={`h-10 rounded-full px-5 text-sm font-semibold ${vista === v && !mostrada ? "bg-oro text-tinta" : "text-white/70"}`}
                >
                  {v === "generar" ? "Caja" : "Historial"}
                </button>
              ))}
            </div>
            {caja && !cajaVieja && (
              <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
                <p className="text-xs leading-snug text-white/65 sm:text-right">
                  <strong className="block text-sm text-white">{caja.nombre}</strong>
                  desde {horaCorta(caja.abiertaAt)} · {formatPrecio(totalCaja)}
                </p>
                <button type="button" onClick={() => setCerrandoId(caja.id)} className="btn-borde h-10 px-4 text-[13px]">
                  Cerrar caja
                </button>
              </div>
            )}
          </div>
        )}
        {sinConexion && estado && (
          <p role="status" className="mb-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-200">
            Sin conexión. Reintentando… No generes hasta que vuelva.
          </p>
        )}
        {contenido}
      </div>

      {cerrando && (
        <CerrarCaja
          caja={cerrando}
          totales={totalesOficina(entregas, { cajaId: cerrando.id })}
          onVolver={() => setCerrandoId(null)}
          onCerrada={() => {
            if (cerrando.id === cajaId) usarCaja("");
            setCerrandoId(null);
            actualizar();
          }}
        />
      )}
    </div>
  );
}
